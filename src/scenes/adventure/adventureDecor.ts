import type { AdventureMapDef } from "../../core/data/normalizeAdventureMaps";

export type DecorPlacement = {
  x: number;
  y: number;
  key: string;
  scale: number;
  flipX: boolean;
  tint: number;
};

export type PropVariation = {
  scale: number;
  flipX: boolean;
  tint: number;
  variantIndex: number;
};

const THEME_DECOR: Record<string, string[]> = {
  forest: [
    "grass_tuft",
    "grass_tuft_2",
    "fern",
    "mushroom",
    "mushroom_2",
    "leaves",
    "roots",
    "flowers",
    "flowers_2",
  ],
  churchyard: [
    "candle",
    "bones",
    "bones_2",
    "flowers",
    "flowers_2",
    "leaves",
    "grass_tuft",
    "grass_tuft_2",
    "pebbles",
  ],
  road: [
    "grass_tuft",
    "grass_tuft_2",
    "pebbles",
    "pebbles_2",
    "flowers",
    "flowers_2",
    "debris",
    "leaves",
    "puddle",
  ],
  stone_underground: [
    "bones",
    "bones_2",
    "candle",
    "rubble",
    "rubble_2",
    "puddle",
    "roots",
    "pebbles",
    "pebbles_2",
  ],
  waterfront: [
    "reeds",
    "puddle",
    "pebbles",
    "pebbles_2",
    "debris",
    "grass_tuft",
    "grass_tuft_2",
    "roots",
  ],
  quarry: [
    "rubble",
    "rubble_2",
    "pebbles",
    "pebbles_2",
    "puddle",
    "grass_tuft",
    "debris",
    "roots",
  ],
  hive: [
    "roots",
    "mushroom",
    "mushroom_2",
    "puddle",
    "debris",
    "rubble",
    "bones",
    "bones_2",
  ],
  ruins: [
    "rubble",
    "rubble_2",
    "debris",
    "grass_tuft",
    "grass_tuft_2",
    "flowers",
    "pebbles",
    "pebbles_2",
    "leaves",
  ],
  heath: [
    "heather",
    "grass_tuft",
    "grass_tuft_2",
    "pebbles",
    "pebbles_2",
    "flowers",
    "flowers_2",
    "roots",
    "puddle",
  ],
};

const EXTRA_PROP_VARIANTS: Record<string, string> = {
  "assets/adventure/props/mossy_boulder.webp":
    "assets/adventure/props/mossy_boulder_2.webp",
  "assets/adventure/props/gravestone.webp":
    "assets/adventure/props/gravestone_2.webp",
  "assets/adventure/props/quarry_rock.webp":
    "assets/adventure/props/quarry_rock_2.webp",
  "assets/adventure/props/ruin_masonry.webp":
    "assets/adventure/props/ruin_masonry_2.webp",
};

/** Expand a map's propSprites list to include any matching generated variants. */
export function expandPropSpriteVariants(
  sprites: readonly string[] | undefined,
): string[] {
  const out: string[] = [];
  for (const s of sprites ?? []) {
    out.push(s);
    const variant = EXTRA_PROP_VARIANTS[s];
    if (variant && !out.includes(variant)) out.push(variant);
  }
  return out;
}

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

function subtleTint(rand: () => number): number {
  const base = 0xd6 + Math.floor(rand() * 42);
  const r = Math.min(
    255,
    Math.max(195, base + Math.floor((rand() - 0.5) * 20)),
  );
  const g = Math.min(
    255,
    Math.max(195, base + Math.floor((rand() - 0.5) * 16)),
  );
  const b = Math.min(
    255,
    Math.max(195, base + Math.floor((rand() - 0.5) * 20)),
  );
  return (r << 16) | (g << 8) | b;
}

