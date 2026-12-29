import type Phaser from "phaser";
import {
  DEFENSE_MAP,
  defenseHalfHeight,
  defenseHalfWidth,
  defenseMapGameplay,
  defenseSideSpawnBand,
  defenseTopSpawnBand,
  defenseWallHitPoint,
} from "../../config/defense";
import { worldUnit } from "../../config/worldScale";
import { maxNavObstacleClearancePx } from "../../entities/entityPhysics";
import { findPath, type PathPoint } from "../../pathfinding/astar";
import {
  buildNavGrid,
  type NavGrid,
  type NavStructureRect,
  pointRectDistance,
} from "../../pathfinding/grid";
import {
  buildBreachExtraCost,
  type BreachStructureState,
  resolveEnemyBreachInfo,
} from "../../structures/breach";
import { structureWorldRect } from "../../structures/structureRuntime";
import {
  levelStats,
  type PlacedStructure,
  type StructureTypeId,
  type StructuresConfig,
} from "../../structures/structureTypes";
import { tuning } from "../../tuning/gameTuning";
import { defenseObstacleBlockerRects } from "../../world/defenseObstacleBlocker";

/** Synthetic uid used when the hovered/dragged ghost is the structure being breached. */
export const GHOST_BREACH_UID = "__ghost__";

/** Hypothetical placement previewed while hovering or dragging a solid structure. */
export type RoutePreviewGhost = {
  typeId: StructureTypeId;
  level: number;
  tileX: number;
  tileY: number;
};

export type RoutePreviewInput = {
  cfg: StructuresConfig;
  registry?: Phaser.Data.DataManager;
  structures: readonly PlacedStructure[];
  /** Exclude a structure currently being dragged so its old spot doesn't block the preview. */
  movingUid?: string | null;
  /** Valid hypothetical placement to include in the preview (ignored for non-solid types). */
  ghost?: RoutePreviewGhost | null;
  /** Representative enemy detour threshold in nav cells (defaults to cfg.breach.defaultDetourCells). */
  detourCells?: number;
};

export type PreviewBreachTarget = {
  uid: string;
  tileX: number;
  tileY: number;
  worldX: number;
  worldY: number;
};

export type PreviewLane = {
  spawn: PathPoint;
  goal: PathPoint;
  path: PathPoint[];
  /** World-px length of this lane's path. */
  lengthPx: number;
  /** World-px length on an empty (rocks-only) field. */
  baselinePx: number;
  /** Non-null when A* chooses to breach a solid structure instead of detouring. */
  breach: PreviewBreachTarget | null;
};

export type FortifyRoutePreview = {
  lanes: PreviewLane[];
  /** Average detour percentage across non-breaching lanes (rounded integer, >= 0). */
  detourPct: number;
  /** Number of representative lanes that breach a structure. */
  breachCount: number;
  /** True when this preview includes a hypothetical solid ghost. */
  isGhostPreview: boolean;
  /** Uids of placed walkable traps (`spike_trap`, `tar_pit`) crossed by at least one lane. */
  trapsOnRoute: ReadonlySet<string>;
};

/** Total Euclidean length of a polyline in world px. */
export function pathLengthPx(points: readonly PathPoint[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    total += Math.hypot(b.x - a.x, b.y - a.y);
  }
  return total;
}

/** Representative spawn points and wall goals matching the active defense map's spawn mode. */
export function previewSpawnGoals(
  registry?: Phaser.Data.DataManager,
): Array<{ spawn: PathPoint; goal: PathPoint }> {
  const mode = defenseMapGameplay().enemySpawn;
  const halfW = defenseHalfWidth(registry);
  const halfH = defenseHalfHeight(registry);
  const wu = (v: number) => (registry ? worldUnit(v, registry) : v);
  const spawns: PathPoint[] = [];

  if (mode === "sides" || mode === "roads") {
    const side = defenseSideSpawnBand(registry);
    const inset = wu(24);
    spawns.push(
      { x: -halfW + inset, y: side.centerY },
      { x: halfW - inset, y: side.centerY },
    );
    if (mode === "roads") {
      const top = defenseTopSpawnBand(registry);
      spawns.push({ x: top.centerX, y: -halfH + inset });
    }
  } else {
    const band = tuning("gameplay").spawn;
    const southY = halfH - wu(band.southInsetWu);
    const spreadX = Math.max(0, halfW - wu(band.marginXWu)) * 0.65;
    spawns.push(
      { x: -spreadX, y: southY },
      { x: 0, y: southY },
      { x: spreadX, y: southY },
    );
  }

  return spawns.map((spawn) => ({
    spawn,
    goal: defenseWallHitPoint(spawn.x, registry),
  }));
}

