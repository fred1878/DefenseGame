import {
  GROUND_TILE_ASSETS,
  OBSTACLE_TEXTURE,
  type GroundTextureKey,
  type ObstacleTextureKey,
  WALL_GATE_SETS,
  type WallGateSetKey,
} from "../../content/assets";
import type {
  DefenseArtOverlay,
  DefenseMapArt,
  DefenseMapArtLayer,
  DefenseMapGameplay,
  DefenseObstaclePlacement,
  DefensePlaceLayer,
  DefensePlaceTile,
  DefenseScatterLayer,
  DefenseStripLayer,
} from "../../config/defense";
import {
  ConfigLoadError,
  requireFiniteNumber,
  requireRecord,
} from "./configValidation";

/** Boot-validated keys for `public/data/defense-maps.json` (see `DATA_FIELDS.md`). */
export const DEFENSE_MAPS_FILE_BOOT_KEYS = ["defaultMapId", "maps"] as const;
export const DEFENSE_MAP_BOOT_KEYS = [
  "id",
  "field",
  "obstacles",
  "art",
  "gameplay",
] as const;
export const DEFENSE_MAP_GAMEPLAY_BOOT_KEYS = [
  "enemySpawn",
  "playerStart",
  "wallTarget",
  "gateOnlyWallDamage",
  "wallSide",
  "noWall",
] as const;
export const DEFENSE_MAP_FIELD_BOOT_KEYS = ["cols", "rows"] as const;
export const DEFENSE_MAP_OBSTACLE_BOOT_KEYS = [
  "tileX",
  "tileY",
  "textureKey",
] as const;
export const DEFENSE_MAP_ART_BOOT_KEYS = [
  "layers",
  "overlays",
  "gate",
] as const;
export const DEFENSE_MAP_ART_LAYER_BOOT_KEYS = [
  "kind",
  "area",
  "textureKeys",
  "axis",
  "x",
  "y",
  "lengthTiles",
  "widthTiles",
  "edgeTextureKeys",
  "tracksTextureKey",
  "tracksSpanTiles",
  "tracksGapTiles",
  "tiles",
] as const;
export const DEFENSE_MAP_ART_AREA_BOOT_KEYS = ["x", "y", "w", "h"] as const;
export const DEFENSE_MAP_PLACE_TILE_BOOT_KEYS = [
  "x",
  "y",
  "textureKey",
  "angle",
  "flipX",
  "flipY",
] as const;
export const DEFENSE_MAP_GATE_BOOT_KEYS = ["textureKey", "tilesWide"] as const;
export const DEFENSE_MAP_ART_OVERLAY_BOOT_KEYS = [
  "textureKey",
  "cx",
  "cy",
  "widthTiles",
  "heightTiles",
  "angle",
  "flipX",
  "flipY",
] as const;

/** Old flat road fields; rejected so a stale map cannot silently lose its art. */
const RETIRED_ART_KEYS = [
  "floorTextureKeys",
  "roadTextureKeys",
  "roadEdgeTextureKeys",
  "roadTracksTextureKey",
  "roadTilesWide",
  "gateTextureKey",
  "gateTilesWide",
] as const;

const VALID_TEXTURE_KEYS = new Set<string>(Object.values(OBSTACLE_TEXTURE));
const VALID_FLOOR_KEYS = new Set<string>(
  GROUND_TILE_ASSETS.map((asset) => asset.key),
);
const VALID_GATE_KEYS = new Set<string>(Object.keys(WALL_GATE_SETS));

export type DefenseMapFieldInput = { cols?: number; rows?: number };

export type DefenseMapObstacleInput = {
  tileX?: number;
  tileY?: number;
  textureKey?: string;
};

export type DefenseArtAreaInput = {
  x?: number;
  y?: number;
  w?: number;
  h?: number;
};

export type DefenseScatterLayerInput = {
  kind?: string;
  area?: DefenseArtAreaInput;
  textureKeys?: string[];
};

export type DefenseStripLayerInput = {
  kind?: string;
  axis?: string;
  x?: number;
  y?: number;
  lengthTiles?: number;
  widthTiles?: number;
  textureKeys?: string[];
  edgeTextureKeys?: string[];
  tracksTextureKey?: string;
  tracksSpanTiles?: number;
  tracksGapTiles?: number;
};

