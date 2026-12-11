import { tuning } from "../tuning/gameTuning";
import type Phaser from "phaser";
import {
  DEFENSE_MAP,
  defenseHalfHeight,
  defenseHalfWidth,
  northWallApproachY,
  northWallAttackY,
} from "../config";
import { defenseGateSpan, defenseWallTargetsGate } from "../config/defense";
import { worldUnit } from "../config/worldScale";
import { findPath, type PathPoint } from "../pathfinding/astar";
import { hasLineOfSight } from "../pathfinding/los";
import type {
  BreachPathOptions,
  NavGrid,
  NavPeerAgent,
} from "../pathfinding/grid";
import type { EnemyInstance } from "../entities/Enemy";
import {
  enemyPathClearancePx,
  playerPathClearancePx,
} from "../entities/entityPhysics";

export type EnemyTargetKind = "wall" | "player";

/** Night defense protects the wall; endless training hunts the player only. */
export type EnemyObjectiveMode = "defendWall" | "huntPlayer";

export type EnemyNavState = {
  targetKind: EnemyTargetKind;
  path: PathPoint[];
  pathIndex: number;
  replanMs: number;
  lastKnownPlayerX: number;
  lastKnownPlayerY: number;
  chaseMemoryMs: number;
  wallTransitionMs: number;
  /** Accumulated ms while not gaining on the active path waypoint (physics stuck). */
  pathStallMs: number;
  /** Closest distance to the active waypoint since last replan / advance. */
  pathStallBestDist: number;
  /** Whether the last A* replan reached the goal cell (false = nearest-walkable fallback only). */
  pathGoalReached: boolean;
  /** Sticky pack/hold frame while the player cell is unreachable (small knockback ignored). */
  meleePackAnchorX?: number | undefined;
  meleePackAnchorY?: number | undefined;
  /**
   * Structure this enemy bashes: the first one on the cheapest breach-aware
   * path, or (`stall: true`) the one it was stuck against for
   * `breach.stallBreachMs`. `breakId` is 1-based into the grid's structure list.
   */
  breach: { uid: string; breakId: number; stall?: true } | null;
  /** ms the enemy has hardly moved while heading somewhere (breach stall fallback). */
  stuckMs: number;
  stuckX: number;
  stuckY: number;
};

export type EnemyTargetResolution = {
  targetKind: EnemyTargetKind;
  goalX: number;
  goalY: number;
};

export function createEnemyNav(): EnemyNavState {
  return {
    targetKind: "wall",
    path: [],
    pathIndex: 0,
    replanMs: 0,
    lastKnownPlayerX: 0,
    lastKnownPlayerY: 0,
    chaseMemoryMs: 0,
    wallTransitionMs: 0,
    pathStallMs: 0,
    pathStallBestDist: Infinity,
    pathGoalReached: false,
    breach: null,
    stuckMs: 0,
    stuckX: Number.NaN,
    stuckY: Number.NaN,
  };
}

/** Minimum progress per call that still counts as "moving" (world px). */
const STUCK_MIN_MOVE_PX = 0.35;

/**
 * Track how long an enemy has barely moved. Call once per tick while it should
 * be travelling (not while attacking); `reset` clears it.
 */
export function noteEnemyStuck(
  nav: EnemyNavState,
  ex: number,
  ey: number,
  deltaMs: number,
  moving: boolean,
): number {
  const moved = Math.hypot(ex - nav.stuckX, ey - nav.stuckY);
  nav.stuckX = ex;
  nav.stuckY = ey;
  if (!moving || !(moved < STUCK_MIN_MOVE_PX * Math.max(1, deltaMs / 16))) {
    nav.stuckMs = 0;
  } else {
    nav.stuckMs += deltaMs;
  }
  return nav.stuckMs;
}

/** Force an early A* replan when arcade collision keeps the enemy from reaching waypoints. */
export function noteEnemyPathProgress(
  nav: EnemyNavState,
  ex: number,
  ey: number,
  deltaMs: number,
  waypointRadius: number,
  stallThresholdMs = DEFENSE_MAP.pathStallMs,
  minProgressPx = 3,
): void {
  if (nav.path.length === 0 || nav.pathIndex >= nav.path.length) {
    nav.pathStallMs = 0;
    nav.pathStallBestDist = Infinity;
    return;
  }
  const wp = nav.path[nav.pathIndex]!;
  const d = Math.hypot(wp.x - ex, wp.y - ey);
  if (d <= waypointRadius) {
    nav.pathStallMs = 0;
    nav.pathStallBestDist = Infinity;
    return;
  }
  if (d < nav.pathStallBestDist - minProgressPx) {
    nav.pathStallBestDist = d;
    nav.pathStallMs = 0;
    return;
  }
  nav.pathStallMs += deltaMs;
  if (nav.pathStallMs >= stallThresholdMs) {
    nav.replanMs = 0;
    nav.pathStallMs = 0;
    nav.pathStallBestDist = d;
  }
}

