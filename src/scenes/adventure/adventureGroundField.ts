import type { TrailGeometry } from "./adventureWangGrid";

export const FIELD_STEP = 4;

export type ScalarField = {
  cols: number;
  rows: number;
  step: number;
  values: Float32Array;
};

const BAYER_4X4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/** Deterministic 4×4 Bayer threshold in [0, 1) for pixel-art edge blending. */
export function bayerThreshold(x: number, y: number): number {
  return (BAYER_4X4[((y & 3) << 2) | (x & 3)]! + 0.5) / 16;
}

export function hashGroundSeed(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function hash2d(ix: number, iy: number, seed: number): number {
  let h =
    Math.imul(ix, 374761393) +
    Math.imul(iy, 668265263) +
    Math.imul(seed, 1442695041);
  h = (h ^ (h >>> 13)) >>> 0;
  h = Math.imul(h, 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smooth 2D value noise in [0, 1]. */
export function smoothFieldNoise(x: number, y: number, seed: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const n00 = hash2d(x0, y0, seed);
  const n10 = hash2d(x0 + 1, y0, seed);
  const n01 = hash2d(x0, y0 + 1, seed);
  const n11 = hash2d(x0 + 1, y0 + 1, seed);
  const ix0 = n00 + (n10 - n00) * sx;
  const ix1 = n01 + (n11 - n01) * sx;
  return ix0 + (ix1 - ix0) * sy;
}

/** Three-octave smooth fractal noise in [0, 1]. */
export function fbmFieldNoise(x: number, y: number, seed: number): number {
  const a = smoothFieldNoise(x, y, seed);
  const b = smoothFieldNoise(x * 2.4, y * 2.4, seed + 17);
  const c = smoothFieldNoise(x * 5.8, y * 5.8, seed + 53);
  return a * 0.62 + b * 0.27 + c * 0.11;
}

function pointSegDist(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const vx = bx - ax;
  const vy = by - ay;
  const lenSq = vx * vx + vy * vy;
  const t =
    lenSq > 1e-6
      ? Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / lenSq))
      : 0;
  return Math.hypot(px - (ax + t * vx), py - (ay + t * vy));
}

function trailSignedDistAt(
  px: number,
  py: number,
  geom: TrailGeometry,
): number {
  let best = Number.POSITIVE_INFINITY;
  for (const [a, b] of geom.segments) {
    const d = pointSegDist(px, py, a.x, a.y, b.x, b.y) - geom.trailRadiusPx;
    if (d < best) best = d;
  }
  for (const node of geom.nodes) {
    const d = Math.hypot(px - node.x, py - node.y) - geom.nodeRadiusPx;
    if (d < best) best = d;
  }
  return best;
}

/**
 * Coarse-but-fine (4px) signed distance field for smooth trails.
 * Negative values are inside the trail; positive values are outside.
 */
export function buildTrailDistanceField(
  geom: TrailGeometry,
  width: number,
  height: number,
  step = FIELD_STEP,
): ScalarField {
  const cols = Math.ceil(width / step) + 1;
  const rows = Math.ceil(height / step) + 1;
  const values = new Float32Array(cols * rows);
  for (let r = 0; r < rows; r++) {
    const py = r * step;
    const rowOff = r * cols;
    for (let c = 0; c < cols; c++) {
      values[rowOff + c] = trailSignedDistAt(c * step, py, geom);
    }
  }
  return { cols, rows, step, values };
}

/** Bilinear sample of a ScalarField at pixel coordinates (x, y). */
export function sampleScalarField(
  field: ScalarField,
  x: number,
  y: number,
): number {
  const gx = x / field.step;
  const gy = y / field.step;
  const c0 = Math.min(field.cols - 2, Math.max(0, Math.floor(gx)));
  const r0 = Math.min(field.rows - 2, Math.max(0, Math.floor(gy)));
  const fx = Math.min(1, Math.max(0, gx - c0));
  const fy = Math.min(1, Math.max(0, gy - r0));
  const r0Off = r0 * field.cols;
  const r1Off = r0Off + field.cols;
  const top =
    field.values[r0Off + c0]! * (1 - fx) + field.values[r0Off + c0 + 1]! * fx;
  const bot =
    field.values[r1Off + c0]! * (1 - fx) + field.values[r1Off + c0 + 1]! * fx;
  return top * (1 - fy) + bot * fy;
}

/** Precompute a smooth 2D fBM noise field at `FIELD_STEP` resolution. */
export function buildNoiseField(
  width: number,
  height: number,
  scale: number,
  seed: number,
  step = FIELD_STEP,
): ScalarField {
  const cols = Math.ceil(width / step) + 1;
  const rows = Math.ceil(height / step) + 1;
  const values = new Float32Array(cols * rows);
  for (let r = 0; r < rows; r++) {
    const py = (r * step) / scale;
    const rowOff = r * cols;
    for (let c = 0; c < cols; c++) {
      values[rowOff + c] = fbmFieldNoise((c * step) / scale, py, seed);
    }
  }
  return { cols, rows, step, values };
}
