/**
 * Smooth Wang ground baking.
 *
 * Terrain pixels come from the tileset's own pure tiles (index 0 = base
 * ground, index 15 = trail), sampled in world alignment so the texture stays
 * seamless. When `trailGeometry` is provided, the trail and secondary ground
 * patches are evaluated as continuous signed-distance / fBM noise fields with
 * organic edge wobble, pixel-art dithered transitions and subtle anti-tiling
 * shading — eliminating coarse 32px Wang stair-steps. Without `trailGeometry`,
 * falls back to bilinear corner interpolation over `trailVerts`.
 */

import {
  bayerThreshold,
  buildNoiseField,
  buildTrailDistanceField,
  hashGroundSeed,
  sampleScalarField,
  type ScalarField,
} from "./adventureGroundField";
import type { TrailGeometry } from "./adventureWangGrid";

export const SMOOTH_TILE = 32;
const SHEET_COLS = 4;

export type SheetPixels = {
  width: number;
  height: number;
  data: Uint8ClampedArray;
};

type PixelReader = {
  drawImage: (src: CanvasImageSource, x: number, y: number) => void;
  getImageData: (
    x: number,
    y: number,
    w: number,
    h: number,
  ) => { data: Uint8ClampedArray };
};

type PixelWriter = {
  createImageData: (
    w: number,
    h: number,
  ) => { data: Uint8ClampedArray; width: number; height: number };
  putImageData: (image: unknown, x: number, y: number) => void;
};

/** Tileset pixels already read, keyed by the source image, so each sheet is read once. */
const sheetPixelsBySrc = new WeakMap<CanvasImageSource, SheetPixels>();

/** Read a tileset sheet's pixels, or null when the canvas cannot read pixels. */
export function readSheetPixels(src: CanvasImageSource): SheetPixels | null {
  const cached = sheetPixelsBySrc.get(src);
  if (cached) return cached;
  if (typeof document === "undefined") return null;
  const size = src as { width?: number; height?: number };
  const width = size.width ?? 0;
  const height = size.height ?? 0;
  if (width < SMOOTH_TILE * SHEET_COLS || height < SMOOTH_TILE * SHEET_COLS) {
    return null;
  }
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", {
    willReadFrequently: true,
  }) as unknown as PixelReader | null;
  if (!ctx || typeof ctx.getImageData !== "function") return null;
  try {
    ctx.drawImage(src, 0, 0);
    const pixels = {
      width,
      height,
      data: ctx.getImageData(0, 0, width, height).data,
    };
    sheetPixelsBySrc.set(src, pixels);
    return pixels;
  } catch {
    return null;
  }
}

function tileOffset(sheet: SheetPixels, index: number): number {
  const sx = (index % SHEET_COLS) * SMOOTH_TILE;
  const sy = Math.floor(index / SHEET_COLS) * SMOOTH_TILE;
  return (sy * sheet.width + sx) * 4;
}

/** Copy the colour of terrain tile `index` at local pixel (lx, ly). */
function tilePixel(
  sheet: SheetPixels,
  index: number,
  lx: number,
  ly: number,
  out: Float64Array,
): void {
  const i = tileOffset(sheet, index) + (ly * sheet.width + lx) * 4;
  out[0] = sheet.data[i]!;
  out[1] = sheet.data[i + 1]!;
  out[2] = sheet.data[i + 2]!;
}

function colourDistance(sheet: SheetPixels, a: number, b: number): number {
  let sum = 0;
  const oa = tileOffset(sheet, a);
  const ob = tileOffset(sheet, b);
  for (let y = 0; y < SMOOTH_TILE; y++) {
    for (let x = 0; x < SMOOTH_TILE; x++) {
      const ia = oa + (y * sheet.width + x) * 4;
      const ib = ob + (y * sheet.width + x) * 4;
      for (let k = 0; k < 3; k++) {
        const d = sheet.data[ia + k]! - sheet.data[ib + k]!;
        sum += d * d;
      }
    }
  }
  return sum;
}

function tileUpperMask(sheet: SheetPixels, index: number): Uint8Array {
  const mask = new Uint8Array(SMOOTH_TILE * SMOOTH_TILE);
  const lower = new Float64Array(3);
  const upper = new Float64Array(3);
  const here = new Float64Array(3);
  for (let y = 0; y < SMOOTH_TILE; y++) {
    for (let x = 0; x < SMOOTH_TILE; x++) {
      tilePixel(sheet, index, x, y, here);
      tilePixel(sheet, 0, x, y, lower);
      tilePixel(sheet, 15, x, y, upper);
      let dl = 0;
      let du = 0;
      for (let k = 0; k < 3; k++) {
        dl += (here[k]! - lower[k]!) ** 2;
        du += (here[k]! - upper[k]!) ** 2;
      }
      mask[y * SMOOTH_TILE + x] = du < dl ? 1 : 0;
    }
  }
  return mask;
}