export type DefenseArtOverlayInput = {
  textureKey?: string;
  cx?: number;
  cy?: number;
  widthTiles?: number;
  heightTiles?: number;
  angle?: number;
  flipX?: boolean;
  flipY?: boolean;
};

export type DefensePlaceTileInput = {
  x?: number;
  y?: number;
  textureKey?: string;
  angle?: number;
  flipX?: boolean;
  flipY?: boolean;
};

export type DefensePlaceLayerInput = {
  kind?: string;
  tiles?: DefensePlaceTileInput[];
};

export type DefenseMapArtLayerInput =
  | DefenseScatterLayerInput
  | DefenseStripLayerInput
  | DefensePlaceLayerInput;

export type DefenseMapArtInput = {
  layers?: DefenseMapArtLayerInput[];
  overlays?: DefenseArtOverlayInput[];
  gate?: { textureKey?: string; tilesWide?: number };
};

export type DefenseMapGameplayInput = {
  enemySpawn?: string;
  playerStart?: string;
  wallTarget?: string;
  gateOnlyWallDamage?: boolean;
  wallSide?: string;
  noWall?: boolean;
};

export type DefenseMapInput = {
  id?: string;
  field?: DefenseMapFieldInput;
  obstacles?: DefenseMapObstacleInput[];
  art?: DefenseMapArtInput;
  gameplay?: DefenseMapGameplayInput;
};

export type DefenseMapsFileInput = {
  defaultMapId?: string;
  maps?: DefenseMapInput[];
};

export type DefenseFieldTiles = { cols: number; rows: number };

export type DefenseMapDef = {
  id: string;
  field: DefenseFieldTiles;
  obstacles: DefenseObstaclePlacement[];
  /** Optional night art; omitted maps keep the global ground and wall band. */
  art?: DefenseMapArt;
  /** Optional gameplay switches; omitted maps keep the shared night rules. */
  gameplay?: DefenseMapGameplay;
};

export type DefenseMapsRegistry = {
  defaultMapId: string;
  maps: DefenseMapDef[];
};

function requireTextureKey(raw: unknown, path: string): ObstacleTextureKey {
  if (typeof raw !== "string" || !VALID_TEXTURE_KEYS.has(raw)) {
    throw new ConfigLoadError(`Missing or invalid textureKey at ${path}`);
  }
  return raw as ObstacleTextureKey;
}

function requireFloorKey(raw: unknown, path: string): GroundTextureKey {
  if (typeof raw !== "string" || !VALID_FLOOR_KEYS.has(raw)) {
    throw new ConfigLoadError(`Missing or invalid texture key at ${path}`);
  }
  return raw as GroundTextureKey;
}

function requireFloorKeys(raw: unknown, path: string): GroundTextureKey[] {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 8) {
    throw new ConfigLoadError(`Expected 1-8 texture keys at ${path}`);
  }
  return raw.map((key, index) => requireFloorKey(key, `${path}[${index}]`));
}

function requireGateKey(raw: unknown, path: string): WallGateSetKey {
  if (typeof raw !== "string" || !VALID_GATE_KEYS.has(raw)) {
    throw new ConfigLoadError(`Missing or invalid gate key at ${path}`);
  }
  return raw as WallGateSetKey;
}

function requireTileSpan(raw: unknown, path: string): number {
  const value = requireFiniteNumber(raw, path);
  if (!Number.isInteger(value) || value < 1) {
    throw new ConfigLoadError(`Expected a positive tile count at ${path}`);
  }
  return value;
}

function requireTileInteger(raw: unknown, path: string): number {
  const value = requireFiniteNumber(raw, path);
  if (!Number.isInteger(value)) {
    throw new ConfigLoadError(`Expected an integer tile coordinate at ${path}`);
  }
  return value;
}

function requireBoolean(raw: unknown, path: string): boolean {
  if (typeof raw !== "boolean") {
    throw new ConfigLoadError(`Expected a boolean at ${path}`);
  }
  return raw;
}

function requireAngle(raw: unknown, path: string): 0 | 90 | 180 | 270 {
  if (raw !== 0 && raw !== 90 && raw !== 180 && raw !== 270) {
    throw new ConfigLoadError(`Expected 0, 90, 180 or 270 at ${path}`);
  }
  return raw;
}