type SolidEntry = BreachStructureState & {
  uid: string;
  tileX: number;
  tileY: number;
  rect: NavStructureRect;
};

function buildSolidEntries(p: RoutePreviewInput): {
  entries: SolidEntry[];
  isGhostPreview: boolean;
} {
  const entries: SolidEntry[] = [];
  for (const s of p.structures) {
    if (s.uid === p.movingUid) continue;
    if (s.ruined === true) continue;
    const def = p.cfg.types[s.typeId];
    if (!def.solid || s.hp <= 0) continue;
    const stats = levelStats(def, s.level);
    entries.push({
      uid: s.uid,
      typeId: s.typeId,
      hp: Math.min(stats.hp, s.hp),
      alive: true,
      tileX: s.tileX,
      tileY: s.tileY,
      rect: structureWorldRect(p.cfg, s.typeId, s.tileX, s.tileY, p.registry),
    });
  }

  let isGhostPreview = false;
  if (p.ghost) {
    const def = p.cfg.types[p.ghost.typeId];
    if (def.solid) {
      const stats = levelStats(def, p.ghost.level);
      entries.push({
        uid: GHOST_BREACH_UID,
        typeId: p.ghost.typeId,
        hp: stats.hp,
        alive: true,
        tileX: p.ghost.tileX,
        tileY: p.ghost.tileY,
        rect: structureWorldRect(
          p.cfg,
          p.ghost.typeId,
          p.ghost.tileX,
          p.ghost.tileY,
          p.registry,
        ),
      });
      isGhostPreview = true;
    }
  }

  return { entries, isGhostPreview };
}

/** True when any point or segment midpoint of `path` crosses within `marginPx` of `rect`. */
function pathCrossesRect(
  path: readonly PathPoint[],
  rect: NavStructureRect,
  marginPx: number,
): boolean {
  for (let i = 0; i < path.length; i++) {
    const pt = path[i]!;
    if (pointRectDistance(pt.x, pt.y, rect) <= marginPx) return true;
    if (i > 0) {
      const prev = path[i - 1]!;
      const mx = (prev.x + pt.x) / 2;
      const my = (prev.y + pt.y) / 2;
      if (pointRectDistance(mx, my, rect) <= marginPx) return true;
    }
  }
  return false;
}

function buildPreviewGrid(
  registry: Phaser.Data.DataManager | undefined,
  solids?: readonly (NavStructureRect | null)[],
): NavGrid {
  const rocks = registry ? defenseObstacleBlockerRects(registry) : [];
  const cellPx = registry
    ? worldUnit(DEFENSE_MAP.cellSize, registry)
    : DEFENSE_MAP.cellSize;
  const clearancePx = registry
    ? worldUnit(maxNavObstacleClearancePx(), registry)
    : maxNavObstacleClearancePx();
  return buildNavGrid(rocks, cellPx, clearancePx, registry, solids);
}

function findTrapsOnRoute(
  p: RoutePreviewInput,
  lanes: readonly PreviewLane[],
): Set<string> {
  const trapsOnRoute = new Set<string>();
  const marginPx = p.registry ? worldUnit(8, p.registry) : 8;
  for (const s of p.structures) {
    if (s.uid === p.movingUid || s.ruined === true) continue;
    if (p.cfg.types[s.typeId].solid) continue;
    const rect = structureWorldRect(
      p.cfg,
      s.typeId,
      s.tileX,
      s.tileY,
      p.registry,
    );
    if (lanes.some((lane) => pathCrossesRect(lane.path, rect, marginPx))) {
      trapsOnRoute.add(s.uid);
    }
  }
  return trapsOnRoute;
}