/** Deterministic per-instance variation for one solid obstacle prop. */
export function propInstanceVariation(
  mapId: string,
  index: number,
): PropVariation {
  const rand = mulberry32(hashSeed(`${mapId}:prop:${index}`));
  return {
    scale: 0.8 + rand() * 0.45,
    flipX: rand() < 0.5,
    tint: subtleTint(rand),
    variantIndex: Math.floor(rand() * 1000),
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

type ScatterInput = {
  map: AdventureMapDef;
  origin: { x: number; y: number };
  cols: number;
  rows: number;
  tile: number;
  trail: readonly (readonly number[])[];
  props: readonly Blocker[];
  anchors: readonly { x: number; y: number }[];
};

function canPlaceDecor(input: ScatterInput, x: number, y: number): boolean {
  const c = Math.floor((x - input.origin.x) / input.tile);
  const r = Math.floor((y - input.origin.y) / input.tile);
  if (c < 0 || r < 0 || c >= input.cols || r >= input.rows) return false;
  if (input.trail[r]![c]! !== 0) return false;
  if (nearProp(input.props, x, y)) return false;
  return !input.anchors.some((a) => Math.hypot(x - a.x, y - a.y) < 46);
}

/**
 * Scatter themed ground decor in natural clusters of 3–7 items with radial
 * scale falloff (0.7–1.4), horizontal flips and subtle tint jitter.
 */
export function scatterAdventureDecor(input: ScatterInput): DecorPlacement[] {
  const names = adventureDecorNames(input.map.tileset);
  if (names.length === 0) return [];
  const rand = mulberry32(hashSeed(`${input.map.id}:decor`));
  const out: DecorPlacement[] = [];
  const area = input.cols * input.rows;
  const target = Math.max(12, Math.min(180, Math.round(area * 0.095)));
  const maxClusters = Math.max(4, Math.ceil(target / 4));
  let attempts = 0;

  while (out.length < target && attempts < maxClusters * 16) {
    attempts++;
    const cx = input.origin.x + (0.5 + rand() * (input.cols - 1)) * input.tile;
    const cy = input.origin.y + (0.5 + rand() * (input.rows - 1)) * input.tile;
    if (!canPlaceDecor(input, cx, cy)) continue;

    const primary = names[Math.floor(rand() * names.length)]!;
    const secondary = names[Math.floor(rand() * names.length)]!;
    const count = 3 + Math.floor(rand() * 5); // 3..7 per cluster
    for (let i = 0; i < count && out.length < target; i++) {
      const dist = i === 0 ? 0 : (14 + rand() * 38) * (0.6 + rand() * 0.5);
      const angle = rand() * Math.PI * 2;
      const x = cx + Math.cos(angle) * dist;
      const y = cy + Math.sin(angle) * dist;
      if (!canPlaceDecor(input, x, y)) continue;
      // Radial falloff: central piece larger (1.05..1.40), satellites smaller (0.70..1.10)
      const falloff = Math.max(0, 1 - dist / 58);
      const scale = 0.7 + falloff * 0.35 + rand() * 0.35;
      out.push({
        x,
        y,
        key: i === 0 || rand() < 0.65 ? primary : secondary,
        scale: Math.min(1.4, Math.max(0.7, scale)),
        flipX: rand() < 0.5,
        tint: subtleTint(rand),
      });
    }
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
  const sprites = expandPropSpriteVariants(input.map.propSprites);
  if (sprites.length === 0) return [];
  const rand = mulberry32(hashSeed(`${input.map.id}:edge`));
  const out: DecorPlacement[] = [];
  const step = 2;
  const push = (c: number, r: number) => {
    if (input.trail[r]![c]! !== 0) return;
    if (rand() < 0.18) return; // Organic gaps along the edge
    const sprite = sprites[Math.floor(rand() * sprites.length)]!;
    out.push({
      x: input.origin.x + (c + 0.5) * input.tile + (rand() - 0.5) * 14,
      y: input.origin.y + (r + 0.5) * input.tile + (rand() - 0.5) * 14,
      key: sprite,
      scale: 0.65 + rand() * 0.65,
      flipX: rand() < 0.5,
      tint: subtleTint(rand),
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

/**
 * Non-playable themed scenery (props + ground decor) scattered strictly in the
 * verge bands outside a narrow or small map's playable rectangle.
 */
export function scatterVergeDecor(input: {
  map: AdventureMapDef;
  origin: { x: number; y: number };
  cols: number;
  rows: number;
  padCols: number;
  padRows: number;
  tile: number;
}): { props: DecorPlacement[]; decor: DecorPlacement[] } {
  const { padCols, padRows, cols, rows, tile, origin } = input;
  if (padCols <= 0 && padRows <= 0) return { props: [], decor: [] };
  const propSprites = expandPropSpriteVariants(input.map.propSprites);
  const decorNames = adventureDecorNames(input.map.tileset);
  const rand = mulberry32(hashSeed(`${input.map.id}:verge`));
  const props: DecorPlacement[] = [];
  const decor: DecorPlacement[] = [];

  const totalCols = cols + padCols * 2;
  const totalRows = rows + padRows * 2;
  const startX = origin.x - padCols * tile;
  const startY = origin.y - padRows * tile;

  for (let r = 0; r < totalRows; r += 2) {
    for (let c = 0; c < totalCols; c += 2) {
      const inPlayable =
        c >= padCols &&
        c < padCols + cols &&
        r >= padRows &&
        r < padRows + rows;
      if (inPlayable) continue;

      const x = startX + (c + 0.5 + (rand() - 0.5) * 0.9) * tile;
      const y = startY + (r + 0.5 + (rand() - 0.5) * 0.9) * tile;

      if (propSprites.length > 0 && rand() < 0.34) {
        const key = propSprites[Math.floor(rand() * propSprites.length)]!;
        props.push({
          x,
          y,
          key,
          scale: 0.72 + rand() * 0.58,
          flipX: rand() < 0.5,
          tint: subtleTint(rand),
        });
      } else if (decorNames.length > 0 && rand() < 0.42) {
        const key = decorNames[Math.floor(rand() * decorNames.length)]!;
        decor.push({
          x,
          y,
          key,
          scale: 0.75 + rand() * 0.5,
          flipX: rand() < 0.5,
          tint: subtleTint(rand),
        });
      }
    }
  }
  return { props, decor };
}
