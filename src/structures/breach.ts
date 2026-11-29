import type { BreachProfile, NavBreach } from "../pathfinding/grid";
import type { ResolvedEnemyCombat } from "../core/enemyTuning";
import type { BreachConfig } from "./structureTypes";

/**
 * Breach AI cost model (pure). An enemy compares walking around a solid
 * structure with bashing through it. Its own `breachDetourCells` threshold `T`
 * is the detour, in nav cells, at which it is indifferent between the two for
 * a full-HP reference palisade it attacks alone. See docs/STRUCTURES.md.
 */

/** Fallback attack cycle for kits without a standard phase block. */
const DEFAULT_CYCLE_MS = 1000;

/**
 * One attack cycle against a wall: windup + active + recovery + cooldown of the
 * kit that actually hits walls (the ranged kit when there is one, else melee).
 */
export function enemyWallCycleMs(combat: ResolvedEnemyCombat): number {
  // Ranged kits first: a hybrid (reaver) carries a melee block too but shoots walls.
  const kit =
    combat.javelineer ??
    combat.stationaryRanged ??
    combat.arrowRain ??
    combat.lobber ??
    combat.melee;
  if (!kit) return DEFAULT_CYCLE_MS;
  const total = kit.windupMs + kit.activeMs + kit.recoveryMs + kit.cooldownMs;
  return total > 0 ? total : DEFAULT_CYCLE_MS;
}

/** What the model needs to know about one enemy kind. */
export type EnemyBreachInput = {
  /** `enemies.json` `breachDetourCells`; undefined uses `breach.defaultDetourCells`. */
  detourCells?: number | undefined;
  /** `combat.wall.damage` (before the structure multiplier). */
  wallDamage: number;
  /** `enemies.json` `structureDamageMul`; undefined uses `breach.structureDmgMul`. */
  damageMul?: number | undefined;
  /** One attack cycle against a wall in ms (windup + active + recovery + cooldown). */
  cycleMs: number;
};

export type EnemyBreachInfo = {
  /** Detour threshold in nav cells after `detourScale` and the cap. */
  threshold: number;
  /** Damage per hit on a structure. */
  hitDamage: number;
  /** This enemy's damage per second against a structure. */
  dps: number;
};

export function resolveEnemyBreachInfo(
  input: EnemyBreachInput,
  cfg: BreachConfig,
): EnemyBreachInfo {
  const base = input.detourCells ?? cfg.defaultDetourCells;
  const threshold = Math.min(
    cfg.maxDetourCells,
    Math.max(0, base) * cfg.detourScale,
  );
  const hitDamage = input.wallDamage * (input.damageMul ?? cfg.structureDmgMul);
  const cycle = Math.max(1, input.cycleMs) / 1000;
  return { threshold, hitDamage, dps: hitDamage / cycle };
}

/**
 * Effort, in walking cells, for one enemy to bash one structure:
 * `fixedCells + T x (hp / referenceHp) x own / (own + attackers)`.
 * Tougher walls cost more, damaged walls less, and walls already under attack
 * get cheaper for everyone (enemies converge on one breach).
 */
export function structureBreachCells(
  info: Pick<EnemyBreachInfo, "threshold" | "dps">,
  hpRemaining: number,
  attackersDps: number,
  cfg: BreachConfig,
): number {
  const share =
    info.dps > 0 ? info.dps / (info.dps + Math.max(0, attackersDps)) : 1;
  return (
    cfg.fixedCells +
    info.threshold * (Math.max(0, hpRemaining) / cfg.referenceHp) * share
  );
}

/** Extra path cost per nav cell crossed (the bash effort spread over `cellsAcross`). */
export function breachCostPerCell(cells: number, cfg: BreachConfig): number {
  return cells / cfg.cellsAcross;
}

/** One solid structure as the cost model sees it. */
export type BreachStructureState = {
  /** False once destroyed: no cost entry is used for it. */
  alive: boolean;
  hp: number;
};

/**
 * Fill `out[breakId]` (breakId = index + 1) with the per-cell extra cost for
 * one enemy kind. Reuses `out` when it has the right length.
 */
export function buildBreachExtraCost(
  info: Pick<EnemyBreachInfo, "threshold" | "dps">,
  structures: readonly BreachStructureState[],
  attackersDps: readonly number[],
  cfg: BreachConfig,
  out?: Float32Array,
): Float32Array {
  const extra =
    out && out.length === structures.length + 1
      ? out
      : new Float32Array(structures.length + 1);
  extra[0] = 0;
  for (let i = 0; i < structures.length; i++) {
    const s = structures[i]!;
    extra[i + 1] = s.alive
      ? breachCostPerCell(
          structureBreachCells(info, s.hp, attackersDps[i] ?? 0, cfg),
          cfg,
        )
      : 0;
  }
  return extra;
}

/**
 * Share of a structure's max HP in 25% steps; the cost cache only rebuilds when
 * a bucket or an attacker count changes, not on every hit.
 */
export function hpBucket(hp: number, hpMax: number): number {
  if (hpMax <= 0 || hp <= 0) return 0;
  return Math.ceil((hp / hpMax) * 4);
}

export type BreachFieldHost = {
  cfg: BreachConfig;
  /** Solid structures in nav order (`breakId - 1`). */
  structures: readonly (BreachStructureState & { uid: string })[];
  /** Summed dps of enemies currently bashing each structure (nav order). */
  attackersDps: () => readonly number[];
  /** Enemy kind -> cost-model input (undefined: that kind never breaches). */
  infoFor: (defId: string) => EnemyBreachInfo | undefined;
};

export type NavBreachField = NavBreach & {
  /**
   * Drop the cached cost arrays. The host calls this when a structure's HP
   * bucket or an attacker count changed (not on every hit).
   */
  invalidate(): void;
};

/**
 * Per-grid breach source for `replanEnemyPath`: one cached extra-cost array
 * per enemy kind, rebuilt lazily after `invalidate()`.
 */
export function createNavBreach(host: BreachFieldHost): NavBreachField {
  const cache = new Map<string, { version: number; profile: BreachProfile }>();
  let version = 0;
  return {
    uids: host.structures.map((s) => (s.alive ? s.uid : null)),
    hysteresis: host.cfg.hysteresis,
    committedDiscount: host.cfg.committedDiscount,
    profileFor(defId) {
      const hit = cache.get(defId);
      if (hit && hit.version === version) return hit.profile;
      const info = host.infoFor(defId);
      if (!info) return undefined;
      const extraCost = buildBreachExtraCost(
        info,
        host.structures,
        host.attackersDps(),
        host.cfg,
        hit?.profile.extraCost,
      );
      const profile = hit?.profile ?? { extraCost };
      cache.set(defId, { version, profile });
      return profile;
    },
    invalidate() {
      version += 1;
    },
  };
}
