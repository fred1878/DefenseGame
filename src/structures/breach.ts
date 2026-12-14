import {
  nearestPointOnRect,
  pointRectDistance,
  type BreachProfile,
  type NavBreach,
  type NavStructureRect,
} from "../pathfinding/grid";
import type { ResolvedEnemyCombat } from "../core/enemyTuning";
import {
  isTurretType,
  type BreachConfig,
  type StructureTypeId,
} from "./structureTypes";

/** Every shipped sapper tier (`fast_sapper`, `fast_sapper_t2`, …). */
export function isFastSapperDefId(defId: string): boolean {
  return defId === "fast_sapper" || defId.startsWith("fast_sapper_");
}

/** One living turret a sapper may path to (`breakId` is 1-based nav order). */
export type SapperTurretTarget = {
  uid: string;
  breakId: number;
  rect: NavStructureRect;
};

/**
 * When a turret's footprint is closer than the wall standing goal, sappers path
 * to its nearest point the same way they path to the settlement wall.
 */
export type SapperTurretPick = SapperTurretTarget & {
  goalX: number;
  goalY: number;
};

/**
 * Wall-siege step for fast sappers: closer turret becomes the movement goal and
 * breach target (assigned after replan so pathing does not clear it).
 */
export function applySapperWallSiegeGoal(
  nav: { breach: { uid: string; breakId: number; stall?: true } | null },
  ex: number,
  ey: number,
  wallGoalX: number,
  wallGoalY: number,
  turrets: readonly SapperTurretTarget[] | undefined,
  defId: string,
): { goalX: number; goalY: number; sapperTurretPick: SapperTurretPick | null } {
  let goalX = wallGoalX;
  let goalY = wallGoalY;
  if (!isFastSapperDefId(defId) || !turrets?.length) {
    return { goalX, goalY, sapperTurretPick: null };
  }
  const turret = sapperTurretGoalIfCloser(ex, ey, goalX, goalY, turrets);
  if (turret) {
    goalX = turret.goalX;
    goalY = turret.goalY;
    return { goalX, goalY, sapperTurretPick: turret };
  }
  if (nav.breach && !nav.breach.stall) {
    const sapperChoseTurret = turrets.some((t) => t.uid === nav.breach!.uid);
    if (sapperChoseTurret) nav.breach = null;
  }
  return { goalX, goalY, sapperTurretPick: null };
}

export function sapperTurretGoalIfCloser(
  ex: number,
  ey: number,
  wallGoalX: number,
  wallGoalY: number,
  turrets: readonly SapperTurretTarget[],
): SapperTurretPick | null {
  const wallDist = Math.hypot(wallGoalX - ex, wallGoalY - ey);
  let pick: SapperTurretPick | null = null;
  let bestDist = wallDist;
  for (const t of turrets) {
    const d = pointRectDistance(ex, ey, t.rect);
    if (d >= bestDist) continue;
    const near = nearestPointOnRect(t.rect, ex, ey);
    pick = { ...t, goalX: near.x, goalY: near.y };
    bestDist = d;
  }
  return pick;
}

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
 * `T x (hp / referenceHp) x own / (own + attackers)`. Tougher walls cost more,
 * damaged walls less, and walls already under attack get cheaper for everyone
 * (enemies converge on one breach). A* charges it once per structure entered.
 */
export function structureBreachCells(
  info: Pick<EnemyBreachInfo, "threshold" | "dps">,
  hpRemaining: number,
  attackersDps: number,
  cfg: BreachConfig,
): number {
  const share =
    info.dps > 0 ? info.dps / (info.dps + Math.max(0, attackersDps)) : 1;
  return info.threshold * (Math.max(0, hpRemaining) / cfg.referenceHp) * share;
}

/**
 * HP for the bash-vs-detour cost model. Sappers weight full-health turrets like
 * a full L1 palisade (`referenceHp`), not their lower sheet HP.
 */
export function breachCostHp(
  hp: number,
  hpMax: number,
  typeId: StructureTypeId | undefined,
  defId: string | undefined,
  cfg: BreachConfig,
): number {
  if (hp <= 0) return 0;
  if (
    defId &&
    isFastSapperDefId(defId) &&
    typeId &&
    isTurretType(typeId) &&
    hpMax > 0 &&
    hp >= hpMax * 0.99
  ) {
    return cfg.referenceHp;
  }
  return hp;
}

/** One solid structure as the cost model sees it. */
export type BreachStructureState = {
  /** False once destroyed: no cost entry is used for it. */
  alive: boolean;
  hp: number;
  hpMax?: number | undefined;
  typeId?: StructureTypeId | undefined;
};

/**
 * Fill `out[breakId]` (breakId = index + 1) with the extra path cost of
 * entering each structure for one enemy kind. Reuses `out` when it has the
 * right length.
 */
export function buildBreachExtraCost(
  info: Pick<EnemyBreachInfo, "threshold" | "dps">,
  structures: readonly BreachStructureState[],
  attackersDps: readonly number[],
  cfg: BreachConfig,
  out?: Float32Array,
  defId?: string | undefined,
): Float32Array {
  const extra =
    out && out.length === structures.length + 1
      ? out
      : new Float32Array(structures.length + 1);
  extra[0] = 0;
  for (let i = 0; i < structures.length; i++) {
    const s = structures[i]!;
    if (!s.alive) {
      extra[i + 1] = 0;
      continue;
    }
    const hp = breachCostHp(s.hp, s.hpMax ?? s.hp, s.typeId, defId, cfg);
    extra[i + 1] = structureBreachCells(info, hp, attackersDps[i] ?? 0, cfg);
  }
  return extra;
}

/**
 * Share of a structure's max HP in 25% steps; the cost cache only rebuilds when
 * a bucket or the (rounded) attacker dps on a structure changes, not on every hit.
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
  /** Enemy kind -> cost-model input (every kind can breach). */
  infoFor: (defId: string) => EnemyBreachInfo;
};

export type NavBreachField = NavBreach & {
  /**
   * Drop the cached cost arrays. The host calls this when a structure's HP
   * bucket or its rounded attacker dps changed (not on every hit).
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
      const extraCost = buildBreachExtraCost(
        host.infoFor(defId),
        host.structures,
        host.attackersDps(),
        host.cfg,
        hit?.profile.extraCost,
        defId,
      );
      const profile = hit?.profile ?? { extraCost };
      profile.extraCost = extraCost;
      cache.set(defId, { version, profile });
      return profile;
    },
    invalidate() {
      version += 1;
    },
  };
}