function solvePreviewLane(
  endpoint: { spawn: PathPoint; goal: PathPoint },
  baseGrid: NavGrid,
  navGrid: NavGrid,
  entries: readonly SolidEntry[],
  breachProfile: { extraCost: Float32Array } | undefined,
): PreviewLane {
  const { spawn, goal } = endpoint;
  const baseRes = findPath(baseGrid, spawn.x, spawn.y, goal.x, goal.y);
  const basePath =
    baseRes.path.length > 0 ? [spawn, ...baseRes.path] : [spawn, goal];
  const baselinePx = Math.max(1, pathLengthPx(basePath));

  const res =
    entries.length > 0
      ? findPath(
          navGrid,
          spawn.x,
          spawn.y,
          goal.x,
          goal.y,
          undefined,
          undefined,
          breachProfile,
        )
      : baseRes;
  const path = res.path.length > 0 ? [spawn, ...res.path] : [spawn, goal];
  const lengthPx = pathLengthPx(path);

  const breakTarget =
    res.firstBreakId !== undefined && res.firstBreakId > 0
      ? entries[res.firstBreakId - 1]
      : undefined;
  const breach: PreviewBreachTarget | null = breakTarget
    ? {
        uid: breakTarget.uid,
        tileX: breakTarget.tileX,
        tileY: breakTarget.tileY,
        worldX: breakTarget.rect.x,
        worldY: breakTarget.rect.y,
      }
    : null;

  return { spawn, goal, path, lengthPx, baselinePx, breach };
}

/**
 * Compute the predicted enemy routes on the Fortify field using the exact same
 * A* + Breach AI cost model as `DefenseScene`.
 */
export function computeFortifyRoutePreview(
  p: RoutePreviewInput,
): FortifyRoutePreview {
  const endpoints = previewSpawnGoals(p.registry);
  const { entries, isGhostPreview } = buildSolidEntries(p);
  const baseGrid = buildPreviewGrid(p.registry);
  const navGrid =
    entries.length > 0
      ? buildPreviewGrid(
          p.registry,
          entries.map((e) => e.rect),
        )
      : baseGrid;

  const breachInfo = resolveEnemyBreachInfo(
    {
      detourCells: p.detourCells ?? p.cfg.breach.defaultDetourCells,
      wallDamage: 8,
      cycleMs: 1000,
    },
    p.cfg.breach,
  );
  const breachProfile =
    entries.length > 0
      ? {
          extraCost: buildBreachExtraCost(
            breachInfo,
            entries,
            new Array<number>(entries.length).fill(0),
            p.cfg.breach,
          ),
        }
      : undefined;

  const lanes = endpoints.map((ep) =>
    solvePreviewLane(ep, baseGrid, navGrid, entries, breachProfile),
  );
  let detourSum = 0;
  let detourSamples = 0;
  let breachCount = 0;
  for (const lane of lanes) {
    if (lane.breach) {
      breachCount++;
    } else {
      detourSum += Math.max(
        0,
        (lane.lengthPx - lane.baselinePx) / lane.baselinePx,
      );
      detourSamples++;
    }
  }
  const detourPct =
    detourSamples > 0 ? Math.round((detourSum / detourSamples) * 100) : 0;

  return {
    lanes,
    detourPct,
    breachCount,
    isGhostPreview,
    trapsOnRoute: findTrapsOnRoute(p, lanes),
  };
}

/** Concise HUD status line summarizing the route preview. */
export function formatRoutePreviewSummary(
  preview: FortifyRoutePreview,
  chokeTrapCount: number,
): string {
  const prefix = preview.isGhostPreview ? "Preview" : "Route";
  if (preview.breachCount > 0) {
    if (preview.breachCount === preview.lanes.length) {
      return `${prefix}: blocked — enemies will breach (leave a gap to funnel)`;
    }
    const plural = preview.breachCount > 1 ? "s" : "";
    return `${prefix}: ${preview.breachCount} lane${plural} will breach wall`;
  }
  const parts: string[] = [];
  if (preview.detourPct > 0) {
    parts.push(`+${preview.detourPct}% detour`);
  } else {
    parts.push("direct path");
  }
  if (preview.trapsOnRoute.size > 0) {
    const n = preview.trapsOnRoute.size;
    parts.push(`${n} trap${n > 1 ? "s" : ""} on path`);
  }
  if (chokeTrapCount > 0) {
    parts.push(`${chokeTrapCount} choke`);
  }
  return `${prefix}: ${parts.join(" · ")}`;
}
