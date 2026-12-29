import { noteEnemyStuck, type EnemyTargetKind } from "../../ai/brainShared";
import { worldUnit } from "../../config/worldScale";
import { resolveEnemyCombat } from "../../core/enemyTuning";
import type { DataStore } from "../../core/data/DataStore";
import type { EnemyInstance } from "../../entities/Enemy";
import {
  enemyWallCycleMs,
  resolveEnemyBreachInfo,
  type EnemyBreachInfo,
  type SapperTurretTarget,
} from "../../structures/breach";
import { getStructuresConfig } from "../../structures/structuresConfig";
import type { StructureRuntime } from "../../structures/structureRuntime";
import { nearestPointOnRect, pointRectDistance } from "../../pathfinding/grid";

/** What the enemy tick needs from the night's structures (`DefenseStructures` implements it). */
export type BreachStructuresView = {
  readonly solids: readonly Pick<StructureRuntime, "uid" | "rect" | "alive">[];
  get(
    uid: string,
  ): Pick<StructureRuntime, "uid" | "rect" | "alive"> | undefined;
  breachInfo(defId: string): EnemyBreachInfo;
  beginTick(): void;
  noteAttacker(uid: string, dps: number): void;
  endTick(): void;
  damage(uid: string, amount: number): boolean;
  /** Living turrets in nav order (sapper movement goals). */
  sapperTurretTargets(): readonly SapperTurretTarget[];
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

/** A stall-chosen target is dropped once the enemy is this many reaches away from it. */
const STALL_RELEASE_REACH_MUL = 2;

/**
 * The enemy's `breachDetourCells` etc. resolved once per kind for the run.
 * Every enemy kind can breach; enemies without a melee/ranged wall kit fall
 * back to a 1 s cycle.
 */
export function createEnemyBreachInfoLookup(
  store: DataStore,
): (defId: string) => EnemyBreachInfo {
  const cache = new Map<string, EnemyBreachInfo>();
  return (defId) => {
    const hit = cache.get(defId);
    if (hit) return hit;
    const def = store.enemies[defId];
    if (!def) throw new Error(`No enemies.json row for "${defId}"`);
    const combat = resolveEnemyCombat(def.behavior, def.combat, defId);
    const info = {
      ...resolveEnemyBreachInfo(
        {
          detourCells: def.breachDetourCells,
          wallDamage: combat.wall.damage,
          damageMul: def.structureDamageMul,
          cycleMs: enemyWallCycleMs(combat),
        },
        getStructuresConfig().breach,
      ),
      wallDamage: combat.wall.damage,
    };
    cache.set(defId, info);
    return info;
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
      const d = pointRectDistance(ex, ey, s.rect);
      if (d <= reach && (!best || d < best.dist)) {
        best = { uid: s.uid, breakId: i + 1, dist: d };
      }
    });
    if (best) {
      const b: { uid: string; breakId: number } = best;
      // Sticky: the next replan keeps it even if its path crosses nothing.
      nav.breach = { uid: b.uid, breakId: b.breakId, stall: true };
    }
  }
  if (!nav.breach) return null;
  const runtime = structures.get(nav.breach.uid);
  if (!runtime?.alive) {
    nav.breach = null;
    return null;
  }
  const near = nearestPointOnRect(runtime.rect, ex, ey);
  const dist = Math.hypot(near.x - ex, near.y - ey);
  if (dist > reach) {
    if (nav.breach.stall && dist > reach * STALL_RELEASE_REACH_MUL) {
      nav.breach = null;
    }
    return null;
  }
  if (combatTargetKind === "player" && Math.hypot(px - ex, py - ey) <= dist) {
    return null;
  }
  const info = structures.breachInfo(e.defId);
  const scaled = scaledBreachDamage(info, e.combatTuning.wall.damage);
  // Counted for the whole attack cycle (cooldown included), so the attacker
  // dps on a wall stays steady instead of flickering every swing.
  structures.noteAttacker(runtime.uid, scaled.dps);
  return {
    uid: runtime.uid,
    x: near.x,
    y: near.y,
    hitDamage: scaled.hitDamage,
  };
}

/**
 * Structure hits follow the spawned wall damage, so night weakens and wave
 * scaling apply. Catalog breach info stays the unscaled baseline.
 */
function scaledBreachDamage(
  info: EnemyBreachInfo,
  wallDamage: number,
): { hitDamage: number; dps: number } {
  const catalog = info.wallDamage;
  if (catalog === undefined || catalog <= 0 || wallDamage === catalog) {
    return { hitDamage: info.hitDamage, dps: info.dps };
  }
  const mul = wallDamage / catalog;
  return { hitDamage: info.hitDamage * mul, dps: info.dps * mul };
}
