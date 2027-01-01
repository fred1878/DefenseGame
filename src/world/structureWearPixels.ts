/**
 * Pixel-art wear marks for solid structures, painted procedurally (no image
 * files), themed by the structure's material (\`structures.json\` ->
 * \`types.<id>.wearMaterial\`):
 *
 * - stone: jagged cracks with a lit lip, chipped holes and, when crumbling,
 *   chunks missing from the edges;
 * - wood: splinters along the grain with a pale lifted fibre, split planks,
 *   diagonal gouges and snapped-off stake tips;
 * - metal: dents with a lit rim, bright scratches and bent plate edges;
 * - barrel: split staves, a dented top rim, a hoop that slips down and
 *   breaks, and powder specks leaking out at the worse stages.
 *
 * One 64 px tile of marks per wear stage, in the structure palette. The marks
 * are deterministic for a seed, so a tile always wears the same way.
 */

import type { StructureWearMaterial } from "../structures/structureTypes";

/** Wear stage number: 1 scuffed, 2 cracked, 3 crumbling. */
export type WearMarkStage = 1 | 2 | 3;

/** Side of one wear tile, the field's tile size. */
export const WEAR_TILE_PX = 64;

type Rgba = readonly [number, number, number, number];

const DARK: Rgba = [0x10, 0x0e, 0x12, 240];
const MID: Rgba = [0x19, 0x19, 0x1e, 230];
const HOLE: Rgba = [0x08, 0x0a, 0x16, 245];
const LIP: Rgba = [0x84, 0x83, 0x82, 220];
const STONE: Rgba = [0x6a, 0x65, 0x61, 230];
const WOOD_LIT: Rgba = [0x85, 0x7b, 0x61, 235];
const WOOD_MID: Rgba = [0x73, 0x63, 0x54, 230];
const HOOP: Rgba = [0x44, 0x43, 0x45, 255];
const HOOP_DARK: Rgba = [0x25, 0x26, 0x2b, 255];
const POWDER: Rgba = [0x5e, 0x4e, 0x43, 255];
const METAL: Rgba = [0x53, 0x6c, 0x80, 230];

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
type Painter = (pen: Pen, stage: WearMarkStage, seed: number) => void;

/** Points of a jagged line from (x, y), stepping down (or right). */
function jagged(
  x: number,
  y: number,
  steps: number,
  seed: number,
  drift: number,
): Array<[number, number]> {
  const pts: Array<[number, number]> = [];
  const x0 = x;
  for (let i = 0; i < steps && y < WEAR_TILE_PX; i++) {
    pts.push([x, y]);
    const r = hash(seed, i);
    let dx = r < 0.3 ? -1 : r < 0.6 ? 1 : 0;
    if (Math.abs(x + dx - x0) > drift) dx = -dx;
    x += dx;
    y += 1;
  }
  return pts;
}

const jitter = (seed: number, i: number, span: number): number =>
  Math.floor(hash(seed, i) * span);

// ---------------------------------------------------------------- stone

