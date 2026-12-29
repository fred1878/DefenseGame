import { tuning } from "../tuning/gameTuning";
import {
  GROUND_TILE_SIZE,
  OBSTACLE_BLOCKER_FOOTPRINT,
  OBSTACLE_SPRITE_CROP,
  type GroundTextureKey,
  type ObstacleTextureKey,
  type WallGateSetKey,
} from "../content/assets";
import { worldDisplayPx, worldScaleFactor, worldUnit } from "./worldScale";
import type Phaser from "phaser";

let fieldTiles: { cols: number; rows: number } = { cols: 0, rows: 0 };
let obstaclePlacements: DefenseObstaclePlacement[] = [];
let obstacleRects: DefenseObstacleRect[] = [];
let activeMapArt: DefenseMapArt | null = null;
let activeMapGameplay: DefenseMapGameplay = {};

/** A rectangle in field tiles: `x`/`y` are the top-left tile. */
export type DefenseArtArea = {
  x: number;
  y: number;
  w: number;
  h: number;
};

/** A floor rectangle: texture variants scatter deterministically across it. */
export type DefenseScatterLayer = {
  kind: "scatter";
  area: DefenseArtArea;
  textureKeys: readonly GroundTextureKey[];
};

/**
 * A straight, axis-aligned band of tiles with optional mirrored side tiles and
 * one stretched overlay. Bends and forks are several strips; a plaza is a wide,
 * short strip or a scatter layer.
 */
export type DefenseStripLayer = {
  kind: "strip";
  axis: "v" | "h";
  /** Top-left of the band in field tiles (may be fractional to centre a lane). */
  x: number;
  y: number;
  /** Length along the axis, in whole tiles. */
  lengthTiles: number;
  /** Width across the axis, in whole tiles. */
  widthTiles: number;
  textureKeys: readonly GroundTextureKey[];
  /**
   * Shoulder tiles for both long sides. Each has the grass fringe cut into it,
   * and the per-row variant is hashed, so a lane's edge wanders within the
   * tile instead of stepping out in whole tiles.
   */
  edgeTextureKeys?: readonly GroundTextureKey[];
  tracksTextureKey?: GroundTextureKey;
  /** Length of one wheel-rut segment; without it the tracks span the strip. */
  tracksSpanTiles?: number;
  /** Gap between rut segments (default 0). */
  tracksGapTiles?: number;
};

export type DefensePlaceTile = {
  x: number;
  y: number;
  textureKey: GroundTextureKey;
  angle?: 0 | 90 | 180 | 270;
  flipX?: boolean;
  flipY?: boolean;
};

/** Explicit tiles for one-off art (decals, junctions, a hand-painted plaza). */
export type DefensePlaceLayer = {
  kind: "place";
  tiles: readonly DefensePlaceTile[];
};

/** Ordered ground-art layers; scatter draws under decor, strip/place above it. */
export type DefenseMapArtLayer =
  | DefenseScatterLayer
  | DefenseStripLayer
  | DefensePlaceLayer;

/**
 * A transparent decal drawn over the planned tiles: a stretched texture with a
 * centre in field tiles, so gutters, corner spill and rut arcs can be authored
 * without cutting them into 64 px tiles.
 */
export type DefenseArtOverlay = {
  textureKey: GroundTextureKey;
  /** Centre in field tiles. */
  cx: number;
  cy: number;
  widthTiles: number;
  heightTiles: number;
  angle?: 0 | 90 | 180 | 270;
  flipX?: boolean;
  flipY?: boolean;
};

/** Optional ground layers and north-wall gate art authored per map. */
export type DefenseMapArt = {
  layers: readonly DefenseMapArtLayer[];
  /** Decals over the layer plan, in authoring order. */
  overlays?: readonly DefenseArtOverlay[];
  gate?: {
    textureKey: WallGateSetKey;
    tilesWide: number;
  };
};

/** Art of the map Boot applied, or null for the original shared night field. */
export function defenseMapArt(): Readonly<DefenseMapArt> | null {
  return activeMapArt;
}

/**
 * Per-map gameplay switches. Every field is optional: an omitted map block keeps
 * the shared night rules (waves walk in from the south, the hero starts at the
 * field centre, enemies go for the wall at their own column, the wall is at the
 * north edge).
 */
