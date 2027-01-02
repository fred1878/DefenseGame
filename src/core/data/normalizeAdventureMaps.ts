import {
  ConfigLoadError,
  requireArray,
  requireFiniteNumber,
  requireRecord,
  requireString,
} from "./configValidation";
import {
  normalizeRows,
  normalizeStringList,
  optionalString,
} from "./normalizeDaytimeRows";

export const ADVENTURE_MAPS_FILE_BOOT_KEYS = ["maps"] as const;
export const ADVENTURE_MAP_ROW_BOOT_KEYS = [
  "id",
  "locationLabel",
  "spawnZones",
  "zonePositions",
  "playerStart",
  "props",
  "ground",
  "accent",
  "artImage",
  "tileset",
  "propSprites",
  "size",
  "trails",
  "landmarks",
  "entries",
  "exits",
  "actorScale",
  "trailWidth",
  "buildingBlocks",
] as const;

export type AdventurePointDef = { x: number; y: number };
export type AdventureBuildingBlockDef = {
  col: number;
  row: number;
  cols: number;
  rows: number;
};
export type AdventurePropDef = { x: number; y: number; w: number; h: number };
export type AdventureLandmarkDef = {
  sprite: string;
  x: number;
  y: number;
  w: number;
  h: number;
  solid?: boolean;
  poi?: boolean;
};
export type AdventureExitDef = {
  x: number;
  y: number;
  w: number;
  h: number;
  toMap: string;
  toEntry?: string;
  label?: string;
};

export type AdventureMapDef = {
  id: string;
  locationLabel: string;
  spawnZones: string[];
  /** Zone id → normalized stage point (0..1 of map width/height). */
  zonePositions?: Record<string, AdventurePointDef>;
  /** Hero start point, normalized to the stage. */
  playerStart?: AdventurePointDef;
  /** Solid stage props, normalized to the stage. */
  props?: AdventurePropDef[];
  /** Stage fill colour as `#rrggbb`. */
  ground?: string;
  /** Stage outline, trail and zone ring colour as `#rrggbb`. */
  accent?: string;
  /** Optional backdrop image path, relative to the site base. */
  artImage?: string;
  /** Optional 4x4 Wang tileset WebP (32x32 tiles) under `public/assets/adventure/tilesets/`. */
  tileset?: string;
  /** Optional list of map-object prop WebP paths under `public/assets/adventure/props/`. */
  propSprites?: string[];
  /** Optional world size in 32px tiles. Omitted maps use the on-screen stage. */
  size?: { cols: number; rows: number };
  /**
   * Optional trail polylines in normalised map coordinates. Each polyline is a
   * route the ground trail follows (branches and loops are extra polylines).
   */
  trails?: AdventurePointDef[][];
  /** Optional larger themed set-piece landmarks for visual identity. */
  landmarks?: AdventureLandmarkDef[];
  /** Named spawn entry points when arriving via a linked map transition. */
  entries?: Record<string, AdventurePointDef>;
  /** Walk-through exit zones that transition to another adventure map. */
  exits?: AdventureExitDef[];
  /**
   * Optional actor scale (0.25..1, default 1). Open maps use a smaller value
   * so the hero, enemies, allies, projectiles and combat FX, and every
   * gameplay distance and speed, shrink relative to the terrain.
   */
  actorScale?: number;
  /** Optional trail width multiplier (0.4..1.5, default 1) for narrower alleys or wider roads. */
  trailWidth?: number;
  /** Optional tile-aligned solid building blocks painted as upper Wang rooftop terrain with matching hitboxes. */
  buildingBlocks?: AdventureBuildingBlockDef[];
};

export type AdventureMapsConfig = {
  maps: AdventureMapDef[];
};

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

function fraction(value: unknown, path: string): number {
  const n = requireFiniteNumber(value, path);
  if (n < 0 || n > 1) {
    throw new ConfigLoadError(`Expected a 0..1 fraction at ${path}`);
  }
  return n;
}

function normalizePoint(raw: unknown, path: string): AdventurePointDef {
  const row = requireRecord(raw, path);
  return {
    x: fraction(row.x, `${path}.x`),
    y: fraction(row.y, `${path}.y`),
  };
}