/**
 * Per-tick cache for the player-aggro grid raycast. The enemy tick and the
 * enemy's own behaviour resolve a target from the same positions in one frame,
 * so the LOS ray should run once. Any position change (a wall-melee snap moves
 * the enemy) invalidates it, keeping both resolutions exact.
 */
export type PlayerAggroProbe = {
  los: boolean;
  ex: number;
  ey: number;
  px: number;
  py: number;
};

export function createPlayerAggroProbe(): PlayerAggroProbe {
  // NaN never equals a position, so the first resolution always casts.
  return {
    los: false,
    ex: Number.NaN,
    ey: Number.NaN,
    px: Number.NaN,
    py: Number.NaN,
  };
}

/** Instantaneous aggro check (LOS + radius); does not apply chase memory. */
export function pickEnemyTarget(
  grid: NavGrid,
  ex: number,
  ey: number,
  px: number,
  py: number,
  aggroRadius: number = tuning("enemyAi").playerAggroRadiusWu,
  objective: EnemyObjectiveMode = "defendWall",
  probe?: PlayerAggroProbe,
): EnemyTargetKind {
  if (objective === "huntPlayer") {
    return "player";
  }
  if (hasLivePlayerAggro(grid, ex, ey, px, py, aggroRadius, probe)) {
    return "player";
  }
  return "wall";
}

function probeLineOfSight(
  probe: PlayerAggroProbe,
  grid: NavGrid,
  ex: number,
  ey: number,
  px: number,
  py: number,
): boolean {
  if (
    probe.ex !== ex ||
    probe.ey !== ey ||
    probe.px !== px ||
    probe.py !== py
  ) {
    probe.los = hasLineOfSight(grid, ex, ey, px, py);
    probe.ex = ex;
    probe.ey = ey;
    probe.px = px;
    probe.py = py;
  }
  return probe.los;
}

function hasLivePlayerAggro(
  grid: NavGrid,
  ex: number,
  ey: number,
  px: number,
  py: number,
  aggroRadius: number = tuning("enemyAi").playerAggroRadiusWu,
  probe?: PlayerAggroProbe,
): boolean {
  const dist = Math.hypot(px - ex, py - ey);
  if (dist > aggroRadius) return false;
  return probe
    ? probeLineOfSight(probe, grid, ex, ey, px, py)
    : hasLineOfSight(grid, ex, ey, px, py);
}

/** Target resolution with chase memory and wall-abandon transition flags on nav. */
export function resolveEnemyTarget(
  nav: EnemyNavState,
  grid: NavGrid,
  ex: number,
  ey: number,
  px: number,
  py: number,
  deltaMs: number,
  aggroRadius: number = tuning("enemyAi").playerAggroRadiusWu,
  objective: EnemyObjectiveMode = "defendWall",
  registry?: Phaser.Data.DataManager,
  probe?: PlayerAggroProbe,
): EnemyTargetResolution {
  if (objective === "huntPlayer") {
    nav.lastKnownPlayerX = px;
    nav.lastKnownPlayerY = py;
    nav.chaseMemoryMs = tuning("enemyAi").playerChaseMemoryMs;
    nav.targetKind = "player";
    nav.wallTransitionMs = 0;
    return { targetKind: "player", goalX: px, goalY: py };
  }
  if (hasLivePlayerAggro(grid, ex, ey, px, py, aggroRadius, probe)) {
    nav.lastKnownPlayerX = px;
    nav.lastKnownPlayerY = py;
    nav.chaseMemoryMs = tuning("enemyAi").playerChaseMemoryMs;
    nav.targetKind = "player";
    nav.wallTransitionMs = 0;
    return { targetKind: "player", goalX: px, goalY: py };
  }

  if (nav.chaseMemoryMs > 0) {
    nav.chaseMemoryMs = Math.max(0, nav.chaseMemoryMs - deltaMs);
    if (nav.chaseMemoryMs > 0) {
      nav.targetKind = "player";
      return {
        targetKind: "player",
        goalX: nav.lastKnownPlayerX,
        goalY: nav.lastKnownPlayerY,
      };
    }
  }

  const wasChasingPlayer = nav.targetKind === "player";
  nav.targetKind = "wall";
  if (wasChasingPlayer) {
    nav.wallTransitionMs = tuning("enemyAi").wallVelocityBlendMs;
  }
  const wall = wallTargetPoint(ex, ey, registry);
  return { targetKind: "wall", goalX: wall.x, goalY: wall.y };
}

/**
 * Movement / A* goal south of the wall plane: the enemy's own column, or the
 * gate centre when the map's wall target is the gate.
 */
