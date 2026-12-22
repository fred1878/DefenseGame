import fs from 'node:fs';
import path from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';

// Build crisp, direction-true fire clips for the diagonal directions where the
// animation generator kept flattening the shot toward east/west. Every frame
// starts from the approved facing still. The body leans with the feet planted
// (wind-up toward the aim, kick back on release, settle), and a forward flash
// burst grows in the tier highlight color along the facing diagonal at the
// crossbow tip. The flash stays attached to the crossbow tip when the body
// leans. All pixels use the tier palette and hard alpha; build-8dir still
// applies the common silhouette fit and quantize pass.
//
// Frame plan (raw 1..8, raw 0 is the echo rest):
//   raw1  wind-up  +1 px toward aim, flash 1 px
//   raw2  wind-up  +1 px toward aim, flash 2 px
//   raw3  release  body at rest,      flash 4 px
//   raw4  recoil   -1 px back,        flash 3 px
//   raw5  recoil   -1 px back,        flash 2 px
//   raw6  settle   body at rest,      flash 1 px
//   raw7  rest
//   raw8  rest
const OUT_DIR = 'outputs/wall-sentry-final';
// Non-destructive: every run writes into a new round folder and never deletes
// or replaces existing raw frames. Set WALL_RAW_DIR to pick the target root.
const RAW_DIR = process.env.WALL_RAW_DIR
  || `outputs/wall-sentry-8dir-raw/rounds/synth-${new Date().toISOString().replace(/[:.]/g, '-')}`;

const DIRECTIONS = ['south', 'south-east', 'east', 'north-east', 'north', 'north-west', 'west', 'south-west'];
const SPECS = {
  'south-east': { dx: 1, dy: 1 },
  'north-east': { dx: 1, dy: -1 },
  'north-west': { dx: -1, dy: -1 },
  'south-west': { dx: -1, dy: 1 },
};
const HIGHLIGHT_HEX = { tier1: '#b0c6cc', tier2plus: '#fcfdfc' };

// Crossbow-tip anchors on the approved rotation stills.
const TARGETS = [
  { tier: 'tier1', dir: 'south-east', anchor: [21, 23] },
  { tier: 'tier1', dir: 'north-east', anchor: [21, 14] },
  { tier: 'tier1', dir: 'north-west', anchor: [11, 14] },
  { tier: 'tier1', dir: 'south-west', anchor: [10, 24] },
  { tier: 'tier2plus', dir: 'south-east', anchor: [22, 22] },
  { tier: 'tier2plus', dir: 'north-east', anchor: [23, 13] },
  { tier: 'tier2plus', dir: 'north-west', anchor: [9, 13] },
  { tier: 'tier2plus', dir: 'south-west', anchor: [8, 22] },
];

// Feet stay planted on the bottom 3 rows of the sprite; rows above lean.
const PLANTED_ROWS = 3;

// [lean toward aim (-1/0/+1), flash length in px]
const FRAME_PLAN = [
  [1, 1],
  [1, 2],
  [0, 4],
  [-1, 3],
  [-1, 2],
  [0, 1],
  [0, 0],
  [0, 0],
];

const hexToRgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

async function loadPixels(file) {
  const img = await loadImage(fs.readFileSync(file));
  if (img.width !== 32 || img.height !== 32) throw new Error(`${file}: expected 32x32`);
  const c = createCanvas(32, 32);
  const ctx = c.getContext('2d');
  ctx.drawImage(img, 0, 0);
  return ctx.getImageData(0, 0, 32, 32).data;
}

function toPng(data) {
  const c = createCanvas(32, 32);
  const ctx = c.getContext('2d');
  const id = ctx.createImageData(32, 32);
  id.data.set(data);
  ctx.putImageData(id, 0, 0);
  return c.toBuffer('image/png');
}

function putPixel(data, x, y, rgb) {
  const q = (y * 32 + x) * 4;
  data[q] = rgb[0]; data[q + 1] = rgb[1]; data[q + 2] = rgb[2]; data[q + 3] = 255;
}