function tileLuminance(sheet: SheetPixels, index: number, p: number): number {
  const x = p % SMOOTH_TILE;
  const y = Math.floor(p / SMOOTH_TILE);
  const o = tileOffset(sheet, index) + (y * sheet.width + x) * 4;
  return (sheet.data[o]! + sheet.data[o + 1]! + sheet.data[o + 2]!) / 3;
}

/** Rim shade already computed per tileset sheet, so maps sharing a tileset reuse it. */
const rimShadeBySheet = new WeakMap<SheetPixels, number>();

/**
 * How much darker the base ground is right beside the trail in this tileset,
 * as a multiplier, so the smooth rim matches the tileset's own transition art.
 */
export function rimShade(sheet: SheetPixels): number {
  const cached = rimShadeBySheet.get(sheet);
  if (cached !== undefined) return cached;
  const shade = computeRimShade(sheet);
  rimShadeBySheet.set(sheet, shade);
  return shade;
}

function computeRimShade(sheet: SheetPixels): number {
  if (colourDistance(sheet, 0, 15) < 1) return 1;
  let rim = 0;
  let rimCount = 0;
  let base = 0;
  let baseCount = 0;
  for (let index = 1; index < 15; index++) {
    const mask = tileUpperMask(sheet, index);
    for (let p = 0; p < mask.length; p++) {
      if (mask[p]) continue;
      const lum = tileLuminance(sheet, index, p);
      const near = nearMask(
        mask,
        SMOOTH_TILE,
        SMOOTH_TILE,
        1,
        2,
        p % SMOOTH_TILE,
        Math.floor(p / SMOOTH_TILE),
      );
      if (near) {
        rim += lum;
        rimCount++;
      } else {
        base += lum;
        baseCount++;
      }
    }
  }
  if (rimCount === 0 || baseCount === 0 || base === 0) return 0.7;
  const ratio = rim / rimCount / (base / baseCount);
  return Math.min(0.9, Math.max(0.45, ratio));
}

/** Bilinear sample of a corner grid at a pixel centre. */
export function sampleCorners(
  verts: readonly (readonly number[])[],
  px: number,
  py: number,
  tile = SMOOTH_TILE,
): number {
  if (verts.length < 2) return 0;
  const cols = verts[0]!.length - 1;
  if (cols < 1) return 0;
  const rows = verts.length - 1;
  const gx = (px + 0.5) / tile;
  const gy = (py + 0.5) / tile;
  const c0 = Math.min(cols - 1, Math.max(0, Math.floor(gx)));
  const r0 = Math.min(rows - 1, Math.max(0, Math.floor(gy)));
  const fx = Math.min(1, Math.max(0, gx - c0));
  const fy = Math.min(1, Math.max(0, gy - r0));
  const top = verts[r0]!;
  const bot = verts[r0 + 1]!;
  return (
    top[c0]! * (1 - fx) * (1 - fy) +
    top[c0 + 1]! * fx * (1 - fy) +
    bot[c0]! * (1 - fx) * fy +
    bot[c0 + 1]! * fx * fy
  );
}

/** Whether any corner in the grid is on the upper terrain. */
function hasUpperCorner(verts: readonly (readonly number[])[]): boolean {
  for (const row of verts) {
    for (const value of row) {
      if (value >= 0.5) return true;
    }
  }
  return false;
}

function upperMask(
  verts: readonly (readonly number[])[],
  width: number,
  height: number,
): Uint8Array {
  const mask = new Uint8Array(width * height);
  if (verts.length < 2 || verts[0]!.length < 2) return mask;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      mask[y * width + x] = sampleCorners(verts, x, y) >= 0.5 ? 1 : 0;
    }
  }
  return mask;
}

function nearMask(
  mask: Uint8Array,
  width: number,
  height: number,
  want: number,
  radius: number,
  x: number,
  y: number,
): boolean {
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      if (mask[ny * width + nx] === want) return true;
    }
  }
  return false;
}

export type SmoothGroundInput = {
  width: number;
  height: number;
  base: SheetPixels;
  trailVerts: readonly (readonly number[])[];
  patch?: {
    sheet: SheetPixels;
    verts: readonly (readonly number[])[];
  } | null;
  /** Optional continuous trail geometry for sub-tile organic terrain edges. */
  trailGeometry?: TrailGeometry | null | undefined;
  /** Map ID seed for deterministic organic noise and patch variation. */
  mapId?: string | undefined;
  /** Reduced edge wobble for architectural stone/crypt maps. */
  architectural?: boolean | undefined;
};