function normalizeProp(raw: unknown, path: string): AdventurePropDef {
  const row = requireRecord(raw, path);
  const x = fraction(row.x, `${path}.x`);
  const y = fraction(row.y, `${path}.y`);
  const w = fraction(row.w, `${path}.w`);
  const h = fraction(row.h, `${path}.h`);
  if (w <= 0 || h <= 0) {
    throw new ConfigLoadError(`Expected positive prop size at ${path}`);
  }
  if (x - w / 2 < 0 || x + w / 2 > 1 || y - h / 2 < 0 || y + h / 2 > 1) {
    throw new ConfigLoadError(`Prop must stay inside the stage at ${path}`);
  }
  return { x, y, w, h };
}

function normalizeHexColor(value: unknown, path: string): string {
  const color = requireString(value, path);
  if (!HEX_COLOR.test(color)) {
    throw new ConfigLoadError(`Expected a #rrggbb colour at ${path}`);
  }
  return color;
}

function normalizeZonePositions(
  raw: unknown,
  spawnZones: readonly string[],
  path: string,
): Record<string, AdventurePointDef> {
  const row = requireRecord(raw, path);
  const out: Record<string, AdventurePointDef> = {};
  for (const [zone, value] of Object.entries(row)) {
    if (!spawnZones.includes(zone)) {
      throw new ConfigLoadError(
        `Unknown spawn zone "${zone}" in zonePositions at ${path}`,
      );
    }
    out[zone] = normalizePoint(value, `${path}.${zone}`);
  }
  return out;
}

function normalizeSize(
  raw: unknown,
  path: string,
): { cols: number; rows: number } {
  const row = requireRecord(raw, path);
  const cols = requireFiniteNumber(row.cols, `${path}.cols`);
  const rows = requireFiniteNumber(row.rows, `${path}.rows`);
  if (
    !Number.isInteger(cols) ||
    !Number.isInteger(rows) ||
    cols < 8 ||
    rows < 8 ||
    cols > 96 ||
    rows > 96
  ) {
    throw new ConfigLoadError(`Expected integer tile size 8..96 at ${path}`);
  }
  return { cols, rows };
}

function normalizeTrails(raw: unknown, path: string): AdventurePointDef[][] {
  return requireArray(raw, path).map((line, index) => {
    const points = requireArray(line, `${path}[${index}]`).map((pt, j) =>
      normalizePoint(pt, `${path}[${index}][${j}]`),
    );
    if (points.length < 2) {
      throw new ConfigLoadError(
        `Trail needs at least two points at ${path}[${index}]`,
      );
    }
    return points;
  });
}

function normalizeLandmark(raw: unknown, path: string): AdventureLandmarkDef {
  const row = requireRecord(raw, path);
  const sprite = requireString(row.sprite, `${path}.sprite`);
  const x = fraction(row.x, `${path}.x`);
  const y = fraction(row.y, `${path}.y`);
  const w = requireFiniteNumber(row.w, `${path}.w`);
  const h = requireFiniteNumber(row.h, `${path}.h`);
  if (w < 24 || h < 24 || w > 400 || h > 400) {
    throw new ConfigLoadError(
      `Expected landmark pixel size 24..400 at ${path}`,
    );
  }
  const solid = row.solid === undefined ? undefined : Boolean(row.solid);
  const poi = row.poi === undefined ? undefined : Boolean(row.poi);
  return {
    sprite,
    x,
    y,
    w,
    h,
    ...(solid !== undefined ? { solid } : {}),
    ...(poi !== undefined ? { poi } : {}),
  };
}

function normalizeEntries(
  raw: unknown,
  path: string,
): Record<string, AdventurePointDef> {
  const row = requireRecord(raw, path);
  const out: Record<string, AdventurePointDef> = {};
  for (const [key, value] of Object.entries(row)) {
    out[key] = normalizePoint(value, `${path}.${key}`);
  }
  return out;
}

function normalizeExit(raw: unknown, path: string): AdventureExitDef {
  const row = requireRecord(raw, path);
  const x = fraction(row.x, `${path}.x`);
  const y = fraction(row.y, `${path}.y`);
  const w = fraction(row.w, `${path}.w`);
  const h = fraction(row.h, `${path}.h`);
  if (w <= 0 || h <= 0) {
    throw new ConfigLoadError(`Expected positive exit size at ${path}`);
  }
  const toMap = requireString(row.toMap, `${path}.toMap`);
  const toEntry = optionalString(row.toEntry, `${path}.toEntry`);
  const label = optionalString(row.label, `${path}.label`);
  return {
    x,
    y,
    w,
    h,
    toMap,
    ...(toEntry !== undefined ? { toEntry } : {}),
    ...(label !== undefined ? { label } : {}),
  };
}