export type DefenseMapGameplay = {
  /**
   * Where night waves enter: the south band (`"south"`), off the left and right
   * field edges on the road band (`"sides"`), or off every open road the map
   * draws — both side edges and the top edge (`"roads"`). A road spawn is out
   * of camera, so the body walks in instead of appearing.
   */
  enemySpawn?: "south" | "sides" | "roads";
  /** Hero start: the field centre, or just inside the gate. */
  playerStart?: "center" | "gate";
  /**
   * Where an enemy goes when it heads for the wall: the wall at its own column
   * (`"own-column"`), or the gate (`"gate"`). The hero and the risen dead are
   * still attacked exactly as on any other map.
   */
  wallTarget?: "own-column" | "gate";
  /** Only hits that land inside the gate span take wall HP. */
  gateOnlyWallDamage?: boolean;
  /**
   * Field edge the wall band stands on: the north edge (`"north"`), or the
   * south edge, so the crowd walks down the field to reach it (`"south"`).
   */
  wallSide?: "north" | "south";
  /** Open town defense: no masonry band and wall HP cannot end the run. */
  noWall?: boolean;
};

/**
 * `+1` when open ground lies south of the wall face, `-1` when it lies north (a
 * `"south"` wall). Every wall stop line is measured into the field by this sign.
 */
export function defenseWallFieldSign(): 1 | -1 {
  return activeMapGameplay.wallSide === "south" ? -1 : 1;
}

/** Gameplay switches of the map Boot applied (empty for the shared rules). */
export function defenseMapGameplay(): Readonly<DefenseMapGameplay> {
  return activeMapGameplay;
}

/** Whether the map's enemies walk to the gate when they go for the wall. */
export function defenseWallTargetsGate(): boolean {
  return activeMapGameplay.wallTarget === "gate";
}

/** Whether the active map omits the wall band and wall-loss objective. */
export function defenseMapNoWall(): boolean {
  return activeMapGameplay.noWall === true;
}

/** Playable defense footprint in 64px ground tiles (set from `defense-maps.json` at Boot). */
export function defenseFieldTiles(): Readonly<{ cols: number; rows: number }> {
  return fieldTiles;
}

export function assertDefenseFieldLoaded(): void {
  if (fieldTiles.cols < 1 || fieldTiles.rows < 1) {
    throw new Error(
      "Defense field not loaded — Boot must apply public/data/defense-maps.json",
    );
  }
}

/** Ground tile edge length in world px for the active debug world scale (64 at default 2×). */
export function defenseGroundTileStep(
  registry?: Phaser.Data.DataManager,
): number {
  return registry
    ? worldDisplayPx(GROUND_TILE_SIZE, registry)
    : GROUND_TILE_SIZE;
}

export function defenseFieldPx(registry?: Phaser.Data.DataManager): {
  width: number;
  height: number;
} {
  assertDefenseFieldLoaded();
  const step = defenseGroundTileStep(registry);
  return {
    width: fieldTiles.cols * step,
    height: fieldTiles.rows * step,
  };
}

export function defenseHalfWidth(registry?: Phaser.Data.DataManager): number {
  return defenseFieldPx(registry).width / 2;
}

export function defenseHalfHeight(registry?: Phaser.Data.DataManager): number {
  return defenseFieldPx(registry).height / 2;
}

/** Height of the north wall band in authored world units (see `createWallBand`). */
const DEFENSE_WALL_BAND_HEIGHT_WU = 60;

/** World px height of one wall segment. */
export function defenseWallBandPx(registry?: Phaser.Data.DataManager): number {
  return registry
    ? worldUnit(DEFENSE_WALL_BAND_HEIGHT_WU, registry)
    : DEFENSE_WALL_BAND_HEIGHT_WU;
}

/**
 * Ground tiles of grass the wall band and its damage plane sit below the field
 * edge. One row keeps the band off the top of the camera frame, so the enemy
 * nameplates at the wall clear the HUD.
 */
export const DEFENSE_WALL_INSET_TILES = 1;

/** World px between the field edge and the wall band's top. */
export function defenseWallInsetPx(registry?: Phaser.Data.DataManager): number {
  return DEFENSE_WALL_INSET_TILES * defenseGroundTileStep(registry);
}

export type DefenseGateSpan = {
  leftX: number;
  rightX: number;
  centerX: number;
  widthPx: number;
};

/** Whole wall segments a band `width` px wide covers at `tileSize` px each. */
export function wallBandSegmentCount(width: number, tileSize: number): number {
  return Math.max(1, Math.ceil(width / tileSize));
}

/**
 * Where a gate of `tilesWide` segments sits on a band of `segments`: whole
 * segments, never fewer than two, centred on the band. The band art and the gate
 * damage span both read this, so the two cannot drift apart.
 */
