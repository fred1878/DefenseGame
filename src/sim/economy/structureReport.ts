import { normalizeEnemyRow } from "../../core/data/normalizeEnemy";
import {
  enemyWallCycleMs,
  resolveEnemyBreachInfo,
} from "../../structures/breach";
import { structureInvestedGold } from "../../structures/structureEconomy";
import type { StructuresConfig } from "../../structures/structureTypes";
import type { NightDifficulty, SimData, SimRawData } from "./simData";
import {
  applyFortifyBuy,
  DEFAULT_STRUCTURE_MODEL,
  fortifyCandidates,
  nightRepairGold,
  structureBoost,
  type FortState,
} from "./structurePower";

/**
 * `npm run sim:structures`: how strong a fully built structure budget is per
 * night (share of the night's enemy HP it kills, wall time it buys, repair
 * gold) and how each enemy kind resolves the walk-around vs bash decision.
 * A tuning aid for P11; the economy sim itself runs the `fortifier` strategy.
 */

export type BreachRow = {
  id: string;
  /** Detour (nav cells) above which the enemy bashes a full-HP L1 palisade. */
  threshold: number;
  hitDamage: number;
  dps: number;
  /** Seconds this enemy alone needs to break a palisade, one entry per tier. */
  breakSec: number[];
};

export function breachRows(
  raw: SimRawData,
  cfg: StructuresConfig,
): BreachRow[] {
  const enemies = raw.enemies as Record<
    string,
    Parameters<typeof normalizeEnemyRow>[1]
  >;
  const hp = [
    cfg.types.palisade.levels[0]!.hp,
    ...cfg.types.wall.levels.map((l) => l.hp),
  ];
  return Object.entries(enemies).map(([id, row]) => {
    const def = normalizeEnemyRow(id, row);
    const info = resolveEnemyBreachInfo(
      {
        detourCells: def.breachDetourCells,
        wallDamage: row.combat?.wall?.damage ?? 0,
        damageMul: def.structureDamageMul,
        cycleMs: enemyWallCycleMs(
          // The normaliser keeps the raw partial; resolve through the same helper the game uses.
          resolveCombat(id, def),
        ),
      },
      cfg.breach,
    );
    const t = (i: number) =>
      info.dps > 0 ? (hp[i] ?? 0) / info.dps : Infinity;
    return {
      id,
      threshold: info.threshold,
      hitDamage: info.hitDamage,
      dps: info.dps,
      breakSec: hp.map((_, i) => t(i)),
    };
  });
}

import { resolveEnemyCombat } from "../../core/enemyTuning";
function resolveCombat(id: string, def: ReturnType<typeof normalizeEnemyRow>) {
  return resolveEnemyCombat(def.behavior, def.combat, id);
}

export type PowerRow = {
  night: number;
  yard: number;
  structures: number;
  invested: number;
  killDamage: number;
  killSharePct: number;
  wallHp: number;
  repairGold: number;
};

/** A structure set bought greedily by gain per gold (turret / trap value, then walls) up to the Yard's caps. */
export function fullBuild(cfg: StructuresConfig, yard: number): FortState {
  let state: FortState = { yard, items: [] };
  const value = (s: FortState) =>
    structureBoost(cfg, s.items, {
      night: 10,
      totalHp: 3000,
      enemyCount: 40,
      spawnSpanSec: 60,
    } as NightDifficulty).damage;
  for (let guard = 0; guard < 80; guard++) {
    const base = value(state);
    let best: { s: FortState; gpg: number } | null = null;
    for (const c of fortifyCandidates(cfg, state)) {
      const s = applyFortifyBuy(state, c);
      const gpg = (value(s) - base) / c.cost;
      if (!best || gpg > best.gpg) best = { s, gpg };
    }
    if (!best) break;
    state = best.s;
  }
  return state;
}

export function powerRows(data: SimData): PowerRow[] {
  const cfg = data.structures;
  const rows: PowerRow[] = [];
  const yardFor = (night: number) =>
    night >= 11 ? 3 : night >= 6 ? 2 : night >= cfg.yardUnlockNight ? 1 : 0;
  const builds = new Map<number, FortState>();
  for (const n of data.nights) {
    const yard = yardFor(n.night);
    if (yard < 1) continue;
    if (!builds.has(yard)) builds.set(yard, fullBuild(cfg, yard));
    const b = builds.get(yard)!;
    const boost = structureBoost(cfg, b.items, n, DEFAULT_STRUCTURE_MODEL);
    rows.push({
      night: n.night,
      yard,
      structures: b.items.length,
      invested: b.items.reduce((a, s) => a + structureInvestedGold(cfg, s), 0),
      killDamage: Math.round(boost.damage),
      killSharePct: n.totalHp > 0 ? (100 * boost.damage) / n.totalHp : 0,
      wallHp: Math.round(boost.wallHp),
      repairGold: nightRepairGold(cfg, b.items),
    });
  }
  return rows;
}

const f = (v: number, d = 0) => (Number.isFinite(v) ? v.toFixed(d) : "inf");

export function structureReportText(data: SimData, raw: SimRawData): string {
  const lines: string[] = [];
  lines.push(
    "Fully built structure budget (greedy by damage per gold; stops at the kill cap or the slot cap; Yard 1 from night 3, 2 from 6, 3 from 11)",
  );
  lines.push(
    "night  yard  structs  gold  killDmg  kill%  wallHp  repair/night",
  );
  for (const r of powerRows(data)) {
    lines.push(
      `${String(r.night).padStart(5)}  ${String(r.yard).padStart(4)}  ${String(r.structures).padStart(7)}  ${String(r.invested).padStart(4)}  ${String(r.killDamage).padStart(7)}  ${f(r.killSharePct, 1).padStart(5)}  ${String(r.wallHp).padStart(6)}  ${String(r.repairGold).padStart(12)}`,
    );
  }
  lines.push("");
  lines.push(
    "Breach decision per enemy (T = detour in cells above which it bashes a full-HP L1 palisade; columns are palisade L1 then each wall tier)",
  );
  const tierCols =
    1 + data.structures.types.wall.levels.length;
  const tierHead = Array.from({ length: tierCols }, (_, i) =>
    `L${i + 1}(s)`.padStart(7),
  ).join("");
  lines.push(`enemy                  T     hit   dps${tierHead}`);
  for (const r of breachRows(raw, data.structures)) {
    const cells = r.breakSec.map((s) => f(s, 1).padStart(7)).join("");
    lines.push(
      `${r.id.padEnd(20)} ${f(r.threshold).padStart(4)}  ${f(r.hitDamage).padStart(4)}  ${f(r.dps, 1).padStart(5)}${cells}`,
    );
  }
  const grunt = breachRows(raw, data.structures).find((r) => r.id === "grunt");
  if (grunt) {
    const hold = grunt.breakSec.map((t) => f(t / 3, 1)).join(" / ");
    lines.push("");
    const tiers = [
      "palisade L1",
      ...data.structures.types.wall.levels.map((_, i) => `wall L${i + 1}`),
    ].join(" / ");
    lines.push(
      `Three grunts on one fort wall (${tiers}): ${hold} s (plan: a lone row holds a standard wave about 8-12 s)`,
    );
  }
  return lines.join("\n");
}
