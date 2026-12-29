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
] as const;

export type AdventurePointDef = { x: number; y: number };
export type AdventurePropDef = { x: number; y: number; w: number; h: number };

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
    cols > 64 ||
    rows > 64
  ) {
    throw new ConfigLoadError(`Expected integer tile size 8..64 at ${path}`);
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

function normalizeMap(
  row: Record<string, unknown>,
  path: string,
): AdventureMapDef {
  const spawnZones = normalizeStringList(row.spawnZones, `${path}.spawnZones`);
  const zonePositions =
    row.zonePositions === undefined
      ? undefined
      : normalizeZonePositions(
          row.zonePositions,
          spawnZones,
          `${path}.zonePositions`,
        );
  const playerStart =
    row.playerStart === undefined
      ? undefined
      : normalizePoint(row.playerStart, `${path}.playerStart`);
  const props =
    row.props === undefined
      ? undefined
      : requireArray(row.props, `${path}.props`).map((entry, index) =>
          normalizeProp(entry, `${path}.props[${index}]`),
        );
  const ground =
    row.ground === undefined
      ? undefined
      : normalizeHexColor(row.ground, `${path}.ground`);
  const accent =
    row.accent === undefined
      ? undefined
      : normalizeHexColor(row.accent, `${path}.accent`);
  const artImage = optionalString(row.artImage, `${path}.artImage`);
  const tileset = optionalString(row.tileset, `${path}.tileset`);
  const propSprites =
    row.propSprites === undefined
      ? undefined
      : normalizeStringList(row.propSprites, `${path}.propSprites`);
  const size =
    row.size === undefined
      ? undefined
      : normalizeSize(row.size, `${path}.size`);
  const trails =
    row.trails === undefined
      ? undefined
      : normalizeTrails(row.trails, `${path}.trails`);
  return {
    id: requireString(row.id, `${path}.id`),
    locationLabel: requireString(row.locationLabel, `${path}.locationLabel`),
    spawnZones,
    ...(zonePositions !== undefined ? { zonePositions } : {}),
    ...(playerStart !== undefined ? { playerStart } : {}),
    ...(props !== undefined ? { props } : {}),
    ...(ground !== undefined ? { ground } : {}),
    ...(accent !== undefined ? { accent } : {}),
    ...(artImage !== undefined ? { artImage } : {}),
    ...(tileset !== undefined ? { tileset } : {}),
    ...(propSprites !== undefined ? { propSprites } : {}),
    ...(size !== undefined ? { size } : {}),
    ...(trails !== undefined ? { trails } : {}),
  };
}

/** Validate `public/data/adventure-maps.json`. */
export function normalizeAdventureMaps(raw: unknown): AdventureMapsConfig {
  const root = requireRecord(raw, "adventure_maps");
  return {
    maps: normalizeRows(root.maps, "adventure_maps.maps", normalizeMap),
  };
}