export function wallGatePlacement(
  segments: number,
  tilesWide = 4,
): { start: number; count: number } {
  const count = Math.min(
    Math.max(Math.floor(tilesWide), 2),
    Math.max(1, segments),
  );
  return { start: Math.floor((segments - count) / 2), count };
}

export type DefenseWallBandLayout = {
  leftX: number;
  topY: number;
  width: number;
  /** Segment size in world px, rounded the way the art draws it. */
  tileSize: number;
  segments: number;
  /** First gate segment and its width in segments; null without gate art. */
  gate: { start: number; count: number } | null;
};

/**
 * Geometry of the wall band: one source for drawing the band
 * (`createWallBand`) and for the gate span that takes wall damage. The band sits
 * inside the field, on the side the map names.
 */
export function defenseWallBandLayout(
  registry?: Phaser.Data.DataManager,
): DefenseWallBandLayout {
  const halfW = defenseHalfWidth(registry);
  const halfH = defenseHalfHeight(registry);
  const width = halfW * 2;
  const tileSize = Math.max(1, Math.round(defenseWallBandPx(registry)));
  const segments = wallBandSegmentCount(width, tileSize);
  const gateArt = activeMapArt?.gate;
  const inset = defenseWallInsetPx(registry);
  return {
    leftX: -halfW,
    topY:
      defenseWallFieldSign() > 0 ? -halfH + inset : halfH - inset - tileSize,
    width,
    tileSize,
    segments,
    gate: gateArt ? wallGatePlacement(segments, gateArt.tilesWide) : null,
  };
}

/**
 * Span of the gate along the north wall, read from the same layout the band is
 * drawn with: whole segments from the left field edge, the gate centred.
 */
export function defenseGateSpan(
  registry?: Phaser.Data.DataManager,
): DefenseGateSpan {
  const band = defenseWallBandLayout(registry);
  const gate = band.gate ?? wallGatePlacement(band.segments);
  const leftX = band.leftX + band.tileSize * gate.start;
  const widthPx = band.tileSize * gate.count;
  return {
    leftX,
    rightX: leftX + widthPx,
    centerX: leftX + widthPx / 2,
    widthPx,
  };
}

/**
 * Gap between the wall's foot and the hero start, in authored world units. It
 * clears the hero body radius (21 wu), so the start is on or past
 * `heroWallStopY` and the first frame does not snap the hero.
 */
const GATE_PLAYER_START_GAP_WU = 24;

/** Hero start just inside the gate: gate centre, one step into the field of the foot. */
export function defenseGatePlayerStart(registry?: Phaser.Data.DataManager): {
  x: number;
  y: number;
} {
  const gap = registry
    ? worldUnit(GATE_PLAYER_START_GAP_WU, registry)
    : GATE_PLAYER_START_GAP_WU;
  return {
    x: defenseGateSpan(registry).centerX,
    y: defenseWallFootY(registry) + defenseWallFieldSign() * gap,
  };
}

/**
 * Centre line and width (field tiles) of the widest strip the map draws on
 * `axis`, which is the road a wave walks in along. Null when the map draws no
 * strip on that axis.
 */
function widestStrip(axis: "v" | "h"): {
  centerTiles: number;
  widthTiles: number;
} | null {
  let best: DefenseStripLayer | null = null;
  for (const layer of activeMapArt?.layers ?? []) {
    if (layer.kind !== "strip" || layer.axis !== axis) continue;
    if (!best || layer.widthTiles > best.widthTiles) best = layer;
  }
  if (!best) return null;
  return {
    centerTiles: (axis === "h" ? best.y : best.x) + best.widthTiles / 2,
    widthTiles: best.widthTiles,
  };
}

/**
 * The road band side waves walk in along: the centre line and half-height (world
 * px) of the widest horizontal strip the map draws. Falls back to the field
 * centre row when the map has no horizontal road.
 */
export function defenseSideSpawnBand(registry?: Phaser.Data.DataManager): {
  centerY: number;
  halfHeightPx: number;
} {
  const road = widestStrip("h");
  if (!road) return { centerY: 0, halfHeightPx: 0 };
  const step = defenseGroundTileStep(registry);
  return {
    centerY: -defenseHalfHeight(registry) + road.centerTiles * step,
    halfHeightPx: (road.widthTiles * step) / 2,
  };
}

/**
 * The road band a top wave walks in along: the centre line and half-width (world
 * px) of the widest vertical strip the map draws. Falls back to the field centre
 * column when the map has no vertical road.
 */