type GroundLayers = {
  base: SheetPixels;
  patchSheet: SheetPixels | null;
  trail: Uint8Array;
  patch: Uint8Array | null;
};

function groundPixel(
  layers: GroundLayers,
  width: number,
  height: number,
  x: number,
  y: number,
  colour: Float64Array,
  trailShade: number,
  patchShade: number,
): number {
  const p = y * width + x;
  const lx = x % SMOOTH_TILE;
  const ly = y % SMOOTH_TILE;
  if (layers.trail[p]) {
    tilePixel(layers.base, 15, lx, ly, colour);
    return 1;
  }
  const besideTrail = nearMask(layers.trail, width, height, 1, 2, x, y);
  if (layers.patch?.[p] && layers.patchSheet) {
    tilePixel(layers.patchSheet, 15, lx, ly, colour);
    return besideTrail ? trailShade : 1;
  }
  tilePixel(layers.base, 0, lx, ly, colour);
  if (besideTrail) return trailShade;
  if (
    layers.patch &&
    patchShade < 0.97 &&
    nearMask(layers.patch, width, height, 1, 1, x, y)
  ) {
    return Math.max(patchShade, 0.8);
  }
  return 1;
}

type FieldContext = {
  base: SheetPixels;
  patchSheet: SheetPixels | null;
  trailField: ScalarField;
  patchField: ScalarField | null;
  toneField: ScalarField;
  wobbleField: ScalarField;
  wobbleAmp: number;
  edgeFeather: number;
  trailShade: number;
};

function pickOrganicGroundColour(
  ctx: FieldContext,
  x: number,
  y: number,
  sd: number,
  out: Float64Array,
  scratch: Float64Array,
): number {
  const lx = x % SMOOTH_TILE;
  const ly = y % SMOOTH_TILE;
  const dither = bayerThreshold(x, y);

  // Base vs organic fBM patch selection
  const usePatch =
    ctx.patchSheet !== null &&
    ctx.patchField !== null &&
    sd > 4 &&
    sampleScalarField(ctx.patchField, x, y) > 0.55 + (dither - 0.5) * 0.05;

  if (usePatch && ctx.patchSheet) {
    tilePixel(ctx.patchSheet, 15, lx, ly, out);
  } else {
    tilePixel(ctx.base, 0, lx, ly, out);
  }

  // Soft outer rim shadow around trail
  let shade = 1;
  if (sd >= 0 && sd < 6) {
    const t = 1 - sd / 6;
    shade = 1 - (1 - ctx.trailShade) * t * 0.85;
  }

  // Inside trail or feathered pixel-art edge transition
  if (sd < ctx.edgeFeather) {
    tilePixel(ctx.base, 15, lx, ly, scratch);
    if (sd <= -ctx.edgeFeather) {
      out[0] = scratch[0]!;
      out[1] = scratch[1]!;
      out[2] = scratch[2]!;
      shade = 1;
    } else {
      const alpha = (ctx.edgeFeather - sd) / (ctx.edgeFeather * 2);
      if (alpha > dither) {
        // Blend slightly at boundary for crisp yet non-jagged pixel transition
        const mix = 0.72 + alpha * 0.28;
        out[0] = out[0]! * (1 - mix) + scratch[0]! * mix;
        out[1] = out[1]! * (1 - mix) + scratch[1]! * mix;
        out[2] = out[2]! * (1 - mix) + scratch[2]! * mix;
        shade = 1 - (1 - shade) * 0.35;
      }
    }
  }

  // Gentle low-frequency world-space tonal break-up to hide 32px tile seams
  const tone = 0.95 + sampleScalarField(ctx.toneField, x, y) * 0.1;
  return shade * tone;
}

function composeOrganicGround(
  input: SmoothGroundInput,
  trailGeometry: TrailGeometry,
): Uint8ClampedArray {
  const { width, height, base } = input;
  const out = new Uint8ClampedArray(width * height * 4);
  const seed = hashGroundSeed(input.mapId ?? "default");
  const trailField = buildTrailDistanceField(trailGeometry, width, height);
  const patchSheet = input.patch?.sheet ?? null;
  const ctx: FieldContext = {
    base,
    patchSheet,
    trailField,
    patchField: patchSheet
      ? buildNoiseField(width, height, 108, seed + 7)
      : null,
    toneField: buildNoiseField(width, height, 88, seed + 131),
    wobbleField: buildNoiseField(width, height, 34, seed + 31),
    wobbleAmp: input.architectural ? 3.5 : 10,
    edgeFeather: input.architectural ? 2.2 : 3.6,
    trailShade: rimShade(base),
  };
  const colour = new Float64Array(3);
  const scratch = new Float64Array(3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const wobble =
        (sampleScalarField(ctx.wobbleField, x, y) - 0.5) * ctx.wobbleAmp;
      const sd = sampleScalarField(trailField, x, y) + wobble;
      const shade = pickOrganicGroundColour(ctx, x, y, sd, colour, scratch);
      const o = (y * width + x) * 4;
      out[o] = Math.min(255, colour[0]! * shade);
      out[o + 1] = Math.min(255, colour[1]! * shade);
      out[o + 2] = Math.min(255, colour[2]! * shade);
      out[o + 3] = 255;
    }
  }
  return out;
}

