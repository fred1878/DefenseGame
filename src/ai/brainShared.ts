import { tuning } from "../tuning/gameTuning";
import type Phaser from "phaser";
import { DEFENSE_MAP, northWallApproachY, northWallAttackY } from "../config";
import { worldUnit } from "../config/worldScale";
import { findPath, type PathPoint } from "../pathfinding/astar";
import { hasLineOfSight } from "../pathfinding/los";
import type { NavGrid, NavPeerAgent } from "../pathfinding/grid";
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
  };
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

/** Movement / A* goal south of the wall plane. */
export function wallTargetPoint(
  ex: number,
  _ey: number,
  registry?: Phaser.Data.DataManager,
): { x: number; y: number } {
  return { x: ex, y: northWallApproachY(registry) };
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

export function replanEnemyPath(
  nav: EnemyNavState,
  grid: NavGrid,
  ex: number,
  ey: number,
  goalX: number,
  goalY: number,
  waypointRadius: number = DEFENSE_MAP.pathWaypointRadius,
  peerAgents?: readonly NavPeerAgent[],
  enemy?: Pick<EnemyInstance, "defId" | "behavior" | "sprite">,
): void {
  const reg = enemy?.sprite.scene.registry;
  const agentClearancePx =
    enemy && reg
      ? worldUnit(enemyPathClearancePx(enemy.defId), reg)
      : grid.clearancePx;
  const { path, reachedGoal } = findPath(
    grid,
    ex,
    ey,
    goalX,
    goalY,
    peerAgents,
    agentClearancePx,
  );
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