export function wallTargetPoint(
  ex: number,
  _ey: number,
  registry?: Phaser.Data.DataManager,
): { x: number; y: number } {
  const x = defenseWallTargetsGate() ? defenseGateSpan(registry).centerX : ex;
  return { x, y: northWallApproachY(registry) };
}

/** Combat targeting plane on the wall (projectiles, swing arcs, range checks). */
export function wallCombatPoint(
  ex: number,
  registry?: Phaser.Data.DataManager,
): { x: number; y: number } {
  return { x: ex, y: northWallAttackY(registry) };
}

/** World-scaled player nav footprint while routing to the wall. */
export function wallPathingPlayerClearancePx(
  registry: Phaser.Data.DataManager | undefined,
): number {
  if (!registry) return playerPathClearancePx();
  return worldUnit(playerPathClearancePx(), registry);
}

/** Optional player position when routing to the wall so peers do not path through the hero. */
export function pathingPeerAgents(
  peerAgents: readonly NavPeerAgent[] | undefined,
  targetKind: EnemyTargetKind,
  playerX: number,
  playerY: number,
  playerClearancePx?: number,
): readonly NavPeerAgent[] {
  if (targetKind !== "wall") return peerAgents ?? [];
  return [
    ...(peerAgents ?? []),
    { x: playerX, y: playerY, clearancePx: playerClearancePx },
  ];
}

/** Breach profile for this enemy on this grid (undefined: structures stay walls). */
function breachOptionsFor(
  nav: EnemyNavState,
  grid: NavGrid,
  enemy:
    | (Pick<EnemyInstance, "defId"> & Partial<Pick<EnemyInstance, "combat">>)
    | undefined,
): BreachPathOptions | undefined {
  const field = grid.breach;
  if (!field || !enemy) return undefined;
  const profile = field.profileFor(enemy.defId);
  if (!profile) return undefined;
  const committed = nav.breach;
  if (!committed) return profile;
  // Mid-swing at the structure: stickiest. Otherwise the standard hysteresis.
  const swinging = enemy.combat !== undefined && enemy.combat.phase !== "idle";
  return {
    extraCost: profile.extraCost,
    committedId: committed.breakId,
    committedFactor: swinging ? field.committedDiscount : field.hysteresis,
  };
}

/**
 * Breach target after a replan: the first structure on the new path. A
 * stall-chosen target (the enemy was physically stuck against it) survives a
 * path that crosses no structure, until that structure falls; the breach step
 * drops it once the enemy has moved away.
 */
export function nextBreachTarget(
  prev: EnemyNavState["breach"],
  grid: NavGrid,
  firstBreakId: number | undefined,
): EnemyNavState["breach"] {
  const uids = grid.breach?.uids;
  if (firstBreakId !== undefined && uids?.[firstBreakId - 1]) {
    return { uid: uids[firstBreakId - 1]!, breakId: firstBreakId };
  }
  if (prev?.stall && uids?.[prev.breakId - 1] === prev.uid) return prev;
  return null;
}

export function replanEnemyPath(
  nav: EnemyNavState,
  grid: NavGrid,
  ex: number,
  ey: number,
  goalX: number,
  goalY: number,
  waypointRadius: number = DEFENSE_MAP.pathWaypointRadius,
  peerAgents?: readonly NavPeerAgent[],
  enemy?: Pick<EnemyInstance, "defId" | "behavior" | "sprite"> &
    Partial<Pick<EnemyInstance, "combat">>,
  allowBreach = true,
): void {
  const reg = enemy?.sprite.scene.registry;
  const agentClearancePx =
    enemy && reg
      ? worldUnit(enemyPathClearancePx(enemy.defId), reg)
      : grid.clearancePx;
  const breach = allowBreach ? breachOptionsFor(nav, grid, enemy) : undefined;
  // A side spawn stands outside the field, where the grid has no cell: plan
  // from the nearest edge cell so the body walks in along the road instead of
  // drifting on a straight line.
  const halfW = defenseHalfWidth(reg);
  const halfH = defenseHalfHeight(reg);
  const fromX = Math.min(halfW - 1, Math.max(-halfW + 1, ex));
  const fromY = Math.min(halfH - 1, Math.max(-halfH + 1, ey));
  const { path, reachedGoal, firstBreakId } = findPath(
    grid,
    fromX,
    fromY,
    goalX,
    goalY,
    peerAgents,
    agentClearancePx,
    breach,
  );
  nav.breach = nextBreachTarget(nav.breach, grid, firstBreakId);
  nav.path = path;
  nav.pathGoalReached = reachedGoal;
  nav.pathIndex = 0;
  nav.pathStallMs = 0;
  nav.pathStallBestDist = Infinity;
  const first = path[0];
  if (first && Math.hypot(first.x - ex, first.y - ey) < waypointRadius) {
    nav.pathIndex = 1;
  }
}
