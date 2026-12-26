import { findPath, type PathFindResult, type PathPoint } from "./astar";
import {
  navGridBounds,
  type BreachPathOptions,
  type NavGrid,
  type NavGridBounds,
  type NavPeerAgent,
} from "./grid";

/** Axis-aligned world rectangle a body must stay inside. */
export type NavBounds = NavGridBounds;

/** Shared path fields every ground traveler keeps between frames. */
export type NavPathState = {
  path: PathPoint[];
  pathIndex: number;
  replanMs: number;
  /** Accumulated ms while not gaining on the active path waypoint. */
  pathStallMs: number;
  /** Closest distance to the active waypoint since last replan / advance. */
  pathStallBestDist: number;
  /** Whether the last A* replan reached the goal cell. */
  pathGoalReached: boolean;
};

/** Inputs shared by one A* plan. */
export type NavPlanOptions = {
  /** World rectangle the start point is clamped into (defaults to the grid). */
  bounds?: NavBounds | undefined;
  /** Path clearance for this body; defaults to the grid's static clearance. */
  agentClearancePx?: number | undefined;
  peerAgents?: readonly NavPeerAgent[] | undefined;
  /** Skip the first waypoint when the body already stands within this radius. */
  waypointRadius?: number | undefined;
  breach?: BreachPathOptions | undefined;
};

/** Inputs for following a path one frame. */
export type NavTargetOptions = NavPlanOptions & {
  bounds: NavBounds;
  waypointRadius: number;
  /** A* replan cadence, in ms. */
  replanMs: number;
  /** No-progress time that forces an emergency replan (default 400 ms). */
  stallMs?: number | undefined;
  /** Minimum movement that counts as progress (default 3 px). */
  stallProgressPx?: number | undefined;
};

/** World point the traveler should head for this frame. */
export type NavTarget = {
  x: number;
  y: number;
  /** True when the target is the final goal (or the last path waypoint). */
  isFinal: boolean;
};

/** Result of one position-based step along a nav path. */
export type NavMoveResult = {
  x: number;
  y: number;
  moved: boolean;
  dx: number;
  dy: number;
};

/** One body to route around, tagged with its stable id. */
export type NavPeerRow = NavPeerAgent & { id: string };

/**
 * Per-frame peer list with pooled rows: fill it from the living bodies each
 * frame, pass `rows` to A*, and the next frame rewrites the same objects.
 */
export class NavPeerRowBuffer {
  readonly rows: NavPeerRow[] = [];
  private readonly pool: NavPeerRow[] = [];
  private count = 0;

  reset(): void {
    this.rows.length = 0;
    this.count = 0;
  }

  add(id: string, x: number, y: number, clearancePx: number): void {
    const index = this.count;
    this.count += 1;
    let row = this.pool[index];
    if (!row) {
      row = { id: "", x: 0, y: 0, clearancePx: 0 };
      this.pool[index] = row;
    }
    row.id = id;
    row.x = x;
    row.y = y;
    row.clearancePx = clearancePx;
    this.rows.push(row);
  }
}

const DEFAULT_STALL_MS = 400;
const DEFAULT_STALL_PROGRESS_PX = 3;
const BOUNDS_INSET_PX = 1;

/** Fresh empty path state for one ground body. */
export function createNavPathState(): NavPathState {
  return {
    path: [],
    pathIndex: 0,
    replanMs: 0,
    pathStallMs: 0,
    pathStallBestDist: Number.POSITIVE_INFINITY,
    pathGoalReached: false,
  };
}

/** Clamp a point inside the bounds, leaving a one-pixel edge margin. */
export function clampToNavBounds(
  bounds: NavBounds,
  x: number,
  y: number,
): { x: number; y: number } {
  return {
    x: Math.min(
      bounds.maxX - BOUNDS_INSET_PX,
      Math.max(bounds.minX + BOUNDS_INSET_PX, x),
    ),
    y: Math.min(
      bounds.maxY - BOUNDS_INSET_PX,
      Math.max(bounds.minY + BOUNDS_INSET_PX, y),
    ),
  };
}

/**
 * Run A* from a clamped start point to a world goal. Defense breach costs and
 * peer avoidance ride on the same call, so every ground traveler shares one
 * planner.
 */
export function findNavPath(
  grid: NavGrid,
  ex: number,
  ey: number,
  goalX: number,
  goalY: number,
  options: NavPlanOptions = {},
): PathFindResult {
  const bounds = options.bounds ?? navGridBounds(grid);
  const from = clampToNavBounds(bounds, ex, ey);
  return findPath(
    grid,
    from.x,
    from.y,
    goalX,
    goalY,
    options.peerAgents,
    options.agentClearancePx ?? grid.clearancePx,
    options.breach,
  );
}

/**
 * Plan a new path and store it on the body's nav state. Returns the raw A*
 * result so Defense breach callers can read the crossed structure.
 */