/**
 * Fills the canvas with the base tile repeated. Empty trail and patch masks
 * leave plain base ground, so skip the masks and per-pixel shading work.
 */
function composeBaseTileGround(
  width: number,
  height: number,
  base: SheetPixels,
): Uint8ClampedArray {
  const tile = new Uint8ClampedArray(SMOOTH_TILE * SMOOTH_TILE * 4);
  for (let y = 0; y < SMOOTH_TILE; y++) {
    for (let x = 0; x < SMOOTH_TILE; x++) {
      const s = (y * base.width + x) * 4;
      const d = (y * SMOOTH_TILE + x) * 4;
      tile[d] = base.data[s]!;
      tile[d + 1] = base.data[s + 1]!;
      tile[d + 2] = base.data[s + 2]!;
      tile[d + 3] = 255;
    }
  }
  const out = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    const tileRow = (y % SMOOTH_TILE) * SMOOTH_TILE * 4;
    const outRow = y * width * 4;
    for (let x = 0; x < width; x += SMOOTH_TILE) {
      const copyPx = Math.min(SMOOTH_TILE, width - x);
      out.set(tile.subarray(tileRow, tileRow + copyPx * 4), outRow + x * 4);
    }
  }
  return out;
}

/** Compose the smooth ground pixels (RGBA). */
export function composeSmoothGround(
  input: SmoothGroundInput,
): Uint8ClampedArray {
  if (input.trailGeometry) {
    return composeOrganicGround(input, input.trailGeometry);
  }
  const { width, height, base } = input;
  const trailEmpty = !hasUpperCorner(input.trailVerts);
  const patchEmpty = !input.patch || !hasUpperCorner(input.patch.verts);
  if (trailEmpty && patchEmpty) {
    return composeBaseTileGround(width, height, base);
  }
  const out = new Uint8ClampedArray(width * height * 4);
  const trail = upperMask(input.trailVerts, width, height);
  const patch = input.patch
    ? upperMask(input.patch.verts, width, height)
    : null;
  const trailShade = rimShade(base);
  const patchShade = input.patch ? rimShade(input.patch.sheet) : 1;
  const colour = new Float64Array(3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = y * width + x;
      const shade = groundPixel(
        { base, patchSheet: input.patch?.sheet ?? null, trail, patch },
        width,
        height,
        x,
        y,
        colour,
        trailShade,
        patchShade,
      );
      const o = p * 4;
      out[o] = colour[0]! * shade;
      out[o + 1] = colour[1]! * shade;
      out[o + 2] = colour[2]! * shade;
      out[o + 3] = 255;
    }
  }
  return out;
}

/**
 * Paint the smooth ground into `ctx`. Returns false when pixels cannot be
 * read or written, so the caller can fall back to plain Wang tiles.
 */
export function paintSmoothGround(
  ctx: unknown,
  input: Omit<SmoothGroundInput, "base"> & {
    baseSrc: CanvasImageSource;
    patchSrc?: CanvasImageSource | null;
    patchVerts?: readonly (readonly number[])[] | null;
  },
): boolean {
  const writer = ctx as PixelWriter;
  if (
    typeof writer.createImageData !== "function" ||
    typeof writer.putImageData !== "function"
  ) {
    return false;
  }
  const base = readSheetPixels(input.baseSrc);
  if (!base) return false;
  let patch: SmoothGroundInput["patch"] = null;
  if (input.patchSrc && input.patchVerts && hasUpperCorner(input.patchVerts)) {
    const sheet = readSheetPixels(input.patchSrc);
    if (sheet) patch = { sheet, verts: input.patchVerts };
  }
  const pixels = composeSmoothGround({
    width: input.width,
    height: input.height,
    base,
    trailVerts: input.trailVerts,
    patch,
    trailGeometry: input.trailGeometry,
    mapId: input.mapId,
    architectural: input.architectural,
  });
  const image = writer.createImageData(input.width, input.height);
  image.data.set(pixels);
  writer.putImageData(image, 0, 0);
  return true;
}