function normalizeMapVisuals(
  row: Record<string, unknown>,
  path: string,
): Partial<AdventureMapDef> {
  const out: Partial<AdventureMapDef> = {};
  if (row.ground !== undefined) {
    out.ground = normalizeHexColor(row.ground, `${path}.ground`);
  }
  if (row.accent !== undefined) {
    out.accent = normalizeHexColor(row.accent, `${path}.accent`);
  }
  const artImage = optionalString(row.artImage, `${path}.artImage`);
  if (artImage !== undefined) out.artImage = artImage;
  const tileset = optionalString(row.tileset, `${path}.tileset`);
  if (tileset !== undefined) out.tileset = tileset;
  if (row.propSprites !== undefined) {
    out.propSprites = normalizeStringList(
      row.propSprites,
      `${path}.propSprites`,
    );
  }
  if (row.size !== undefined) {
    out.size = normalizeSize(row.size, `${path}.size`);
  }
  if (row.trails !== undefined) {
    out.trails = normalizeTrails(row.trails, `${path}.trails`);
  }
  if (row.landmarks !== undefined) {
    out.landmarks = requireArray(row.landmarks, `${path}.landmarks`).map(
      (entry, index) => normalizeLandmark(entry, `${path}.landmarks[${index}]`),
    );
  }
  if (row.entries !== undefined) {
    out.entries = normalizeEntries(row.entries, `${path}.entries`);
  }
  if (row.exits !== undefined) {
    out.exits = requireArray(row.exits, `${path}.exits`).map((entry, index) =>
      normalizeExit(entry, `${path}.exits[${index}]`),
    );
  }
  if (row.actorScale !== undefined) {
    const scale = requireFiniteNumber(row.actorScale, `${path}.actorScale`);
    if (scale < 0.25 || scale > 1) {
      throw new ConfigLoadError(
        `Expected actorScale 0.25..1 at ${path}.actorScale`,
      );
    }
    out.actorScale = scale;
  }
  if (row.trailWidth !== undefined) {
    const width = requireFiniteNumber(row.trailWidth, `${path}.trailWidth`);
    if (width < 0.4 || width > 1.5) {
      throw new ConfigLoadError(
        `Expected trailWidth 0.4..1.5 at ${path}.trailWidth`,
      );
    }
    out.trailWidth = width;
  }
  if (row.buildingBlocks !== undefined) {
    out.buildingBlocks = requireArray(
      row.buildingBlocks,
      `${path}.buildingBlocks`,
    ).map((entry, index) => {
      const bPath = `${path}.buildingBlocks[${index}]`;
      const b = requireRecord(entry, bPath);
      const col = requireFiniteNumber(b.col, `${bPath}.col`);
      const r = requireFiniteNumber(b.row, `${bPath}.row`);
      const cols = requireFiniteNumber(b.cols, `${bPath}.cols`);
      const rows = requireFiniteNumber(b.rows, `${bPath}.rows`);
      if (
        !Number.isInteger(col) ||
        !Number.isInteger(r) ||
        !Number.isInteger(cols) ||
        !Number.isInteger(rows) ||
        col < 0 ||
        r < 0 ||
        cols < 1 ||
        rows < 1
      ) {
        throw new ConfigLoadError(
          `Expected non-negative integer col/row and positive cols/rows at ${bPath}`,
        );
      }
      return { col, row: r, cols, rows };
    });
  }
  return out;
}

function normalizeMap(
  row: Record<string, unknown>,
  path: string,
): AdventureMapDef {
  const spawnZones = normalizeStringList(row.spawnZones, `${path}.spawnZones`);
  const out: AdventureMapDef = {
    id: requireString(row.id, `${path}.id`),
    locationLabel: requireString(row.locationLabel, `${path}.locationLabel`),
    spawnZones,
    ...normalizeMapVisuals(row, path),
  };
  if (row.zonePositions !== undefined) {
    out.zonePositions = normalizeZonePositions(
      row.zonePositions,
      spawnZones,
      `${path}.zonePositions`,
    );
  }
  if (row.playerStart !== undefined) {
    out.playerStart = normalizePoint(row.playerStart, `${path}.playerStart`);
  }
  if (row.props !== undefined) {
    out.props = requireArray(row.props, `${path}.props`).map((entry, index) =>
      normalizeProp(entry, `${path}.props[${index}]`),
    );
  }
  return out;
}

/** Validate `public/data/adventure-maps.json`. */
export function normalizeAdventureMaps(raw: unknown): AdventureMapsConfig {
  const root = requireRecord(raw, "adventure_maps");
  return {
    maps: normalizeRows(root.maps, "adventure_maps.maps", normalizeMap),
  };
}