export function replanNavPath(
  state: NavPathState,
  grid: NavGrid,
  ex: number,
  ey: number,
  goalX: number,
  goalY: number,
  options: NavPlanOptions = {},
): PathFindResult {
  const result = findNavPath(grid, ex, ey, goalX, goalY, options);
  state.path = result.path;
  state.pathGoalReached = result.reachedGoal;
  state.pathIndex = 0;
  state.pathStallMs = 0;
  state.pathStallBestDist = Number.POSITIVE_INFINITY;
  const first = result.path[0];
  const waypointRadius = options.waypointRadius ?? 0;
  if (
    first &&
    waypointRadius > 0 &&
    Math.hypot(first.x - ex, first.y - ey) < waypointRadius
  ) {
    state.pathIndex = 1;
  }
  return result;
}

/**
 * Track how long a traveler has failed to get closer to its active waypoint.
 * A stall forces an early replan.
 */
export function noteNavPathProgress(
  state: NavPathState,
  ex: number,
  ey: number,
  deltaMs: number,
  waypointRadius: number,
  stallMs: number,
  minProgressPx: number,
): void {
  if (state.path.length === 0 || state.pathIndex >= state.path.length) {
    state.pathStallMs = 0;
    state.pathStallBestDist = Number.POSITIVE_INFINITY;
    return;
  }
  const wp = state.path[state.pathIndex]!;
  const d = Math.hypot(wp.x - ex, wp.y - ey);
  if (d <= waypointRadius) {
    state.pathStallMs = 0;
    state.pathStallBestDist = Number.POSITIVE_INFINITY;
    return;
  }
  if (d < state.pathStallBestDist - minProgressPx) {
    state.pathStallBestDist = d;
    state.pathStallMs = 0;
    return;
  }
  state.pathStallMs += deltaMs;
  if (state.pathStallMs >= stallMs) {
    state.replanMs = 0;
    state.pathStallMs = 0;
    state.pathStallBestDist = d;
  }
}

/**
 * Advance past every waypoint already within reach and return the next one,
 * or null when the path is finished.
 */
export function nextNavWaypoint(
  state: NavPathState,
  ex: number,
  ey: number,
  waypointRadius: number,
): PathPoint | null {
  while (state.pathIndex < state.path.length) {
    const point = state.path[state.pathIndex]!;
    if (Math.hypot(point.x - ex, point.y - ey) > waypointRadius) {
      return point;
    }
    state.pathIndex += 1;
  }
  return null;
}

/** Replan when needed, track stalls, and return this frame's waypoint. */
export function navPathTarget(
  state: NavPathState,
  grid: NavGrid,
  ex: number,
  ey: number,
  goalX: number,
  goalY: number,
  deltaMs: number,
  options: NavTargetOptions,
): NavTarget {
  state.replanMs = Math.max(0, state.replanMs - deltaMs);
  if (state.replanMs <= 0 || state.path.length === 0) {
    replanNavPath(state, grid, ex, ey, goalX, goalY, options);
    state.replanMs = options.replanMs;
  }
  noteNavPathProgress(
    state,
    ex,
    ey,
    deltaMs,
    options.waypointRadius,
    options.stallMs ?? DEFAULT_STALL_MS,
    options.stallProgressPx ?? DEFAULT_STALL_PROGRESS_PX,
  );
  const wp = nextNavWaypoint(state, ex, ey, options.waypointRadius);
  if (!wp) return { x: goalX, y: goalY, isFinal: true };
  return {
    x: wp.x,
    y: wp.y,
    isFinal: state.pathIndex === state.path.length - 1,
  };
}

/**
 * Position-based step along a nav path: replan, follow waypoints, stop within
 * `stopPx` of the final goal, clamp to bounds. The caller settles collisions.
 */
export function followNavPath(
  state: NavPathState,
  grid: NavGrid,
  ex: number,
  ey: number,
  goalX: number,
  goalY: number,
  deltaMs: number,
  options: NavTargetOptions & { speedPxPerSec: number; stopPx: number },
): NavMoveResult {
  const target = navPathTarget(
    state,
    grid,
    ex,
    ey,
    goalX,
    goalY,
    deltaMs,
    options,
  );
  const stopPx = target.isFinal ? options.stopPx : 0;
  const dx = target.x - ex;
  const dy = target.y - ey;
  const dist = Math.hypot(dx, dy);
  if (dist <= stopPx || dist <= 0.001) {
    return { x: ex, y: ey, moved: false, dx: 0, dy: 0 };
  }
  const step = options.speedPxPerSec * (deltaMs / 1000);
  const k = Math.min(1, step / dist);
  const next = clampToNavBounds(options.bounds, ex + dx * k, ey + dy * k);
  const movedX = next.x - ex;
  const movedY = next.y - ey;
  const moved = movedX !== 0 || movedY !== 0;
  return {
    x: next.x,
    y: next.y,
    moved,
    dx: moved ? movedX : 0,
    dy: moved ? movedY : 0,
  };
}