export function defenseTopSpawnBand(registry?: Phaser.Data.DataManager): {
  centerX: number;
  halfWidthPx: number;
} {
  const road = widestStrip("v");
  if (!road) return { centerX: 0, halfWidthPx: 0 };
  const step = defenseGroundTileStep(registry);
  return {
    centerX: -defenseHalfWidth(registry) + road.centerTiles * step,
    halfWidthPx: (road.widthTiles * step) / 2,
  };
}

/** World px from the band's field edge to the face a body can reach (40 wu). */
const WALL_FACE_INSET_WU = 40;

/**
 * Settlement wall — attack target plane (world y). It lies on the band, 40 wu in
 * from the band's field edge, so it is the face a body can reach.
 */
export function northWallAttackY(registry?: Phaser.Data.DataManager): number {
  const band = defenseWallBandLayout(registry);
  const face = registry
    ? worldUnit(WALL_FACE_INSET_WU, registry)
    : WALL_FACE_INSET_WU;
  return defenseWallFieldSign() > 0
    ? band.topY + face
    : band.topY + band.tileSize - face;
}

/** World y of the wall band's foot: the ground line a body's feet stand on. */
export function defenseWallFootY(registry?: Phaser.Data.DataManager): number {
  const band = defenseWallBandLayout(registry);
  return defenseWallFieldSign() > 0 ? band.topY + band.tileSize : band.topY;
}

/** Registry key: whether this run draws the north wall band. */
export const REGISTRY_WALL_FACE_KEY = "defenseWallFace";

/**
 * Whether the run has a wall face to stop bodies at. Endless runs draw no band
 * (`bootstrapDefenseWorld` clears this), so their north strip stays open.
 */
export function defenseWallFaceActive(
  registry?: Phaser.Data.DataManager,
): boolean {
  return registry ? registry.get(REGISTRY_WALL_FACE_KEY) !== false : true;
}

/**
 * Pathing stop line in front of the wall so enemies hold attack range instead of walking into the barricade.
 */
export function northWallApproachY(
  registry?: Phaser.Data.DataManager,
  standoffWu = tuning("enemyAi").northWallMeleeStandoffWu,
): number {
  const standoffPx = registry ? worldUnit(standoffWu, registry) : standoffWu;
  return northWallAttackY(registry) + defenseWallFieldSign() * standoffPx;
}

/**
 * Where a body at `x` strikes the north wall. A gate map has one gate to hit:
 * the strike lands on the nearest point of the gate span, so a body still
 * walking in beside the wall does not swing at stone that never breaks.
 */
export function defenseWallHitPoint(
  x: number,
  registry?: Phaser.Data.DataManager,
): { x: number; y: number } {
  const y = northWallAttackY(registry);
  if (!defenseWallTargetsGate()) return { x, y };
  const gate = defenseGateSpan(registry);
  return { x: Math.min(Math.max(x, gate.leftX), gate.rightX), y };
}

/** Center of a ground tile in world space (same layout as `buildGroundLayer`). */
export function defenseTileCenter(
  tileX: number,
  tileY: number,
  registry?: Phaser.Data.DataManager,
): {
  x: number;
  y: number;
} {
  const step = defenseGroundTileStep(registry);
  const originX = -defenseHalfWidth(registry);
  const originY = -defenseHalfHeight(registry);
  return {
    x: originX + tileX * step + step / 2,
    y: originY + tileY * step + step / 2,
  };
}

/** On-field scale for defense obstacle sprites and matching nav/physics blockers. */
export const DEFENSE_OBSTACLE_WORLD_SCALE = 2;

/** Cosmetic-only shift for obstacle art (world px); blockers and nav use the anchor. */
export const DEFENSE_OBSTACLE_SPRITE_VISUAL_Y_OFFSET = 6;

/** Uniform shrink vs authored blocker footprints (tighter than transparent crop halo). */
export const OBSTACLE_COLLIDER_SIZE_SCALE = 0.8;

export type ObstaclePhysicsLayout = {
  bodyW: number;
  bodyH: number;
  displayW: number;
  displayH: number;
  /**
   * Collider center offset from the sprite anchor (origin 0.5 at crop center).
   * Positive Y moves the body south — feet align to the crop baseline.
   */
  bodyCenterOffsetX: number;
  bodyCenterOffsetY: number;
};