// Lean the upper body horizontally while the bottom rows stay planted.
function lean(base, splitY, shift) {
  if (shift === 0) return new Uint8ClampedArray(base);
  const out = new Uint8ClampedArray(base);
  for (let y = 0; y < splitY; y++) {
    for (let x = 0; x < 32; x++) {
      const p = (y * 32 + x) * 4;
      out[p] = 0; out[p + 1] = 0; out[p + 2] = 0; out[p + 3] = 0;
    }
  }
  for (let y = 0; y < splitY; y++) {
    for (let x = 0; x < 32; x++) {
      const p = (y * 32 + x) * 4;
      if (base[p + 3] !== 255) continue;
      const nx = x + shift;
      if (nx < 0 || nx >= 32) throw new Error(`lean out of canvas at ${nx},${y}`);
      putPixel(out, nx, y, [base[p], base[p + 1], base[p + 2]]);
    }
  }
  return out;
}

// Flash burst: grows `len` px along the facing diagonal from the crossbow
// tip with side sparks, starting at the pixel next to the tip.
function withPulse(base, anchor, spec, len, highlight) {
  const out = new Uint8ClampedArray(base);
  if (len === 0) return out;
  const { dx, dy } = spec;
  const [px, py] = [-dy, dx]; // perpendicular unit step
  const [tx, ty] = anchor;
  const paint = (x, y) => {
    if (x < 0 || y < 0 || x >= 32 || y >= 32) throw new Error(`flash out of canvas at ${x},${y}`);
    if (base[(y * 32 + x) * 4 + 3] === 255) throw new Error(`flash overlaps sprite at ${x},${y}`);
    putPixel(out, x, y, highlight);
  };
  for (let k = 1; k <= len; k++) {
    paint(tx + k * dx, ty + k * dy);
    if (k <= len - 1) {
      paint(tx + k * dx + px, ty + k * dy + py);
      paint(tx + k * dx - px, ty + k * dy - py);
    }
  }
  return out;
}

function writeRawClip(tier, dir, rawFrames, meta) {
  const clipDir = path.join(RAW_DIR, tier, dir, 'fire');
  if (fs.existsSync(clipDir)) throw new Error(`refusing to overwrite: ${clipDir} already exists`);
  fs.mkdirSync(clipDir, { recursive: true });
  rawFrames.forEach((d, i) => fs.writeFileSync(path.join(clipDir, `frame_${String(i).padStart(2, '0')}.png`), toPng(d)));
  fs.writeFileSync(path.join(clipDir, 'done.json'), JSON.stringify({
    tier, dir, clip: 'fire', source: 'synthetic-directional', aimLocked: true, frames: 9, ...meta,
  }, null, 2));
}

for (const { tier, dir, anchor } of TARGETS) {
  const spec = SPECS[dir];
  const highlight = hexToRgb(HIGHLIGHT_HEX[tier]);
  const idx = DIRECTIONS.indexOf(dir);
  const baseFile = path.join(OUT_DIR, tier, 'rotations', `${String(idx).padStart(2, '0')}_${dir}.png`);
  const base = await loadPixels(baseFile);
  let maxY = -1;
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) if (base[(y * 32 + x) * 4 + 3] === 255) maxY = y;
  const splitY = maxY - PLANTED_ROWS + 1;
  const [ax, ay] = anchor;
  if (base[(ay * 32 + ax) * 4 + 3] !== 255) throw new Error(`${tier}/${dir}: anchor (${ax},${ay}) is not on the sprite`);

  const rawFrames = [base];
  for (const [leanSign, len] of FRAME_PLAN) {
    const shift = leanSign * spec.dx;
    const frame = lean(base, splitY, shift);
    // The tip moves with the upper body; keep the flash at the tip.
    const tip = [ax + (ay < splitY ? shift : 0), ay];
    if (frame[(tip[1] * 32 + tip[0]) * 4 + 3] !== 255) throw new Error(`${tier}/${dir}: tip (${tip.join(',')}) is not on the leaned sprite`);
    rawFrames.push(withPulse(frame, tip, spec, len, highlight));
  }
  writeRawClip(tier, dir, rawFrames, {
    mode: 'planted-lean-pulse',
    aim: [spec.dx, spec.dy],
    splitY,
    flashAnchor: anchor,
  });
  console.log(`${tier}/${dir}: synthetic fire (planted lean + diagonal flash), splitY=${splitY}, anchor=(${anchor.join(',')}), dir=(${spec.dx},${spec.dy})`);
}
console.log(`raw root: ${RAW_DIR}`);
console.log('ALL DONE');
