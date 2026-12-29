import type { AdventureMapDef } from "../../core/data/normalizeAdventureMaps";

export type DecorPlacement = {
  x: number;
  y: number;
  key: string;
  scale: number;
};

const THEME_DECOR: Record<string, string[]> = {
  forest: ["grass_tuft", "fern", "mushroom", "leaves", "roots", "flowers"],
  churchyard: ["candle", "bones", "flowers", "leaves", "grass_tuft", "pebbles"],
  road: ["grass_tuft", "pebbles", "flowers", "debris", "leaves", "puddle"],
  stone_underground: [
    "bones",
    "candle",
    "rubble",
    "puddle",
    "roots",
    "pebbles",
  ],
  waterfront: ["reeds", "puddle", "pebbles", "debris", "grass_tuft", "roots"],
  quarry: ["rubble", "pebbles", "puddle", "grass_tuft", "debris", "roots"],
  hive: ["roots", "mushroom", "puddle", "debris", "rubble", "bones"],
  ruins: ["rubble", "debris", "grass_tuft", "flowers", "pebbles", "leaves"],
  heath: ["heather", "grass_tuft", "pebbles", "flowers", "roots", "puddle"],
};

export function adventureThemeName(tileset: string | undefined): string | null {
  if (!tileset) return null;
  const match = tileset.match(/tilesets\/([a-z_]+)\.webp$/);
  return match?.[1] ?? null;
}

export function adventurePatchTilesetPath(
  tileset: string | undefined,
): string | null {
  const theme = adventureThemeName(tileset);
  if (!theme) return null;
  return `assets/adventure/tilesets/${theme}_patch.webp`;
}

export function adventureDecorPath(name: string): string {
  return `assets/adventure/decor/${name}.webp`;
}

export function adventureDecorNames(tileset: string | undefined): string[] {
  const theme = adventureThemeName(tileset);
  if (!theme) return [];
  return THEME_DECOR[theme] ?? [];
}

function hashSeed(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function valueNoise(x: number, y: number, seed: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 0.0001) * 43758.5453;
  return n - Math.floor(n);
}

function smoothNoise(x: number, y: number, seed: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const n00 = valueNoise(x0, y0, seed);
  const n10 = valueNoise(x0 + 1, y0, seed);
  const n01 = valueNoise(x0, y0 + 1, seed);
  const n11 = valueNoise(x0 + 1, y0 + 1, seed);
  const ix0 = n00 + (n10 - n00) * sx;
  const ix1 = n01 + (n11 - n01) * sx;
  return ix0 + (ix1 - ix0) * sy;
}

function clearTrailFromPatches(
  verts: number[][],
  trail: readonly (readonly number[])[],
  cols: number,
  rows: number,
): void {
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (trail[r]![c]! === 0) continue;
      verts[r]![c] = 0;
      verts[r]![c + 1] = 0;
      verts[r + 1]![c] = 0;
      verts[r + 1]![c + 1] = 0;
    }
  }
}

/** Patch vertex mask: 1 where a second ground variation should show. */
export function buildPatchVertices(
  mapId: string,
  cols: number,
  rows: number,
  trail: readonly (readonly number[])[],
): number[][] {
  const seed = hashSeed(mapId);
  const verts = Array.from({ length: rows + 1 }, () =>
    Array<number>(cols + 1).fill(0),
  );
  for (let r = 0; r <= rows; r++) {
    for (let c = 0; c <= cols; c++) {
      const n = smoothNoise(c / 3.2, r / 3.2, seed);
      verts[r]![c] = n > 0.62 ? 1 : 0;
    }
  }
  clearTrailFromPatches(verts, trail, cols, rows);
  return verts;
}

export function wangIndexFromVertices(
  verts: readonly (readonly number[])[],
  col: number,
  row: number,
): number {
  const nw = verts[row]![col]!;
  const ne = verts[row]![col + 1]!;
  const sw = verts[row + 1]![col]!;
  const se = verts[row + 1]![col + 1]!;
  return (nw << 3) | (ne << 2) | (sw << 1) | se;
}

type Blocker = { x: number; y: number; w: number; h: number };

function nearProp(props: readonly Blocker[], x: number, y: number): boolean {
  return props.some(
    (p) => Math.abs(x - p.x) < p.w / 2 + 10 && Math.abs(y - p.y) < p.h / 2 + 10,
  );
}

export function scatterAdventureDecor(input: {
  map: AdventureMapDef;
  origin: { x: number; y: number };
  cols: number;
  rows: number;
  tile: number;
  trail: readonly (readonly number[])[];
  props: readonly Blocker[];
  anchors: readonly { x: number; y: number }[];
}): DecorPlacement[] {
  const names = adventureDecorNames(input.map.tileset);
  if (names.length === 0) return [];
  const rand = mulberry32(hashSeed(`${input.map.id}:decor`));
  const out: DecorPlacement[] = [];
  const area = input.cols * input.rows;
  const target = Math.max(10, Math.round(area * 0.08));
  let attempts = 0;
  while (out.length < target && attempts < target * 20) {
    attempts++;
    const c = Math.floor(rand() * input.cols);
    const r = Math.floor(rand() * input.rows);
    if (input.trail[r]![c]! !== 0) continue;
    const x = input.origin.x + (c + 0.5) * input.tile;
    const y = input.origin.y + (r + 0.5) * input.tile;
    if (nearProp(input.props, x, y)) continue;
    if (input.anchors.some((a) => Math.hypot(x - a.x, y - a.y) < 46)) continue;
    const name = names[Math.floor(rand() * names.length)]!;
    out.push({ x, y, key: name, scale: 0.55 + rand() * 0.35 });
  }
  return out;
}

/** Decorative copies of obstacle sprites along the map border. No collision. */
export function edgeFrameDecor(input: {
  map: AdventureMapDef;
  origin: { x: number; y: number };
  cols: number;
  rows: number;
  tile: number;
  trail: readonly (readonly number[])[];
}): DecorPlacement[] {
  const sprites = input.map.propSprites ?? [];
  if (sprites.length === 0) return [];
  const rand = mulberry32(hashSeed(`${input.map.id}:edge`));
  const out: DecorPlacement[] = [];
  const step = 2;
  const push = (c: number, r: number) => {
    if (input.trail[r]![c]! !== 0) return;
    const sprite = sprites[Math.floor(rand() * sprites.length)]!;
    out.push({
      x: input.origin.x + (c + 0.5) * input.tile,
      y: input.origin.y + (r + 0.5) * input.tile,
      key: sprite,
      scale: 0.55 + rand() * 0.2,
    });
  };
  for (let c = 0; c < input.cols; c += step) {
    push(c, 0);
    push(Math.min(input.cols - 1, c + 1), input.rows - 1);
  }
  for (let r = 1; r < input.rows - 1; r += step) {
    push(0, r);
    push(input.cols - 1, Math.min(input.rows - 1, r + 1));
  }
  return out;
}
