import { noteEnemyStuck, type EnemyTargetKind } from "../../ai/brainShared";
import { worldUnit } from "../../config/worldScale";
import { resolveEnemyCombat } from "../../core/enemyTuning";
import type { DataStore } from "../../core/data/DataStore";
import type { EnemyInstance } from "../../entities/Enemy";
import {
  enemyWallCycleMs,
  resolveEnemyBreachInfo,
  type EnemyBreachInfo,
} from "../../structures/breach";
import { getStructuresConfig } from "../../structures/structuresConfig";
import type { StructureRuntime } from "../../structures/structureRuntime";

/** What the enemy tick needs from the night's structures (`DefenseStructures` implements it). */
export type BreachStructuresView = {
  readonly solids: readonly Pick<StructureRuntime, "uid" | "rect" | "alive">[];
  get(
    uid: string,
  ): Pick<StructureRuntime, "uid" | "rect" | "alive"> | undefined;
  breachInfo(defId: string): EnemyBreachInfo | undefined;
  beginTick(): void;
  noteAttacker(uid: string, dps: number): void;
  endTick(): void;
  damage(uid: string, amount: number): boolean;
};

/** Where and how hard an enemy hits the structure it is bashing this tick. */
export type BreachAttack = {
  uid: string;
  /** Nearest point of the structure's footprint to the enemy (world px). */
  x: number;
  y: number;
  /** Damage dealt to the structure per landed hit. */
  hitDamage: number;
};

/** Reach (x trigger range) within which an enemy engages the structure its path crosses. */
const ENGAGE_REACH_MUL = 1.5;

/** Distance from a point to a rect, and the nearest point on it. */
function nearestOnRect(
  rect: { x: number; y: number; w: number; h: number },
  px: number,
  py: number,
): { x: number; y: number; dist: number } {
  const x = Math.max(rect.x - rect.w / 2, Math.min(px, rect.x + rect.w / 2));
  const y = Math.max(rect.y - rect.h / 2, Math.min(py, rect.y + rect.h / 2));
  return { x, y, dist: Math.hypot(x - px, y - py) };
}

/**
 * The enemy's `breachDetourCells` etc. resolved once per kind for the run.
 * Enemies without a melee/ranged wall kit fall back to a 1 s cycle.
 */
export function createEnemyBreachInfoLookup(
  store: DataStore,
): (defId: string) => EnemyBreachInfo | undefined {
  const cache = new Map<string, EnemyBreachInfo | null>();
  return (defId) => {
    const hit = cache.get(defId);
    if (hit !== undefined) return hit ?? undefined;
    const def = store.enemies[defId];
    let info: EnemyBreachInfo | null = null;
    if (def) {
      const combat = resolveEnemyCombat(def.behavior, def.combat, defId);
      info = resolveEnemyBreachInfo(
        {
          detourCells: def.breachDetourCells,
          wallDamage: combat.wall.damage,
          damageMul: def.structureDamageMul,
          cycleMs: enemyWallCycleMs(combat),
        },
        getStructuresConfig().breach,
      );
    }
    cache.set(defId, info);
    return info ?? undefined;
  };
}

/**
 * Per-enemy breach step, once per tick after the brain: track "hardly moving",
 * apply the stall fallback, and decide whether this enemy attacks a structure
 * instead of the wall / player. Returns null for the normal target.
 */
export function resolveBreachAttack(
  structures: BreachStructuresView,
  e: EnemyInstance,
  combatTargetKind: EnemyTargetKind,
  px: number,
  py: number,
  deltaMs: number,
): BreachAttack | null {
  const { nav } = e;
  const ex = e.sprite.x;
  const ey = e.sprite.y;
  const reg = e.sprite.scene.registry;
  const reach =
    worldUnit(e.combatTuning.wall.triggerRangeWu, reg) * ENGAGE_REACH_MUL;
  const heading = nav.pathIndex < nav.path.length;
  const stuckMs = noteEnemyStuck(
    nav,
    ex,
    ey,
    deltaMs,
    heading && e.combat.phase === "idle",
  );
  if (!nav.breach && stuckMs >= getStructuresConfig().breach.stallBreachMs) {
    let best: { uid: string; breakId: number; dist: number } | null = null;
    structures.solids.forEach((s, i) => {
      if (!s.alive) return;
      const d = nearestOnRect(s.rect, ex, ey).dist;
      if (d <= reach && (!best || d < best.dist)) {
        best = { uid: s.uid, breakId: i + 1, dist: d };
      }
    });
    if (best) {
      const b: { uid: string; breakId: number } = best;
      nav.breach = { uid: b.uid, breakId: b.breakId };
    }
  }
  if (!nav.breach) return null;
  const runtime = structures.get(nav.breach.uid);
  if (!runtime?.alive) {
    nav.breach = null;
    return null;
  }
  const near = nearestOnRect(runtime.rect, ex, ey);
  if (near.dist > reach) return null;
  if (
    combatTargetKind === "player" &&
    Math.hypot(px - ex, py - ey) <= near.dist
  ) {
    return null;
  }
  const info = structures.breachInfo(e.defId);
  const hitDamage =
    info?.hitDamage ??
    e.combatTuning.wall.damage * getStructuresConfig().breach.structureDmgMul;
  if (e.combat.phase !== "idle" && info)
    structures.noteAttacker(runtime.uid, info.dps);
  return { uid: runtime.uid, x: near.x, y: near.y, hitDamage };
}
