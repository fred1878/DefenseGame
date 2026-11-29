import type { NavStructureRect } from "../pathfinding/grid";
import type { StructureRuntime } from "./structureRuntime";
import type { StructureLevelStats, StructureTypeId } from "./structureTypes";

/** An enemy as the structure rules see it (world px). */
export type CombatTarget = {
  id: string;
  x: number;
  y: number;
  radius: number;
};

/** What a trap can do to the world; the scene wires these to damage and status code. */
export type TrapSinks = {
  hurt(targetId: string, amount: number): void;
  slow(targetId: string, slowFraction: number, durationMs: number): void;
};

/** Converts default-2x world units (stats in `structures.json`) to world px. */
export type WuConverter = (wu: number) => number;

export function levelStats(
  r: Pick<StructureRuntime, "level">,
  levels: readonly StructureLevelStats[],
): StructureLevelStats | undefined {
  return levels[Math.min(levels.length, Math.max(1, r.level)) - 1];
}

/** A trap, tar pit or keg that still has uses left and has not fallen. */
export function structureArmed(
  r: Pick<StructureRuntime, "alive" | "charges">,
): boolean {
  return r.alive && (r.charges === undefined || r.charges > 0);
}

function pointRectDistance(x: number, y: number, rect: NavStructureRect) {
  const dx = Math.max(Math.abs(x - rect.x) - rect.w / 2, 0);
  const dy = Math.max(Math.abs(y - rect.y) - rect.h / 2, 0);
  return Math.hypot(dx, dy);
}

/** Enemy is standing on the tile: its centre is within half its body of the footprint. */
export function standsOn(t: CombatTarget, rect: NavStructureRect): boolean {
  return pointRectDistance(t.x, t.y, rect) <= t.radius * 0.5;
}

function spend(r: StructureRuntime, n = 1): void {
  if (r.charges !== undefined) r.charges = Math.max(0, r.charges - n);
}

/** Decay per-enemy cooldowns and forget enemies that are gone. */
function decayCooldowns(r: StructureRuntime, dtMs: number): void {
  for (const [id, left] of r.cooldowns) {
    const next = left - dtMs;
    if (next <= 0) r.cooldowns.delete(id);
    else r.cooldowns.set(id, next);
  }
}

/**
 * Spike trap: each enemy on the tile takes `damage` once per `cooldownMs`; a
 * trigger spends one charge. Returns the number of triggers this tick.
 */
export function tickSpikeTrap(
  r: StructureRuntime,
  stats: StructureLevelStats,
  targets: readonly CombatTarget[],
  dtMs: number,
  sinks: TrapSinks,
): number {
  decayCooldowns(r, dtMs);
  if (!structureArmed(r)) return 0;
  const cooldown = stats.cooldownMs ?? 700;
  const damage = stats.damage ?? 0;
  let triggers = 0;
  for (const t of targets) {
    if (!structureArmed(r)) break;
    if (r.cooldowns.has(t.id) || !standsOn(t, r.rect)) continue;
    r.cooldowns.set(t.id, cooldown);
    spend(r);
    sinks.hurt(t.id, damage);
    triggers++;
  }
  return triggers;
}

/**
 * Tar pit: every enemy on the tile is slowed (refreshed each tick). While at
 * least one enemy stands in it the pit wears: one charge per `cooldownMs`, no
 * matter how many enemies, so wear is bounded per night.
 */
export function tickTarPit(
  r: StructureRuntime,
  stats: StructureLevelStats,
  targets: readonly CombatTarget[],
  dtMs: number,
  sinks: TrapSinks,
): number {
  if (!structureArmed(r)) return 0;
  const pct = (stats.slowPct ?? 0) / 100;
  const ms = stats.slowMs ?? 1500;
  let inside = 0;
  for (const t of targets) {
    if (!standsOn(t, r.rect)) continue;
    inside++;
    sinks.slow(t.id, pct, ms);
  }
  if (inside > 0) {
    r.timerMs += dtMs;
    const wearEvery = stats.cooldownMs ?? 500;
    while (r.timerMs >= wearEvery) {
      r.timerMs -= wearEvery;
      spend(r);
    }
  }
  return inside;
}