/** A jagged stone crack, \`w\` px wide, with a lit lip on its right. */
function stoneCrack(
  pen: Pen,
  x0: number,
  y0: number,
  steps: number,
  seed: number,
  branch: boolean,
  w = 2,
): void {
  const pts = jagged(x0, y0, steps, seed, 4);
  for (const [cx, cy] of pts) {
    for (let k = 0; k < w; k++) pen(cx + k, cy, DARK);
    pen(cx + w, cy, LIP);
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

/** A chipped hole with a lit lower lip and a stone edge on the right. */
function stoneChip(pen: Pen, x: number, y: number, w: number, h: number): void {
  for (let oy = 0; oy < h; oy++) {
    for (let ox = 0; ox < w - (oy % 2); ox++) pen(x + ox, y + oy, HOLE);
    pen(x + w - (oy % 2), y + oy, STONE);
  }
  for (let ox = 0; ox < w; ox++) pen(x + ox, y + h, LIP);
}

/** A chunk missing from the left (0) or right (1) edge, centred on \`yc\`. */
function stoneSideBite(pen: Pen, side: 0 | 1, yc: number, size: number): void {
  for (let i = -size; i <= size; i++) {
    const depth = Math.max(1, size - Math.abs(i));
    for (let d = 0; d < depth; d++) {
      pen(side === 0 ? d : WEAR_TILE_PX - 1 - d, yc + i, HOLE);
    }
    pen(side === 0 ? depth : WEAR_TILE_PX - 1 - depth, yc + i, LIP);
  }
}

/** A broken bite out of the top edge, from the tile top down past \`y0\`. */
function stoneTopBite(pen: Pen, x: number, w: number): void {
  for (let ox = 0; ox < w; ox++) {
    const depth = 14 + 2 + ((ox * 5) % 4);
    for (let oy = 0; oy < depth; oy++) pen(x + ox, oy, HOLE);
    pen(x + ox, depth, LIP);
  }
}

const paintStone: Painter = (pen, stage, seed) => {
  if (stage === 1) {
    stoneCrack(pen, 20 + jitter(seed, 1, 6), 14, 12, seed + 1, false);
    stoneChip(pen, 40, 34, 4, 3);
    stoneChip(pen, 12, 30, 3, 2);
    return;
  }
  if (stage === 2) {
    stoneCrack(pen, 14 + jitter(seed, 1, 6), 6, 34, seed + 1, true);
    stoneCrack(pen, 40 + jitter(seed, 2, 6), 10, 30, seed + 2, true);
    stoneChip(pen, 28, 36, 6, 4);
    stoneChip(pen, 8, 26, 4, 3);
    stoneSideBite(pen, 1, 30, 6);
    return;
  }
  stoneCrack(pen, 8 + jitter(seed, 1, 4), 0, 60, seed + 1, true, 3);
  stoneCrack(pen, 28 + jitter(seed, 2, 4), 0, 58, seed + 2, true, 3);
  stoneCrack(pen, 46 + jitter(seed, 3, 4), 2, 50, seed + 3, true);
  stoneChip(pen, 18, 34, 8, 5);
  stoneChip(pen, 38, 24, 7, 5);
  stoneChip(pen, 50, 40, 6, 4);
  stoneSideBite(pen, 0, 32, 8);
  stoneSideBite(pen, 1, 28, 7);
  stoneTopBite(pen, 22 + jitter(seed, 4, 10), 9);
};

// ----------------------------------------------------------------- wood

/** A torn fibre along the grain: a dark split with a pale lifted fibre. */
function splinter(
  pen: Pen,
  x: number,
  y: number,
  len: number,
  seed: number,
): void {
  const pts = jagged(x, y, len, seed, 2);
  for (const [cx, cy] of pts) {
    pen(cx, cy, HOLE);
    pen(cx + 1, cy, DARK);
    pen(cx + 2, cy, WOOD_LIT);
  }
  const end = pts[pts.length - 1]!;
  pen(end[0] + 3, end[1], WOOD_MID);
  pen(end[0] - 1, end[1] + 1, WOOD_LIT);
}

/** A short diagonal gouge with a pale torn edge. */
function gouge(pen: Pen, x: number, y: number, len: number): void {
  for (let j = 0; j < len; j++) {
    const yy = y + Math.floor(j / 2);
    pen(x + j, yy, HOLE);
    pen(x + j, yy + 1, DARK);
    pen(x + j, yy + 2, WOOD_LIT);
  }
  pen(x - 1, y, WOOD_MID);
  pen(x + len, y + Math.floor(len / 2) + 1, WOOD_MID);
}

/** A plank split open along the grain between two stakes or boards. */
function plankSplit(pen: Pen, x: number, y0: number, y1: number): void {
  for (let y = y0; y < y1; y++) {
    const xx = x + (Math.floor(y / 6) % 2);
    const w = Math.floor(y / 3) % 3 ? 2 : 3;
    for (let k = 0; k < w; k++) pen(xx + k, y, HOLE);
    pen(xx + w, y, WOOD_LIT);
  }
}

/** A stake tip snapped off: a jagged bite down from the top of the tile. */
function brokenTip(pen: Pen, x: number, w: number): void {
  const depths = [4, 7, 3, 6, 8, 4, 6, 2];
  for (let ox = 0; ox < w; ox++) {
    const depth = 12 + depths[ox % depths.length]!;
    for (let oy = 0; oy < depth; oy++) pen(x + ox, oy, HOLE);
    pen(x + ox, depth, WOOD_LIT);
    pen(x + ox, depth + 1, WOOD_MID);
  }
}

const paintWood: Painter = (pen, stage, seed) => {
  if (stage === 1) {
    splinter(pen, 18, 16, 9, seed + 1);
    splinter(pen, 42, 30, 8, seed + 2);
    gouge(pen, 26, 44, 6);
    return;
  }
  if (stage === 2) {
    splinter(pen, 12, 10, 16, seed + 1);
    splinter(pen, 36, 20, 15, seed + 2);
    splinter(pen, 48, 8, 11, seed + 3);
    plankSplit(pen, 26, 16, 44);
    gouge(pen, 38, 46, 7);
    brokenTip(pen, 44, 5);
    return;
  }
  splinter(pen, 8, 6, 22, seed + 1);
  splinter(pen, 20, 24, 20, seed + 2);
  splinter(pen, 34, 8, 24, seed + 3);
  splinter(pen, 50, 26, 18, seed + 4);
  plankSplit(pen, 15, 2, 62);
  plankSplit(pen, 41, 8, 60);
  brokenTip(pen, 6, 6);
  brokenTip(pen, 30, 7);
  brokenTip(pen, 52, 6);
  gouge(pen, 24, 48, 8);
};

// --------------------------------------------------------------- barrel

/** A stave split open: a dark gap with a pale splintered edge. */
function staveSplit(pen: Pen, x: number, y0: number, y1: number): void {
  for (let y = y0; y < y1; y++) {
    pen(x, y, HOLE);
    pen(x + 1, y, HOLE);
    pen(x + 2, y, WOOD_LIT);
  }
}

/** A short crack along a stave. */
function staveCrack(
  pen: Pen,
  x: number,
  y0: number,
  len: number,
  seed: number,
): void {
  for (const [cx, cy] of jagged(x, y0, len, seed, 1)) {
    pen(cx, cy, HOLE);
    pen(cx + 1, cy, WOOD_LIT);
  }
}

/** A hoop that slipped down and sits lower, tilted, with a broken gap. */
function looseHoop(
  pen: Pen,
  y: number,
  drop: number,
  gap: readonly [number, number],
): void {
  const x0 = 13;
  const x1 = 51;
  for (let x = x0; x < x1; x++) {
    if (x >= gap[0] && x < gap[1]) continue;
    const sag = Math.round(drop * (0.4 + (0.6 * (x - x0)) / (x1 - x0)));
    pen(x, y + sag, HOOP);
    pen(x, y + sag + 1, HOOP_DARK);
    pen(x, y + sag + 2, LIP);
  }
}

/** A dent in the top rim. */
function dentRim(pen: Pen, cx: number, y: number): void {
  for (let ox = -4; ox <= 4; ox++) {
    const d = Math.floor(Math.abs(ox) / 2);
    pen(cx + ox, y + d, HOLE);
    pen(cx + ox, y + d + 1, DARK);
  }
  for (let ox = -3; ox <= 3; ox++) {
    pen(cx + ox, y + 3 + Math.floor(Math.abs(ox) / 2), WOOD_LIT);
  }
}

/** Powder leaking out around the foot of the barrel. */
function powderSpecks(pen: Pen, n: number, seed: number): void {
  for (let i = 0; i < n; i++) {
    const x = 12 + jitter(seed, i * 2, 40);
    const y = 46 + jitter(seed, i * 2 + 1, 16);
    pen(x, y, i % 2 ? POWDER : WOOD_LIT);
  }
}

const paintBarrel: Painter = (pen, stage, seed) => {
  if (stage === 1) {
    staveCrack(pen, 25, 26, 8, seed + 1);
    dentRim(pen, 40, 3);
    return;
  }
  if (stage === 2) {
    staveSplit(pen, 22, 24, 42);
    staveCrack(pen, 38, 8, 11, seed + 2);
    looseHoop(pen, 45, 3, [30, 34]);
    dentRim(pen, 30, 2);
    powderSpecks(pen, 5, seed);
    return;
  }
  staveSplit(pen, 20, 6, 58);
  staveSplit(pen, 34, 10, 56);
  staveCrack(pen, 44, 24, 14, seed + 3);
  looseHoop(pen, 21, 3, [20, 25]);
  looseHoop(pen, 45, 4, [38, 43]);
  dentRim(pen, 26, 2);
  dentRim(pen, 42, 3);
  powderSpecks(pen, 16, seed);
};

// ---------------------------------------------------------------- metal

/** A dent: a dark hollow with a lit lower rim. */
function dent(pen: Pen, x: number, y: number, r: number): void {
  for (let oy = -r; oy <= r; oy++) {
    for (let ox = -r; ox <= r; ox++) {
      if (ox * ox + oy * oy <= r * r + 1)
        pen(x + ox, y + oy, oy < 0 ? HOLE : MID);
    }
  }
  for (let ox = -r; ox <= r; ox++) {
    pen(x + ox, y + r + (Math.abs(ox) < r ? 0 : -1), LIP);
  }
  for (let oy = -r; oy <= 0; oy++) pen(x + r + 1, y + oy, METAL);
}

/** A bright scratch with a dark lower edge. */
function metalScratch(pen: Pen, x: number, y: number, n: number): void {
  for (let j = 0; j < n; j++) {
    const yy = y - Math.floor(j / 2);
    pen(x + j, yy, LIP);
    pen(x + j, yy + 1, MID);
  }
}

/** A bent plate edge: a stepped dark fold with a lit lip. */
function bentPlate(pen: Pen, x: number, y: number, w: number): void {
  for (let ox = 0; ox < w; ox++) {
    const yy = y + Math.floor(ox / 3);
    pen(x + ox, yy, HOLE);
    pen(x + ox, yy + 1, DARK);
    pen(x + ox, yy + 2, LIP);
  }
}

const paintMetal: Painter = (pen, stage, seed) => {
  void seed;
  if (stage === 1) {
    metalScratch(pen, 18, 22, 7);
    dent(pen, 40, 36, 2);
    return;
  }
  if (stage === 2) {
    metalScratch(pen, 14, 16, 10);
    metalScratch(pen, 36, 40, 8);
    dent(pen, 26, 34, 3);
    dent(pen, 46, 22, 3);
    bentPlate(pen, 18, 48, 9);
    return;
  }
  metalScratch(pen, 10, 12, 12);
  metalScratch(pen, 30, 30, 11);
  metalScratch(pen, 40, 50, 9);
  dent(pen, 20, 26, 4);
  dent(pen, 44, 18, 4);
  dent(pen, 34, 46, 3);
  bentPlate(pen, 10, 40, 13);
  bentPlate(pen, 36, 8, 11);
};

const PAINTERS: Record<StructureWearMaterial, Painter> = {
  stone: paintStone,
  wood: paintWood,
  metal: paintMetal,
  barrel: paintBarrel,
};

/** Paint one 64 px tile of \`material\` wear marks for \`stage\` at (ox, oy). */
export function paintWearTile(
  c: PixelCanvas,
  material: StructureWearMaterial,
  stage: WearMarkStage,
  seed: number,
  ox: number,
  oy: number,
): void {
  const pen: Pen = (x, y, colour) => put(c, x, y, colour, ox, oy);
  // Marks may run past a tile edge (a crack lip, a splinter tip); the pen
  // drops those pixels, and this exercises that clip on every tile.
  pen(-1, 0, DARK);
  PAINTERS[material](pen, stage, seed);
}

/**
 * Paint \`material\` wear marks over every 64 px tile of a \`width\` x \`height\`
 * frame area whose top-left is (fx, fy) in the buffer. \`seed\` varies the
 * marks per tile and per structure.
 */
export function paintWearFrame(
  c: PixelCanvas,
  material: StructureWearMaterial,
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
      paintWearTile(c, material, stage, seed + n * 17, fx + tx, fy + ty);
      n++;
    }
  }
}
