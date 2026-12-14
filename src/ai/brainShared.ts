import { tuning } from "../tuning/gameTuning";
import type Phaser from "phaser";
import {
  DEFENSE_MAP,
  defenseHalfHeight,
  defenseHalfWidth,
  northWallApproachY,
} from "../config";
import {
  defenseGateSpan,
  defenseWallHitPoint,
  defenseWallTargetsGate,
} from "../config/defense";
import { worldUnit } from "../config/worldScale";
import {
  findPath,
  type PathFindResult,
  type PathPoint,
} from "../pathfinding/astar";
import { hasLineOfSight } from "../pathfinding/los";
import {
  nearestPointOnRect,
  type BreachPathOptions,
  type NavGrid,
  type NavPeerAgent,
} from "../pathfinding/grid";
import type {
  SapperTurretPick,
  SapperTurretTarget,
} from "../structures/breach";
import { getStructuresConfig } from "../structures/structuresConfig";
import { recordSapperPathPick } from "./sapperPathPickMetrics";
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
   * Wall standing spot this enemy walks to while its own column is taken; kept
   * until the spot is taken by another body, unreachable, or the enemy turns on
   * the player (so it does not run back to an old spot after the fight).
   */
  wallSlotX?: number | undefined;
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
  ignorePlayerAggro?: boolean,
): EnemyTargetKind {
  if (ignorePlayerAggro) {
    return "wall";
  }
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
  /** Living allies that may stand on the wall spot this enemy wants (no self). */
  wallAllies?: readonly WallSpotBody[],
  ignorePlayerAggro?: boolean,
  /** Frame scan of the wall bodies; replaces the linear `wallAllies` scan. */
  wallCrowd?: WallSpotCrowd,
): EnemyTargetResolution {
  if (ignorePlayerAggro) {
    nav.chaseMemoryMs = 0;
  }
  if (objective === "huntPlayer" && !ignorePlayerAggro) {
    nav.lastKnownPlayerX = px;
    nav.lastKnownPlayerY = py;
    nav.chaseMemoryMs = tuning("enemyAi").playerChaseMemoryMs;
    nav.targetKind = "player";
    nav.wallTransitionMs = 0;
    nav.wallSlotX = undefined;
    return { targetKind: "player", goalX: px, goalY: py };
  }
  if (
    !ignorePlayerAggro &&
    hasLivePlayerAggro(grid, ex, ey, px, py, aggroRadius, probe)
  ) {
    nav.lastKnownPlayerX = px;
    nav.lastKnownPlayerY = py;
    nav.chaseMemoryMs = tuning("enemyAi").playerChaseMemoryMs;
    nav.targetKind = "player";
    nav.wallTransitionMs = 0;
    nav.wallSlotX = undefined;
    return { targetKind: "player", goalX: px, goalY: py };
  }

  if (!ignorePlayerAggro && nav.chaseMemoryMs > 0) {
    nav.chaseMemoryMs = Math.max(0, nav.chaseMemoryMs - deltaMs);
    if (nav.chaseMemoryMs > 0) {
      nav.targetKind = "player";
      nav.wallSlotX = undefined;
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
  const wall = wallStandGoal(nav, ex, ey, registry, wallAllies, wallCrowd);
  return { targetKind: "wall", goalX: wall.x, goalY: wall.y };
}

/**
 * Movement / A* goal south of the wall plane: the enemy's own column, or the
 * nearest point of the gate when the map's wall target is the gate. Bodies
 * spread across the gate instead of queueing on one point, and a body still
 * walking in beside the wall cuts in diagonally rather than along the stone.
 */
export function wallTargetPoint(
  ex: number,
  _ey: number,
  registry?: Phaser.Data.DataManager,
): { x: number; y: number } {
  const y = northWallApproachY(registry);
  if (!defenseWallTargetsGate()) return { x: ex, y };
  const gate = defenseGateSpan(registry);
  return { x: Math.min(Math.max(ex, gate.leftX), gate.rightX), y };
}

/** Spacing between the wall standing spots, in authored world units. */
const WALL_SPOT_SPACING_WU = 40;

/** Spots tried either side of an enemy's own column on a shared wall. */
const WALL_SPOT_SIDE_SPOTS = 2;

export function wallSpotSpacingPx(registry?: Phaser.Data.DataManager): number {
  return registry
    ? worldUnit(WALL_SPOT_SPACING_WU, registry)
    : WALL_SPOT_SPACING_WU;
}

/** Standing spots along the wall line: the gate, or both sides of a column. */
function wallSpotXs(
  ex: number,
  spacing: number,
  registry?: Phaser.Data.DataManager,
): number[] {
  if (!defenseWallTargetsGate()) {
    const xs: number[] = [];
    for (let k = 1; k <= WALL_SPOT_SIDE_SPOTS; k++) {
      xs.push(ex - k * spacing, ex + k * spacing);
    }
    return xs;
  }
  const gate = defenseGateSpan(registry);
  const xs: number[] = [];
  for (let x = gate.leftX + spacing / 2; x < gate.rightX; x += spacing) {
    xs.push(x);
  }
  return xs;
}

/** A body in the wall crowd, and whether it still heads for the wall. */
export type WallSpotBody = {
  x: number;
  y: number;
  /** `false` once the body turned on the player: it no longer holds a spot. */
  wallBound?: boolean;
};

/** Spot x reach in spot spacings: a full spot, or the narrow column behind it. */
const SPOT_WINDOW = 0.8;
const COLUMN_WINDOW = 0.4;

/** One body of the per-frame wall scan. */
export type WallSpotScanEntry = {
  x: number;
  y: number;
  id: string;
  wallBound: boolean;
};

/** Every wall body sorted by x, so a spot crowd is a short x-window. */
export type WallSpotScan = readonly WallSpotScanEntry[];

/** The scan plus the body that asks; a body is never in its own crowd. */
export type WallSpotCrowd = {
  scan: WallSpotScan;
  selfId: string;
};

/**
 * Bodies on or queued behind one spot. A body that left for the player holds
 * no spot, so the spot frees as soon as it turns away.
 */
function wallSpotCrowd(
  x: number,
  approachY: number,
  spacing: number,
  allies?: readonly WallSpotBody[],
  window = SPOT_WINDOW,
): number {
  let crowd = 0;
  for (const ally of allies ?? []) {
    if (ally.wallBound === false) continue;
    if (Math.abs(ally.x - x) >= spacing * window) continue;
    if (Math.abs(ally.y - approachY) < spacing * 2) crowd += 1;
  }
  return crowd;
}

/** Same count as `wallSpotCrowd`, read from the sorted scan. */
function scanSpotCrowd(
  crowd: WallSpotCrowd,
  x: number,
  approachY: number,
  spacing: number,
  window: number,
): number {
  const reach = spacing * window;
  const yReach = spacing * 2;
  const rows = crowd.scan;
  const right = x + reach;
  // First body at or right of the left edge of the spot window.
  const left = x - reach;
  let lo = 0;
  let hi = rows.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (rows[mid]!.x < left) lo = mid + 1;
    else hi = mid;
  }
  let count = 0;
  for (let i = lo; i < rows.length; i++) {
    const body = rows[i]!;
    if (body.x >= right) break;
    if (!body.wallBound || body.id === crowd.selfId) continue;
    if (Math.abs(body.y - approachY) < yReach) count += 1;
  }
  return count;
}

/** Spot crowd from the frame scan, or from a scan of `allies` without one. */
function spotCrowdAt(
  crowd: WallSpotCrowd | undefined,
  allies: readonly WallSpotBody[] | undefined,
  x: number,
  approachY: number,
  spacing: number,
  window: number,
): number {
  return crowd
    ? scanSpotCrowd(crowd, x, approachY, spacing, window)
    : wallSpotCrowd(x, approachY, spacing, allies, window);
}

/**
 * The lightest standing spot near `ex`, or null when none is lighter than the
 * own column. Only a strictly lighter column pulls a body off its own line;
 * among equal light columns it takes the nearest one.
 */
function lightestSpotX(
  ideal: { x: number; y: number },
  ex: number,
  spacing: number,
  registry?: Phaser.Data.DataManager,
  allies?: readonly WallSpotBody[],
  crowd?: WallSpotCrowd,
): number | null {
  let lightestX = ideal.x;
  let lightest = spotCrowdAt(
    crowd,
    allies,
    ideal.x,
    ideal.y,
    spacing,
    SPOT_WINDOW,
  );
  for (const x of wallSpotXs(ex, spacing, registry)) {
    const spotCrowd = spotCrowdAt(
      crowd,
      allies,
      x,
      ideal.y,
      spacing,
      SPOT_WINDOW,
    );
    if (spotCrowd > lightest) continue;
    if (spotCrowd < lightest || Math.abs(x - ex) < Math.abs(lightestX - ex)) {
      lightest = spotCrowd;
      lightestX = x;
    }
  }
  return lightestX === ideal.x ? null : lightestX;
}

/**
 * Wall goal that slips past a crowd: the enemy's own column while it is clear,
 * otherwise the nearest free standing spot. A shared wall keeps the spot it
 * picked while the spot stays free, so the body does not zigzag. When every
 * spot is taken, the enemy queues on its own column; a column that is already
 * crowded sends it to the lightest spot instead. `crowd` (the frame's sorted
 * scan) replaces the linear scan of `allies` when the caller has one.
 */
export function wallStandGoal(
  nav: EnemyNavState,
  ex: number,
  ey: number,
  registry?: Phaser.Data.DataManager,
  allies?: readonly WallSpotBody[],
  crowd?: WallSpotCrowd,
): { x: number; y: number } {
  const ideal = wallTargetPoint(ex, ey, registry);
  const spacing = wallSpotSpacingPx(registry);
  const ownY = ideal.y;

  if (
    nav.wallSlotX !== undefined &&
    spotCrowdAt(crowd, allies, nav.wallSlotX, ownY, spacing, SPOT_WINDOW) === 0
  ) {
    return { x: nav.wallSlotX, y: ownY };
  }

  if (spotCrowdAt(crowd, allies, ideal.x, ownY, spacing, SPOT_WINDOW) === 0) {
    nav.wallSlotX = undefined;
    return ideal;
  }

  let bestX: number | null = null;
  let bestCost = Infinity;
  for (const x of wallSpotXs(ex, spacing, registry)) {
    if (spotCrowdAt(crowd, allies, x, ownY, spacing, SPOT_WINDOW) > 0) continue;
    const cost = Math.abs(x - ex);
    if (cost < bestCost) {
      bestCost = cost;
      bestX = x;
    }
  }
  if (bestX === null) {
    // Every spot has a body. An empty own column still queues as before; a
    // crowded one sends the newcomer to the lightest nearby spot, so more
    // bodies than spots still spread along the wall.
    const crowdedOwnColumn =
      spotCrowdAt(crowd, allies, ex, ownY, spacing, COLUMN_WINDOW) > 0;
    const spreadX = crowdedOwnColumn
      ? lightestSpotX(ideal, ex, spacing, registry, allies, crowd)
      : null;
    if (spreadX !== null) {
      nav.wallSlotX = spreadX;
      return { x: spreadX, y: ideal.y };
    }
    nav.wallSlotX = undefined;
    return ideal;
  }
  nav.wallSlotX = bestX;
  return { x: bestX, y: ideal.y };
}

/** Combat targeting plane on the wall (projectiles, swing arcs, range checks). */
export function wallCombatPoint(
  ex: number,
  registry?: Phaser.Data.DataManager,
): { x: number; y: number } {
  return defenseWallHitPoint(ex, registry);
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

function pathFindCost(result: PathFindResult): number {
  return result.reachedGoal && result.pathCost !== undefined
    ? result.pathCost
    : Number.POSITIVE_INFINITY;
}

/** Whether a turret path cost displaces the current best (wall or rival turret). */
export function sapperTurretPathBeatsBest(
  turretPathCost: number,
  bestCost: number,
  marginCells: number,
): boolean {
  return turretPathCost + marginCells < bestCost;
}

/** Clamped start + breach-aware A* to a world goal (same rules as `replanEnemyPath`). */
export function enemyGoalPathFind(
  nav: EnemyNavState,
  grid: NavGrid,
  enemy: Pick<EnemyInstance, "defId" | "behavior" | "sprite"> &
    Partial<Pick<EnemyInstance, "combat">>,
  ex: number,
  ey: number,
  goalX: number,
  goalY: number,
  peerAgents?: readonly NavPeerAgent[],
): PathFindResult {
  const reg = enemy.sprite.scene.registry;
  const agentClearancePx = worldUnit(enemyPathClearancePx(enemy.defId), reg);
  const breach = breachOptionsFor(nav, grid, enemy);
  const halfW = defenseHalfWidth(reg);
  const halfH = defenseHalfHeight(reg);
  const fromX = Math.min(halfW - 1, Math.max(-halfW + 1, ex));
  const fromY = Math.min(halfH - 1, Math.max(-halfH + 1, ey));
  return findPath(
    grid,
    fromX,
    fromY,
    goalX,
    goalY,
    peerAgents,
    agentClearancePx,
    breach,
  );
}

/**
 * Fast sappers: pick a living turret only when breach-aware path cost to its
 * approach point beats the path to the wall standing goal.
 */
export function sapperTurretGoalIfShorterPath(
  nav: EnemyNavState,
  grid: NavGrid,
  enemy: Pick<EnemyInstance, "defId" | "behavior" | "sprite"> &
    Partial<Pick<EnemyInstance, "combat">>,
  ex: number,
  ey: number,
  wallGoalX: number,
  wallGoalY: number,
  turrets: readonly SapperTurretTarget[],
  peerAgents?: readonly NavPeerAgent[],
): SapperTurretPick | null {
  const margin =
    grid.breach?.cfg?.sapperTurretPathMarginCells ??
    getStructuresConfig().breach.sapperTurretPathMarginCells;
  const committedUid = nav.breach?.uid;
  const committedTurret = committedUid
    ? turrets.some((t) => t.uid === committedUid)
    : false;
  const wallCost = pathFindCost(
    enemyGoalPathFind(
      nav,
      grid,
      enemy,
      ex,
      ey,
      wallGoalX,
      wallGoalY,
      peerAgents,
    ),
  );
  let bestCost = committedTurret ? wallCost + margin : wallCost;
  let pick: SapperTurretPick | null = null;
  let considered = 0;
  for (const t of turrets) {
    considered += 1;
    const near = nearestPointOnRect(t.rect, ex, ey);
    const cost = pathFindCost(
      enemyGoalPathFind(nav, grid, enemy, ex, ey, near.x, near.y, peerAgents),
    );
    const challengerMargin = t.uid === committedUid ? 0 : margin;
    if (!sapperTurretPathBeatsBest(cost, bestCost, challengerMargin)) continue;
    pick = { ...t, goalX: near.x, goalY: near.y };
    bestCost = cost;
  }
  recordSapperPathPick(considered, pick !== null);
  return pick;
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
  const found =
    enemy && allowBreach
      ? enemyGoalPathFind(nav, grid, enemy, ex, ey, goalX, goalY, peerAgents)
      : (() => {
          const halfW = defenseHalfWidth(reg);
          const halfH = defenseHalfHeight(reg);
          const fromX = Math.min(halfW - 1, Math.max(-halfW + 1, ex));
          const fromY = Math.min(halfH - 1, Math.max(-halfH + 1, ey));
          return findPath(
            grid,
            fromX,
            fromY,
            goalX,
            goalY,
            peerAgents,
            agentClearancePx,
            breach,
          );
        })();
  const { path, reachedGoal, firstBreakId } = found;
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