/** A keg goes off when an enemy comes within `triggerPx` of its centre. */
export function kegTriggered(
  r: StructureRuntime,
  triggerPx: number,
  targets: readonly CombatTarget[],
): boolean {
  if (!structureArmed(r)) return false;
  for (const t of targets) {
    if (Math.hypot(t.x - r.rect.x, t.y - r.rect.y) - t.radius <= triggerPx) {
      return true;
    }
  }
  return false;
}

/** Ids of targets whose body reaches into the blast circle. */
export function blastVictims(
  x: number,
  y: number,
  radiusPx: number,
  targets: readonly CombatTarget[],
): string[] {
  const out: string[] = [];
  for (const t of targets) {
    if (Math.hypot(t.x - x, t.y - y) - t.radius <= radiusPx) out.push(t.id);
  }
  return out;
}

/** Keg blast damage for one hit, scaled for a hero-triggered detonation. */
export function kegBlastDamage(
  stats: StructureLevelStats,
  heroMul: number,
  byHero: boolean,
): number {
  return (stats.damage ?? 0) * (byHero ? heroMul : 1);
}

/** One shot a turret wants to fire (the scene turns it into a projectile). */
export type TurretShot = {
  fromX: number;
  fromY: number;
  angle: number;
  damage: number;
  /** Targets the bolt may hit before it is spent (ballista: `pierce`; arrows: 1). */
  hits: number;
};

export type TurretGeometry = {
  rangePx: number;
  minRangePx: number;
  /** World y of the settlement wall: enemies nearest to it are the most urgent. */
  wallY: number;
};

/**
 * Turret target: among enemies in the ring `[minRange, range]`, the one closest
 * to the wall (most advanced), ties broken by distance to the turret.
 */
export function pickTurretTarget(
  r: Pick<StructureRuntime, "rect">,
  targets: readonly CombatTarget[],
  geo: TurretGeometry,
): CombatTarget | null {
  let best: CombatTarget | null = null;
  let bestWall = Number.POSITIVE_INFINITY;
  let bestDist = Number.POSITIVE_INFINITY;
  for (const t of targets) {
    const d = Math.hypot(t.x - r.rect.x, t.y - r.rect.y);
    if (d - t.radius > geo.rangePx || d < geo.minRangePx) continue;
    const toWall = Math.abs(t.y - geo.wallY);
    if (
      toWall < bestWall - 1e-6 ||
      (Math.abs(toWall - bestWall) <= 1e-6 && d < bestDist)
    ) {
      best = t;
      bestWall = toWall;
      bestDist = d;
    }
  }
  return best;
}

/**
 * Turret cadence: `timerMs` counts the reload down; when it is ready and a
 * target is in the ring it fires and reloads for `cooldownMs`. Returns the
 * shot (and always the aim angle through `aim`) so the scene can draw it.
 */
export function tickTurret(
  r: StructureRuntime,
  stats: StructureLevelStats,
  targets: readonly CombatTarget[],
  dtMs: number,
  geo: TurretGeometry,
  aim: { angle: number | null },
): TurretShot | null {
  r.timerMs = Math.max(0, r.timerMs - dtMs);
  aim.angle = null;
  if (!r.alive) return null;
  const target = pickTurretTarget(r, targets, geo);
  if (!target) return null;
  const angle = Math.atan2(target.y - r.rect.y, target.x - r.rect.x);
  aim.angle = angle;
  if (r.timerMs > 0) return null;
  r.timerMs = stats.cooldownMs ?? 700;
  return {
    fromX: r.rect.x,
    fromY: r.rect.y,
    angle,
    damage: stats.damage ?? 0,
    hits: Math.max(1, stats.pierce ?? 1),
  };
}

/** Turret types (solid shooters driven by `tickTurret`). */
export const TURRET_TYPES: readonly StructureTypeId[] = [
  "arrow_turret",
  "ballista",
];

/** Types whose runtime is driven by `tickStructureTraps`. */
export const TRAP_TYPES: readonly StructureTypeId[] = [
  "spike_trap",
  "tar_pit",
  "powder_keg",
];