/** Gameplay blocker footprint (nav grid + Arcade body), tighter than sprite crop. */
export function obstaclePhysicsLayout(
  textureKey: ObstacleTextureKey,
  registry?: Phaser.Data.DataManager,
): ObstaclePhysicsLayout {
  const crop = OBSTACLE_SPRITE_CROP[textureKey];
  const block = OBSTACLE_BLOCKER_FOOTPRINT[textureKey];
  const s =
    DEFENSE_OBSTACLE_WORLD_SCALE * (registry ? worldScaleFactor(registry) : 1);
  const bodyW = Math.min(block.w, crop.w) * s * OBSTACLE_COLLIDER_SIZE_SCALE;
  const bodyH = Math.min(block.h, crop.h) * s * OBSTACLE_COLLIDER_SIZE_SCALE;
  const displayW = crop.w * s;
  const displayH = crop.h * s;
  return {
    bodyW,
    bodyH,
    displayW,
    displayH,
    bodyCenterOffsetX: 0,
    bodyCenterOffsetY: (displayH - bodyH) / 2,
  };
}

export function obstacleDisplaySize(
  textureKey: ObstacleTextureKey,
  registry?: Phaser.Data.DataManager,
): {
  w: number;
  h: number;
} {
  const layout = obstaclePhysicsLayout(textureKey, registry);
  return { w: layout.displayW, h: layout.displayH };
}

export const DEFENSE_MAP = {
  /** 16px nav cells — quarter ground tile — so blocked cells hug sprite mass. */
  cellSize: 16,
  /** How close an enemy must be to a path node before advancing (`enemy-ai.json` `pathing`). */
  get pathWaypointRadius(): number {
    return tuning("enemyAi").pathing.waypointRadiusWu;
  },
  /** Recompute A* at most this often per enemy (ms). */
  get pathReplanMs(): number {
    return tuning("enemyAi").pathing.replanMs;
  },
  /** No meaningful progress toward the current waypoint for this long → emergency replan. */
  get pathStallMs(): number {
    return tuning("enemyAi").pathing.stallMs;
  },
};

export type DefenseObstacleRect = {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Rock art key; absent on structure footprints (they have their own art). */
  textureKey?: ObstacleTextureKey | undefined;
};

export type DefenseObstaclePlacement = {
  tileX: number;
  tileY: number;
  textureKey: ObstacleTextureKey;
};

/** Tile placements from `defense-maps.json` (empty until Boot). */
export function defenseObstaclePlacements(): readonly DefenseObstaclePlacement[] {
  return obstaclePlacements;
}

export function defenseObstacleSpriteAnchor(
  placement: DefenseObstaclePlacement,
  registry?: Phaser.Data.DataManager,
): { x: number; y: number } {
  const tile = defenseTileCenter(placement.tileX, placement.tileY, registry);
  const { displayH } = obstaclePhysicsLayout(placement.textureKey, registry);
  return {
    x: tile.x,
    y: tile.y - displayH / 2,
  };
}

/** Screen position for obstacle `Image` sprites — anchor plus cosmetic Y only. */
export function defenseObstacleSpriteDisplayPosition(
  placement: DefenseObstaclePlacement,
  registry?: Phaser.Data.DataManager,
): { x: number; y: number } {
  const anchor = defenseObstacleSpriteAnchor(placement, registry);
  const yOff = registry
    ? worldUnit(DEFENSE_OBSTACLE_SPRITE_VISUAL_Y_OFFSET, registry)
    : DEFENSE_OBSTACLE_SPRITE_VISUAL_Y_OFFSET;
  return {
    x: anchor.x,
    y: anchor.y + yOff,
  };
}

export function defenseObstacleColliderFromPlacement(
  placement: DefenseObstaclePlacement,
  registry?: Phaser.Data.DataManager,
): DefenseObstacleRect {
  const anchor = defenseObstacleSpriteAnchor(placement, registry);
  const layout = obstaclePhysicsLayout(placement.textureKey, registry);
  return {
    x: anchor.x + layout.bodyCenterOffsetX,
    y: anchor.y + layout.bodyCenterOffsetY,
    w: layout.bodyW,
    h: layout.bodyH,
    textureKey: placement.textureKey,
  };
}

/** Static rock/wall blockers at default world scale (Arcade body AABB center + size). */
export function defenseObstacles(): readonly DefenseObstacleRect[] {
  return obstacleRects;
}

/** Apply field footprint + obstacles from `public/data/defense-maps.json`. */
export function applyDefenseMapLayout(
  field: { cols: number; rows: number },
  obstacles: DefenseObstaclePlacement[],
  art?: DefenseMapArt,
  gameplay?: DefenseMapGameplay,
): void {
  fieldTiles = { ...field };
  obstaclePlacements = obstacles.map((p) => ({ ...p }));
  obstacleRects = obstaclePlacements.map((p) =>
    defenseObstacleColliderFromPlacement(p),
  );
  activeMapArt = art ? { ...art } : null;
  activeMapGameplay = gameplay ? { ...gameplay } : {};
}
