import type { AdventureMapDef } from "../../core/data/normalizeAdventureMaps";

export type DecorPlacement = {
  x: number;
  y: number;
  key: string;
  scale: number;
  flipX: boolean;
  tint: number;
};

export type VergeLandmarkPlacement = {
  x: number;
  y: number;
  sprite: string;
  w: number;
  h: number;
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

type VergeLandmarkSpec = { sprite: string; w: number; h: number };

type VergeThemeConfig = {
  borderSprites: readonly string[];
  landmarks: readonly VergeLandmarkSpec[];
  shadeColor: number;
};

const VERGE_THEME_CONFIG: Record<string, VergeThemeConfig> = {
  road: {
    borderSprites: [
      "assets/adventure/props/hedgerow_bush.webp",
      "assets/adventure/props/pine_stump.webp",
      "assets/adventure/props/mossy_boulder.webp",
    ],
    landmarks: [
      {
        sprite: "assets/adventure/landmarks/ancient_oak_tree.webp",
        w: 126,
        h: 126,
      },
      {
        sprite: "assets/adventure/landmarks/burned_cottage_ruin.webp",
        w: 124,
        h: 102,
      },
      {
        sprite: "assets/adventure/landmarks/overturned_coach.webp",
        w: 104,
        h: 80,
      },
      { sprite: "assets/adventure/landmarks/fallen_log.webp", w: 96, h: 64 },
      {
        sprite: "assets/adventure/landmarks/roadside_gallows_sign.webp",
        w: 72,
        h: 98,
      },
    ],
    shadeColor: 0x07130a,
  },
  forest: {
    borderSprites: [
      "assets/adventure/props/hedgerow_bush.webp",
      "assets/adventure/props/pine_stump.webp",
      "assets/adventure/props/mossy_boulder.webp",
    ],
    landmarks: [
      {
        sprite: "assets/adventure/landmarks/ancient_oak_tree.webp",
        w: 132,
        h: 132,
      },
      { sprite: "assets/adventure/landmarks/fallen_log.webp", w: 98, h: 66 },
      {
        sprite: "assets/adventure/landmarks/lantern_post_shrine.webp",
        w: 68,
        h: 92,
      },
    ],
    shadeColor: 0x06130b,
  },
  waterfront: {
    borderSprites: [
      "assets/adventure/props/dock_piling.webp",
      "assets/adventure/props/river_boulder.webp",
      "assets/adventure/props/smuggler_crates.webp",
    ],
    landmarks: [
      {
        sprite: "assets/adventure/landmarks/wooden_smuggler_skiff.webp",
        w: 112,
        h: 72,
      },
      {
        sprite: "assets/adventure/landmarks/wooden_dock_pier.webp",
        w: 116,
        h: 84,
      },
      {
        sprite: "assets/adventure/landmarks/shanty_timber_house.webp",
        w: 122,
        h: 100,
      },
    ],
    shadeColor: 0x041721,
  },
  stone_underground: {
    borderSprites: [
      "assets/adventure/props/stone_wall_segment.webp",
      "assets/adventure/props/crypt_pillar.webp",
      "assets/adventure/props/ruin_masonry.webp",
    ],
    landmarks: [
      {
        sprite: "assets/adventure/landmarks/ruined_chapel_wall.webp",
        w: 118,
        h: 86,
      },
      {
        sprite: "assets/adventure/landmarks/iron_culvert_grate.webp",
        w: 86,
        h: 86,
      },
      {
        sprite: "assets/adventure/landmarks/wine_cask_rack.webp",
        w: 92,
        h: 84,
      },
      {
        sprite: "assets/adventure/landmarks/stone_sarcophagus.webp",
        w: 94,
        h: 76,
      },
    ],
    shadeColor: 0x080a10,
  },
  ruins: {
    borderSprites: [
      "assets/adventure/props/stone_wall_segment.webp",
      "assets/adventure/props/ruin_masonry.webp",
      "assets/adventure/props/ruin_masonry_2.webp",
    ],
    landmarks: [
      {
        sprite: "assets/adventure/landmarks/medieval_townhouse.webp",
        w: 128,
        h: 128,
      },
      {
        sprite: "assets/adventure/landmarks/burned_cottage_ruin.webp",
        w: 126,
        h: 104,
      },
      {
        sprite: "assets/adventure/landmarks/ruined_chapel_wall.webp",
        w: 118,
        h: 88,
      },
    ],
    shadeColor: 0x0c0b0a,
  },
  quarry: {
    borderSprites: [
      "assets/adventure/props/quarry_rock.webp",
      "assets/adventure/props/quarry_rock_2.webp",
      "assets/adventure/props/stone_wall_segment.webp",
    ],
    landmarks: [
      {
        sprite: "assets/adventure/landmarks/quarry_crane.webp",
        w: 112,
        h: 112,
      },
      {
        sprite: "assets/adventure/landmarks/mine_cart_tracks.webp",
        w: 104,
        h: 76,
      },
    ],
    shadeColor: 0x110e09,
  },
  heath: {
    borderSprites: [
      "assets/adventure/props/hedgerow_bush.webp",
      "assets/adventure/props/waystone.webp",
      "assets/adventure/props/mossy_boulder.webp",
    ],
    landmarks: [
      {
        sprite: "assets/adventure/landmarks/standing_stone_circle.webp",
        w: 118,
        h: 118,
      },
      {
        sprite: "assets/adventure/landmarks/barrow_mound_entrance.webp",
        w: 122,
        h: 98,
      },
      {
        sprite: "assets/adventure/landmarks/ancient_oak_tree.webp",
        w: 124,
        h: 124,
      },
    ],
    shadeColor: 0x0e0c08,
  },
  churchyard: {
    borderSprites: [
      "assets/adventure/props/stone_wall_segment.webp",
      "assets/adventure/props/gravestone.webp",
      "assets/adventure/props/hedgerow_bush.webp",
    ],
    landmarks: [
      {
        sprite: "assets/adventure/landmarks/gothic_mausoleum.webp",
        w: 122,
        h: 114,
      },
      {
        sprite: "assets/adventure/landmarks/ruined_chapel_wall.webp",
        w: 116,
        h: 86,
      },
    ],
    shadeColor: 0x0a0c0e,
  },
  hive: {
    borderSprites: [
      "assets/adventure/props/hive_pod.webp",
      "assets/adventure/props/mossy_boulder.webp",
    ],
    landmarks: [
      {
        sprite: "assets/adventure/landmarks/giant_resin_comb.webp",
        w: 116,
        h: 108,
      },
      {
        sprite: "assets/adventure/landmarks/amber_brood_egg_cluster.webp",
        w: 96,
        h: 88,
      },
    ],
    shadeColor: 0x140d06,
  },
};

const DEFAULT_VERGE_SHADE = 0x07100c;

/** Theme-tinted shadow colour for the soft multi-band verge vignette. */
export function vergeShadeColor(tileset: string | undefined): number {
  const theme = adventureThemeName(tileset);
  return (
    (theme && VERGE_THEME_CONFIG[theme]?.shadeColor) || DEFAULT_VERGE_SHADE
  );
}

/** Extra prop and landmark sprites needed to render a map's themed verge. */
export function adventureVergeExtraSprites(
  tileset: string | undefined,
): string[] {
  const theme = adventureThemeName(tileset);
  const cfg = theme ? VERGE_THEME_CONFIG[theme] : undefined;
  if (!cfg) return [];
  return [...cfg.borderSprites, ...cfg.landmarks.map((lm) => lm.sprite)];
}

function placeVergeBorder(input: {
  origin: { x: number; y: number };
  cols: number;
  rows: number;
  padCols: number;
  padRows: number;
  tile: number;
  borderSprites: readonly string[];
  rand: () => number;
}): DecorPlacement[] {
  const { origin, cols, rows, padCols, padRows, tile, borderSprites, rand } =
    input;
  if (borderSprites.length === 0) return [];
  const out: DecorPlacement[] = [];
  const push = (x: number, y: number) => {
    if (rand() < 0.08) return;
    out.push({
      x,
      y,
      key: borderSprites[Math.floor(rand() * borderSprites.length)]!,
      scale: 0.85 + rand() * 0.58,
      flipX: rand() < 0.5,
      tint: subtleTint(rand),
    });
  };
  const playX1 = origin.x + cols * tile;
  const playY1 = origin.y + rows * tile;
  if (padRows > 0) {
    for (let c = -1; c <= cols; c += 1.25) {
      const bx = origin.x + (c + 0.5 + (rand() - 0.5) * 0.35) * tile;
      push(bx, origin.y - (0.45 + rand() * 0.45) * tile);
      push(bx, playY1 + (0.45 + rand() * 0.45) * tile);
    }
  }
  if (padCols > 0) {
    for (let r = -1; r <= rows; r += 1.25) {
      const by = origin.y + (r + 0.5 + (rand() - 0.5) * 0.35) * tile;
      push(origin.x - (0.45 + rand() * 0.45) * tile, by);
      push(playX1 + (0.45 + rand() * 0.45) * tile, by);
    }
  }
  return out;
}

function placeVergeInterior(input: {
  origin: { x: number; y: number };
  cols: number;
  rows: number;
  padCols: number;
  padRows: number;
  tile: number;
  propSprites: readonly string[];
  decorNames: readonly string[];
  rand: () => number;
}): { props: DecorPlacement[]; decor: DecorPlacement[] } {
  const {
    origin,
    cols,
    rows,
    padCols,
    padRows,
    tile,
    propSprites,
    decorNames,
    rand,
  } = input;
  const props: DecorPlacement[] = [];
  const decor: DecorPlacement[] = [];
  const totalCols = cols + padCols * 2;
  const totalRows = rows + padRows * 2;
  const startX = origin.x - padCols * tile;
  const startY = origin.y - padRows * tile;

  for (let r = 0; r < totalRows; r += 1.5) {
    for (let c = 0; c < totalCols; c += 1.5) {
      const inPlayable =
        c >= padCols - 0.2 &&
        c < padCols + cols + 0.2 &&
        r >= padRows - 0.2 &&
        r < padRows + rows + 0.2;
      if (inPlayable) continue;
      const x = startX + (c + 0.5 + (rand() - 0.5) * 0.85) * tile;
      const y = startY + (r + 0.5 + (rand() - 0.5) * 0.85) * tile;
      if (propSprites.length > 0 && rand() < 0.44) {
        props.push({
          x,
          y,
          key: propSprites[Math.floor(rand() * propSprites.length)]!,
          scale: 0.72 + rand() * 0.7,
          flipX: rand() < 0.5,
          tint: subtleTint(rand),
        });
      }
      if (decorNames.length > 0 && rand() < 0.58) {
        decor.push({
          x: x + (rand() - 0.5) * 18,
          y: y + (rand() - 0.5) * 18,
          key: decorNames[Math.floor(rand() * decorNames.length)]!,
          scale: 0.75 + rand() * 0.6,
          flipX: rand() < 0.5,
          tint: subtleTint(rand),
        });
      }
    }
  }
  return { props, decor };
}

function placeVergeLandmarks(input: {
  origin: { x: number; y: number };
  cols: number;
  rows: number;
  padCols: number;
  padRows: number;
  tile: number;
  specs: readonly VergeLandmarkSpec[];
  rand: () => number;
}): VergeLandmarkPlacement[] {
  const { origin, cols, rows, padCols, padRows, tile, specs, rand } = input;
  if (specs.length === 0) return [];
  const out: VergeLandmarkPlacement[] = [];
  const push = (x: number, y: number) => {
    const spec = specs[Math.floor(rand() * specs.length)]!;
    const s = 0.85 + rand() * 0.3;
    out.push({
      x,
      y,
      sprite: spec.sprite,
      w: Math.round(spec.w * s),
      h: Math.round(spec.h * s),
      flipX: rand() < 0.5,
      tint: subtleTint(rand),
    });
  };
  if (padRows >= 2) {
    const depth = Math.min(padRows - 0.8, 2.3) * tile;
    const playY1 = origin.y + rows * tile;
    for (let c = 3; c < cols - 2; c += 6) {
      const lx = origin.x + (c + (rand() - 0.5) * 2.2) * tile;
      const offset = depth + (rand() - 0.5) * tile * 0.7;
      push(lx, rand() < 0.5 ? origin.y - offset : playY1 + offset);
    }
  }
  if (padCols >= 2) {
    const depth = Math.min(padCols - 0.8, 2.2) * tile;
    const playX1 = origin.x + cols * tile;
    for (let r = 3; r < rows - 2; r += 6) {
      const ly = origin.y + (r + (rand() - 0.5) * 2.2) * tile;
      const offset = depth + (rand() - 0.5) * tile * 0.6;
      push(rand() < 0.5 ? origin.x - offset : playX1 + offset, ly);
    }
  }
  return out;
}

/**
 * Non-playable themed scenery (natural boundary line, denser clustered props,
 * lush ground decor, and landmarks peeking in) scattered strictly in the verge
 * bands outside a narrow or small map's playable rectangle.
 */
export function scatterVergeDecor(input: {
  map: AdventureMapDef;
  origin: { x: number; y: number };
  cols: number;
  rows: number;
  padCols: number;
  padRows: number;
  tile: number;
}): {
  border: DecorPlacement[];
  props: DecorPlacement[];
  decor: DecorPlacement[];
  landmarks: VergeLandmarkPlacement[];
} {
  const { padCols, padRows, cols, rows, tile, origin } = input;
  if (padCols <= 0 && padRows <= 0) {
    return { border: [], props: [], decor: [], landmarks: [] };
  }
  const theme = adventureThemeName(input.map.tileset);
  const themeCfg = theme ? VERGE_THEME_CONFIG[theme] : undefined;
  const borderSprites =
    themeCfg?.borderSprites ?? expandPropSpriteVariants(input.map.propSprites);
  const propSprites = [
    ...expandPropSpriteVariants(input.map.propSprites),
    ...(themeCfg?.borderSprites ?? []),
  ].filter((s, idx, arr) => arr.indexOf(s) === idx);
  const decorNames = adventureDecorNames(input.map.tileset);
  const rand = mulberry32(hashSeed(`${input.map.id}:verge`));

  const border = placeVergeBorder({
    origin,
    cols,
    rows,
    padCols,
    padRows,
    tile,
    borderSprites,
    rand,
  });
  const { props, decor } = placeVergeInterior({
    origin,
    cols,
    rows,
    padCols,
    padRows,
    tile,
    propSprites,
    decorNames,
    rand,
  });
  const landmarks = placeVergeLandmarks({
    origin,
    cols,
    rows,
    padCols,
    padRows,
    tile,
    specs: themeCfg?.landmarks ?? [],
    rand,
  });

  return { border, props, decor, landmarks };
}