function normalizeScatterLayer(
  block: Record<string, unknown>,
  path: string,
): DefenseScatterLayer {
  const areaRaw = requireRecord(block.area, `${path}.area`);
  return {
    kind: "scatter",
    area: {
      x: requireTileInteger(areaRaw.x, `${path}.area.x`),
      y: requireTileInteger(areaRaw.y, `${path}.area.y`),
      w: requireTileSpan(areaRaw.w, `${path}.area.w`),
      h: requireTileSpan(areaRaw.h, `${path}.area.h`),
    },
    textureKeys: requireFloorKeys(block.textureKeys, `${path}.textureKeys`),
  };
}

function normalizeStripLayer(
  block: Record<string, unknown>,
  path: string,
): DefenseStripLayer {
  const axis = block.axis;
  if (axis !== "v" && axis !== "h") {
    throw new ConfigLoadError(`Expected "v" or "h" at ${path}.axis`);
  }
  const widthTiles = requireTileSpan(block.widthTiles, `${path}.widthTiles`);
  const layer: DefenseStripLayer = {
    kind: "strip",
    axis,
    x: requireFiniteNumber(block.x, `${path}.x`),
    y: requireFiniteNumber(block.y, `${path}.y`),
    lengthTiles: requireTileSpan(block.lengthTiles, `${path}.lengthTiles`),
    widthTiles,
    textureKeys: requireFloorKeys(block.textureKeys, `${path}.textureKeys`),
  };
  if (block.edgeTextureKeys !== undefined) {
    if (widthTiles < 3) {
      throw new ConfigLoadError(
        `edgeTextureKeys needs a strip at least 3 tiles wide at ${path}`,
      );
    }
    layer.edgeTextureKeys = requireFloorKeys(
      block.edgeTextureKeys,
      `${path}.edgeTextureKeys`,
    );
  }
  if (block.tracksTextureKey !== undefined) {
    if (widthTiles < 3) {
      throw new ConfigLoadError(
        `tracksTextureKey needs a strip at least 3 tiles wide at ${path}`,
      );
    }
    layer.tracksTextureKey = requireFloorKey(
      block.tracksTextureKey,
      `${path}.tracksTextureKey`,
    );
  }
  if (block.tracksSpanTiles !== undefined) {
    layer.tracksSpanTiles = requireTileSpan(
      block.tracksSpanTiles,
      `${path}.tracksSpanTiles`,
    );
  }
  if (block.tracksGapTiles !== undefined) {
    if (layer.tracksSpanTiles === undefined) {
      throw new ConfigLoadError(
        `tracksGapTiles needs tracksSpanTiles at ${path}`,
      );
    }
    layer.tracksGapTiles = requireTileInteger(
      block.tracksGapTiles,
      `${path}.tracksGapTiles`,
    );
    if (layer.tracksGapTiles < 0) {
      throw new ConfigLoadError(
        `Expected 0 or more tiles at ${path}.tracksGapTiles`,
      );
    }
  }
  return layer;
}

function normalizePlaceTile(raw: unknown, path: string): DefensePlaceTile {
  const block = requireRecord(raw, path);
  const tile: DefensePlaceTile = {
    x: requireFiniteNumber(block.x, `${path}.x`),
    y: requireFiniteNumber(block.y, `${path}.y`),
    textureKey: requireFloorKey(block.textureKey, `${path}.textureKey`),
  };
  if (block.angle !== undefined) {
    tile.angle = requireAngle(block.angle, `${path}.angle`);
  }
  if (block.flipX !== undefined) {
    tile.flipX = requireBoolean(block.flipX, `${path}.flipX`);
  }
  if (block.flipY !== undefined) {
    tile.flipY = requireBoolean(block.flipY, `${path}.flipY`);
  }
  return tile;
}

function normalizePlaceLayer(
  block: Record<string, unknown>,
  path: string,
): DefensePlaceLayer {
  const tilesRaw = block.tiles;
  if (!Array.isArray(tilesRaw)) {
    throw new ConfigLoadError(`Expected a tiles array at ${path}.tiles`);
  }
  return {
    kind: "place",
    tiles: tilesRaw.map((tile, index) =>
      normalizePlaceTile(tile, `${path}.tiles[${index}]`),
    ),
  };
}

