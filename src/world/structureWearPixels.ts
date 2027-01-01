/**
 * Pixel-art wear marks for solid structures, painted procedurally (no image
 * files). One 64 px tile of marks per wear stage, in the structure palette:
 * near-black crack lines (`#100e12`, `#19191e`) with a grey lit lip
 * (`#848382`) on the lower-right side so a crack reads as a split in the
 * material. The marks are deterministic for a seed, so a tile always wears
 * the same way.
 */

/** Wear stage number: 1 scuffed, 2 cracked, 3 crumbling. */
export type WearMarkStage = 1 | 2 | 3;

/** Side of one wear tile, the field's tile size. */
export const WEAR_TILE_PX = 64;

type Rgba = readonly [number, number, number, number];

const DARK: Rgba = [0x10, 0x0e, 0x12, 240];
const MID: Rgba = [0x19, 0x19, 0x1e, 225];
const LIP: Rgba = [0x84, 0x83, 0x82, 210];

/** Small deterministic hash to [0, 1). */
function hash(seed: number, i: number): number {
  let x = (Math.imul(seed, 374761393) + Math.imul(i, 668265263)) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 1274126177) >>> 0;
  return ((x ^ (x >>> 16)) & 0xffff) / 65536;
}

/** RGBA pixel buffer. */
export type PixelCanvas = {
  width: number;
  height: number;
  data: Uint8ClampedArray;
};

function put(
  c: PixelCanvas,
  x: number,
  y: number,
  colour: Rgba,
  ox: number,
  oy: number,
): void {
  const px = x + ox;
  const py = y + oy;
  if (
    px < ox ||
    py < oy ||
    px >= ox + WEAR_TILE_PX ||
    py >= oy + WEAR_TILE_PX
  ) {
    return;
  }
  if (px < 0 || py < 0 || px >= c.width || py >= c.height) return;
  const i = (py * c.width + px) * 4;
  c.data[i] = colour[0];
  c.data[i + 1] = colour[1];
  c.data[i + 2] = colour[2];
  c.data[i + 3] = colour[3];
}

type Pen = (x: number, y: number, colour: Rgba) => void;

/** A jagged crack running down from (x, y), 2 px wide with a lit lip. */
function crack(
  pen: Pen,
  x0: number,
  y0: number,
  steps: number,
  seed: number,
  branch: boolean,
): void {
  const pts: Array<[number, number]> = [];
  let x = x0;
  let y = y0;
  for (let i = 0; i < steps && y < WEAR_TILE_PX; i++) {
    pts.push([x, y]);
    const r = hash(seed, i);
    let dx = r < 0.3 ? -1 : r < 0.6 ? 1 : 0;
    if (Math.abs(x + dx - x0) > 4) dx = -dx;
    x += dx;
    y += 1;
  }
  for (const [cx, cy] of pts) {
    pen(cx, cy, DARK);
    pen(cx + 1, cy, DARK);
    pen(cx + 2, cy, LIP);
  }
  if (!branch || pts.length <= 5) return;
  const mid = pts[Math.floor(pts.length / 2)]!;
  let bx = mid[0];
  let by = mid[1];
  const sgn = hash(seed, 99) < 0.5 ? 1 : -1;
  const len = 4 + Math.floor(hash(seed, 98) * 3);
  for (let j = 0; j < len; j++) {
    bx += sgn;
    by += hash(seed, 50 + j) < 0.6 ? 1 : 0;
    pen(bx, by, DARK);
    pen(bx, by + 1, MID);
  }
}

/** A missing chunk: a dark hole with a lit lower lip. */
function chip(pen: Pen, x: number, y: number, w: number, h: number): void {
  for (let oy = 0; oy < h; oy++) {
    for (let ox = 0; ox < w - (oy % 2); ox++) pen(x + ox, y + oy, DARK);
  }
  for (let ox = 0; ox < w; ox++) pen(x + ox, y + h, LIP);
  pen(x - 1, y + 1, MID);
}

/** A short diagonal scratch. */
function scratch(pen: Pen, x: number, y: number, n: number): void {
  for (let j = 0; j < n; j++) {
    const yy = y + Math.floor(j / 2);
    pen(x + j, yy, MID);
    pen(x + j, yy + 1, LIP);
  }
}

/** Paint one 64 px tile of wear marks for `stage` at offset (ox, oy). */
export function paintWearTile(
  c: PixelCanvas,
  stage: WearMarkStage,
  seed: number,
  ox: number,
  oy: number,
): void {
  const pen: Pen = (x, y, colour) => put(c, x, y, colour, ox, oy);
  if (stage === 1) {
    crack(pen, 16 + Math.floor(hash(seed, 1) * 8), 4, 9, seed + 1, false);
    crack(pen, 40 + Math.floor(hash(seed, 2) * 8), 30, 7, seed + 2, false);
    scratch(pen, 24, 46, 5);
    scratch(pen, 44, 14, 4);
    return;
  }
  if (stage === 2) {
    crack(pen, 12 + Math.floor(hash(seed, 1) * 6), 0, 30, seed + 1, true);
    crack(pen, 40 + Math.floor(hash(seed, 2) * 6), 14, 26, seed + 2, true);
    chip(pen, 26, 44, 4, 3);
    chip(pen, 0, 30, 3, 2);
    return;
  }
  crack(pen, 8 + Math.floor(hash(seed, 1) * 4), 0, 60, seed + 1, true);
  crack(pen, 28 + Math.floor(hash(seed, 2) * 4), 0, 58, seed + 2, true);
  crack(pen, 46 + Math.floor(hash(seed, 3) * 4), 2, 50, seed + 3, true);
  chip(pen, 18, 40, 6, 4);
  chip(pen, 38, 22, 5, 4);
  chip(pen, 50, 48, 5, 3);
  // A broken bite out of the top edge.
  const nx = 20 + Math.floor(hash(seed, 4) * 14);
  for (let ox = 0; ox < 8; ox++) {
    const depth = 3 + ((ox * 7) % 4);
    for (let oy = 0; oy < depth; oy++) pen(nx + ox, oy, DARK);
    pen(nx + ox, depth, LIP);
  }
}

/**
 * Paint wear marks over every 64 px tile of a `width` x `height` frame area
 * whose top-left is (fx, fy) in the buffer. `seed` varies the marks per tile
 * and per structure.
 */
export function paintWearFrame(
  c: PixelCanvas,
  stage: WearMarkStage,
  seed: number,
  fx: number,
  fy: number,
  width: number,
  height: number,
): void {
  let n = 0;
  for (let ty = 0; ty < height; ty += WEAR_TILE_PX) {
    for (let tx = 0; tx < width; tx += WEAR_TILE_PX) {
      paintWearTile(c, stage, seed + n * 17, fx + tx, fy + ty);
      n++;
    }
  }
}
