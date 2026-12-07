import {
  GROUND_TILE_ASSETS,
  OBSTACLE_TEXTURE,
  type GroundTextureKey,
  type ObstacleTextureKey,
  WALL_GATE_SETS,
  type WallGateSetKey,
} from "../../content/assets";
import type {
  DefenseMapArt,
  DefenseObstaclePlacement,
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
] as const;
export const DEFENSE_MAP_FIELD_BOOT_KEYS = ["cols", "rows"] as const;
export const DEFENSE_MAP_OBSTACLE_BOOT_KEYS = [
  "tileX",
  "tileY",
  "textureKey",
] as const;
export const DEFENSE_MAP_ART_BOOT_KEYS = [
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

export type DefenseMapArtInput = {
  floorTextureKeys?: string[];
  roadTextureKeys?: string[];
  roadEdgeTextureKeys?: string[];
  roadTracksTextureKey?: string;
  roadTilesWide?: number;
  gateTextureKey?: string;
  gateTilesWide?: number;
};

export type DefenseMapInput = {
  id?: string;
  field?: DefenseMapFieldInput;
  obstacles?: DefenseMapObstacleInput[];
  art?: DefenseMapArtInput;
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

function normalizeArt(raw: unknown, path: string): DefenseMapArt | undefined {
  if (raw === undefined) return undefined;
  const block = requireRecord(raw, path);
  const art: DefenseMapArt = {};
  if (block.floorTextureKeys !== undefined) {
    art.floorTextureKeys = requireFloorKeys(
      block.floorTextureKeys,
      `${path}.floorTextureKeys`,
    );
  }
  if (block.roadTextureKeys !== undefined) {
    art.roadTextureKeys = requireFloorKeys(
      block.roadTextureKeys,
      `${path}.roadTextureKeys`,
    );
    art.roadTilesWide = requireTileSpan(
      block.roadTilesWide,
      `${path}.roadTilesWide`,
    );
  }
  if (block.roadEdgeTextureKeys !== undefined) {
    if (art.roadTextureKeys === undefined) {
      throw new ConfigLoadError(
        `roadEdgeTextureKeys requires roadTextureKeys at ${path}`,
      );
    }
    art.roadEdgeTextureKeys = requireFloorKeys(
      block.roadEdgeTextureKeys,
      `${path}.roadEdgeTextureKeys`,
    );
  }
  if (block.roadTracksTextureKey !== undefined) {
    if (art.roadTextureKeys === undefined) {
      throw new ConfigLoadError(
        `roadTracksTextureKey requires roadTextureKeys at ${path}`,
      );
    }
    art.roadTracksTextureKey = requireFloorKey(
      block.roadTracksTextureKey,
      `${path}.roadTracksTextureKey`,
    );
  }
  if (block.gateTextureKey !== undefined) {
    art.gateTextureKey = requireGateKey(
      block.gateTextureKey,
      `${path}.gateTextureKey`,
    );
    art.gateTilesWide = requireTileSpan(
      block.gateTilesWide,
      `${path}.gateTilesWide`,
    );
  }
  return art;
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
  const map: DefenseMapDef = {
    id: idRaw.trim(),
    field: { cols, rows },
    obstacles,
  };
  if (art) map.art = art;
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