function normalizeArtLayer(raw: unknown, path: string): DefenseMapArtLayer {
  const block = requireRecord(raw, path);
  if (block.kind === "scatter") return normalizeScatterLayer(block, path);
  if (block.kind === "strip") return normalizeStripLayer(block, path);
  if (block.kind === "place") return normalizePlaceLayer(block, path);
  throw new ConfigLoadError(`Unknown art layer kind at ${path}.kind`);
}

function normalizeOverlay(raw: unknown, path: string): DefenseArtOverlay {
  const block = requireRecord(raw, path);
  const overlay: DefenseArtOverlay = {
    textureKey: requireFloorKey(block.textureKey, `${path}.textureKey`),
    cx: requireFiniteNumber(block.cx, `${path}.cx`),
    cy: requireFiniteNumber(block.cy, `${path}.cy`),
    widthTiles: requireFiniteNumber(block.widthTiles, `${path}.widthTiles`),
    heightTiles: requireFiniteNumber(block.heightTiles, `${path}.heightTiles`),
  };
  if (overlay.widthTiles <= 0 || overlay.heightTiles <= 0) {
    throw new ConfigLoadError(`Expected positive overlay size at ${path}`);
  }
  if (block.angle !== undefined) {
    overlay.angle = requireAngle(block.angle, `${path}.angle`);
  }
  if (block.flipX !== undefined) {
    overlay.flipX = requireBoolean(block.flipX, `${path}.flipX`);
  }
  if (block.flipY !== undefined) {
    overlay.flipY = requireBoolean(block.flipY, `${path}.flipY`);
  }
  return overlay;
}

function normalizeGate(
  raw: unknown,
  path: string,
): NonNullable<DefenseMapArt["gate"]> {
  const block = requireRecord(raw, path);
  return {
    textureKey: requireGateKey(block.textureKey, `${path}.textureKey`),
    tilesWide: requireTileSpan(block.tilesWide, `${path}.tilesWide`),
  };
}

function normalizeArt(raw: unknown, path: string): DefenseMapArt | undefined {
  if (raw === undefined) return undefined;
  const block = requireRecord(raw, path);
  for (const retired of RETIRED_ART_KEYS) {
    if (retired in block) {
      throw new ConfigLoadError(
        `Retired art.${retired}; author art.layers / art.gate at ${path}`,
      );
    }
  }
  const layersRaw = block.layers;
  if (!Array.isArray(layersRaw)) {
    throw new ConfigLoadError(`Expected a layers array at ${path}.layers`);
  }
  const art: DefenseMapArt = {
    layers: layersRaw.map((layer, index) =>
      normalizeArtLayer(layer, `${path}.layers[${index}]`),
    ),
  };
  if (block.overlays !== undefined) {
    if (!Array.isArray(block.overlays)) {
      throw new ConfigLoadError(
        `Expected an overlays array at ${path}.overlays`,
      );
    }
    art.overlays = block.overlays.map((overlay, index) =>
      normalizeOverlay(overlay, `${path}.overlays[${index}]`),
    );
  }
  if (block.gate !== undefined) {
    art.gate = normalizeGate(block.gate, `${path}.gate`);
  }
  return art;
}

function requireEnum<T extends string>(
  raw: unknown,
  allowed: readonly T[],
  path: string,
): T {
  if (
    typeof raw !== "string" ||
    !(allowed as readonly string[]).includes(raw)
  ) {
    throw new ConfigLoadError(
      `Expected one of ${allowed.join(", ")} at ${path}`,
    );
  }
  return raw as T;
}

function normalizeGameplay(
  raw: unknown,
  path: string,
): DefenseMapGameplay | undefined {
  if (raw === undefined) return undefined;
  const block = requireRecord(raw, path);
  const gameplay: DefenseMapGameplay = {};
  if (block.enemySpawn !== undefined) {
    gameplay.enemySpawn = requireEnum(
      block.enemySpawn,
      ["south", "sides", "roads"] as const,
      `${path}.enemySpawn`,
    );
  }
  if (block.playerStart !== undefined) {
    gameplay.playerStart = requireEnum(
      block.playerStart,
      ["center", "gate"] as const,
      `${path}.playerStart`,
    );
  }
  if (block.wallTarget !== undefined) {
    gameplay.wallTarget = requireEnum(
      block.wallTarget,
      ["own-column", "gate"] as const,
      `${path}.wallTarget`,
    );
  }
  if (block.gateOnlyWallDamage !== undefined) {
    gameplay.gateOnlyWallDamage = requireBoolean(
      block.gateOnlyWallDamage,
      `${path}.gateOnlyWallDamage`,
    );
  }
  if (block.wallSide !== undefined) {
    gameplay.wallSide = requireEnum(
      block.wallSide,
      ["north", "south"] as const,
      `${path}.wallSide`,
    );
  }
  if (block.noWall !== undefined) {
    gameplay.noWall = requireBoolean(block.noWall, `${path}.noWall`);
  }
  return gameplay;
}

function normalizePlacement(
  row: DefenseMapObstacleInput,
  path: string,
): DefenseObstaclePlacement {
  const block = requireRecord(row, path);
  return {
    tileX: requireFiniteNumber(block.tileX, `${path}.tileX`),
    tileY: requireFiniteNumber(block.tileY, `${path}.tileY`),
    textureKey: requireTextureKey(block.textureKey, `${path}.textureKey`),
  };
}

function normalizeMap(row: DefenseMapInput, index: number): DefenseMapDef {
  const path = `defense-maps.maps[${index}]`;
  const block = requireRecord(row, path);
  const idRaw = block.id;
  if (typeof idRaw !== "string" || !idRaw.trim()) {
    throw new ConfigLoadError(`Missing string at ${path}.id`);
  }
  const field = requireRecord(block.field, `${path}.field`);
  const cols = requireFiniteNumber(field.cols, `${path}.field.cols`);
  const rows = requireFiniteNumber(field.rows, `${path}.field.rows`);
  if (cols < 1 || rows < 1) {
    throw new ConfigLoadError(`Invalid field size at ${path}.field`);
  }
  const obstaclesRaw = block.obstacles;
  if (!Array.isArray(obstaclesRaw)) {
    throw new ConfigLoadError(`Expected obstacles array at ${path}.obstacles`);
  }
  const obstacles = obstaclesRaw.map((o, i) =>
    normalizePlacement(o as DefenseMapObstacleInput, `${path}.obstacles[${i}]`),
  );
  const art = normalizeArt(block.art, `${path}.art`);
  const gameplay = normalizeGameplay(block.gameplay, `${path}.gameplay`);
  const map: DefenseMapDef = {
    id: idRaw.trim(),
    field: { cols, rows },
    obstacles,
  };
  if (art) map.art = art;
  if (gameplay) map.gameplay = gameplay;
  return map;
}

export function normalizeDefenseMaps(
  raw: DefenseMapsFileInput | null | undefined,
): DefenseMapsRegistry {
  const root = requireRecord(raw, "defense-maps");
  const mapsRaw = root.maps;
  if (!Array.isArray(mapsRaw) || mapsRaw.length === 0) {
    throw new ConfigLoadError("defense-maps.maps must be a non-empty array");
  }
  const maps = mapsRaw.map((m, i) => normalizeMap(m as DefenseMapInput, i));
  const defaultMapIdRaw = root.defaultMapId;
  if (typeof defaultMapIdRaw !== "string" || !defaultMapIdRaw.trim()) {
    throw new ConfigLoadError("Missing string at defense-maps.defaultMapId");
  }
  const defaultMapId = defaultMapIdRaw.trim();
  if (!maps.some((m) => m.id === defaultMapId)) {
    throw new ConfigLoadError(
      `defense-maps.defaultMapId "${defaultMapId}" not found in maps`,
    );
  }
  return { defaultMapId, maps };
}

export function resolveDefenseMap(
  registry: DefenseMapsRegistry,
  mapId?: string,
): DefenseMapDef {
  const id = mapId ?? registry.defaultMapId;
  const found = registry.maps.find((m) => m.id === id);
  if (!found) {
    throw new ConfigLoadError(`Defense map id not found: ${id}`);
  }
  return found;
}
