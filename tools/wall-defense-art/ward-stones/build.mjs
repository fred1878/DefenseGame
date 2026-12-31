import fs from 'node:fs';
import path from 'node:path';
import { createCanvas, loadImage, GlobalFonts } from '@napi-rs/canvas';
import { CELL, BG_A, BG_B, encodeGif, buildFrame } from '../wall-sentry-fix/gif-lib.mjs';

GlobalFonts.registerFromPath('public/fonts/pixelify-sans/PixelifySans-Variable.ttf', 'Pixelify Sans');

// Build the Ward Stones strips from the PixelLab raw clips.
//  - South and north directions only; both wall wings share these clips.
//  - Idle: 4 frames loop at 3 fps (raw idle 1..4).
//  - Proc: 5 frames one-shot at 14 fps (raw proc 2..5, then the base rest pose).
//  - PixelLab only generates even frame counts, so the proc clip asks for 6
//    raw frames. The build skips the near-rest frame 1 and keeps frames 2..5
//    (glyph brightens, glyph flash, sparks burst, sparks fade) plus the rest
//    base.
//  - Every frame: 32x32, hard alpha, <=12 opaque colors, <=24x24 silhouette,
//    and one shared placement per direction across idle and proc.
const OUT_DIR = 'outputs/ward-stones';
const RAW_DIR = path.join(OUT_DIR, 'raw');
const FINAL_DIR = path.join(OUT_DIR, 'final');
const PREVIEW_DIR = path.join(OUT_DIR, 'preview');
const PUBLIC_DIR = 'public/assets/sprites/ward_stones';
const SIZE = 32;
const MAX_SILHOUETTE = 24;
const MAX_COLORS = 12;
const ALPHA_THRESHOLD = 128;
const IDLE_FRAMES = 4;
const PROC_FRAMES = 5;
const PROC_RAW_FRAMES = 6;

const DIRECTIONS = [
  { dir: 'south', label: 'South (faces down into the field)' },
  { dir: 'north', label: 'North (faces up into the field)' },
];

// Night wall base + the spec's Ward Stones accent ramp.
const PALETTE_HEX = [
  '#0c0907', // outline
  '#14100c', // stone shadow
  '#2a1a12', // dark iron
  '#4a483d', // stone mid
  '#777365', // stone lit
  '#a39c86', // stone edge
  '#8a8f96', // steel
  '#1b2026', // deep slate shadow
  '#39434c', // slate
  '#5a6873', // slate lit
  '#a8dceb', // cyan edge
  '#d3f4ff', // glyph
];
const PALETTE = PALETTE_HEX.map((h) => [
  parseInt(h.slice(1, 3), 16),
  parseInt(h.slice(3, 5), 16),
  parseInt(h.slice(5, 7), 16),
]);
if (PALETTE.length > MAX_COLORS) throw new Error(`palette has ${PALETTE.length} colors`);

async function loadPixels(file) {
  const img = await loadImage(file);
  if (img.width !== img.height || img.width < SIZE) {
    throw new Error(`${file}: expected a square image at least ${SIZE}px, got ${img.width}x${img.height}`);
  }
  if (img.width === SIZE) {
    const c = createCanvas(SIZE, SIZE);
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0);
    return ctx.getImageData(0, 0, SIZE, SIZE).data;
  }
  // PixelLab raw clips are 64x64. Downsample each 2x2 block to one 32x32
  // pixel: require half coverage, then use the most common opaque color.
  const W = img.width;
  const c = createCanvas(W, W);
  const ctx = c.getContext('2d');
  ctx.drawImage(img, 0, 0);
  const raw = ctx.getImageData(0, 0, W, W).data;
  const out = new Uint8ClampedArray(SIZE * SIZE * 4);
  for (let ty = 0; ty < SIZE; ty++) {
    const y0 = (ty * W) / SIZE;
    const y1 = ((ty + 1) * W) / SIZE;
    for (let tx = 0; tx < SIZE; tx++) {
      const x0 = (tx * W) / SIZE;
      const x1 = ((tx + 1) * W) / SIZE;
      const counts = new Map();
      let total = 0;
      let opaque = 0;
      for (let sy = Math.floor(y0); sy < Math.ceil(y1); sy++) {
        for (let sx = Math.floor(x0); sx < Math.ceil(x1); sx++) {
          if (sx < 0 || sy < 0 || sx >= W || sy >= W) continue;
          total++;
          const p = (sy * W + sx) * 4;
          if (raw[p + 3] < ALPHA_THRESHOLD) continue;
          opaque++;
          const key = `${raw[p]},${raw[p + 1]},${raw[p + 2]}`;
          counts.set(key, (counts.get(key) || 0) + 1);
        }
      }
      if (!total || opaque / total < 0.5) continue;
      let bestKey = null;
      let bestCount = 0;
      for (const [key, count] of counts) {
        if (count > bestCount) {
          bestCount = count;
          bestKey = key;
        }
      }
      const [r, g, b] = bestKey.split(',').map(Number);
      const q = (ty * SIZE + tx) * 4;
      out[q] = r;
      out[q + 1] = g;
      out[q + 2] = b;
      out[q + 3] = 255;
    }
  }
  return out;
}

function harden(data) {
  const out = new Uint8ClampedArray(data.length);
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < ALPHA_THRESHOLD) continue;
    out[i] = data[i];
    out[i + 1] = data[i + 1];
    out[i + 2] = data[i + 2];
    out[i + 3] = 255;
  }
  return out;
}

function pixelDiff(a, b) {
  let n = 0;
  for (let i = 0; i < a.length; i += 4) {
    const aa = a[i + 3] === 255;
    const ba = b[i + 3] === 255;
    if (!aa && !ba) continue;
    if (aa !== ba) {
      n++;
      continue;
    }
    if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 24) n++;
  }
  return n;
}

function shiftFrame(data, dx, dy) {
  if (dx === 0 && dy === 0) return new Uint8ClampedArray(data);
  const out = new Uint8ClampedArray(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= SIZE || ny >= SIZE) continue;
      const p = (y * SIZE + x) * 4;
      if (data[p + 3] !== 255) continue;
      const q = (ny * SIZE + nx) * 4;
      out[q] = data[p];
      out[q + 1] = data[p + 1];
      out[q + 2] = data[p + 2];
      out[q + 3] = 255;
    }
  }
  return out;
}

// PixelLab idle frames can drift by a pixel. Align idle frames to the base still.
function alignToBase(data, base) {
  let best = { diff: Infinity, dx: 0, dy: 0 };
  for (let dy = -3; dy <= 3; dy++) {
    for (let dx = -3; dx <= 3; dx++) {
      const d = pixelDiff(shiftFrame(data, dx, dy), base);
      if (d < best.diff) best = { diff: d, dx, dy };
    }
  }
  return { data: shiftFrame(data, best.dx, best.dy), dx: best.dx, dy: best.dy, diff: best.diff };
}

function bboxOf(data) {
  let minX = SIZE;
  let maxX = -1;
  let minY = SIZE;
  let maxY = -1;
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      if (data[(y * SIZE + x) * 4 + 3] === 255) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) throw new Error('empty frame');
  return { minX, maxX, minY, maxY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

function crop(src, x0, y0, w, h) {
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = ((y0 + y) * SIZE + (x0 + x)) * 4;
      if (src[p + 3] !== 255) continue;
      const q = (y * w + x) * 4;
      out[q] = src[p];
      out[q + 1] = src[p + 1];
      out[q + 2] = src[p + 2];
      out[q + 3] = 255;
    }
  }
  return out;
}

function resampleCoverage(src, x0, y0, w, h, tw, th) {
  const out = new Uint8ClampedArray(tw * th * 4);
  for (let ty = 0; ty < th; ty++) {
    for (let tx = 0; tx < tw; tx++) {
      const fx0 = (tx * w) / tw;
      const fx1 = ((tx + 1) * w) / tw;
      const fy0 = (ty * h) / th;
      const fy1 = ((ty + 1) * h) / th;
      let covered = 0;
      let bestOverlap = 0;
      let best = null;
      for (let sy = Math.floor(fy0); sy < Math.ceil(fy1); sy++) {
        if (sy < 0 || sy >= h) continue;
        const oy = Math.min(fy1, sy + 1) - Math.max(fy0, sy);
        if (oy <= 0) continue;
        for (let sx = Math.floor(fx0); sx < Math.ceil(fx1); sx++) {
          if (sx < 0 || sx >= w) continue;
          const ox = Math.min(fx1, sx + 1) - Math.max(fx0, sx);
          if (ox <= 0) continue;
          const p = ((y0 + sy) * SIZE + (x0 + sx)) * 4;
          if (src[p + 3] !== 255) continue;
          const area = ox * oy;
          covered += area;
          if (area > bestOverlap) {
            bestOverlap = area;
            best = [src[p], src[p + 1], src[p + 2]];
          }
        }
      }
      const total = (fx1 - fx0) * (fy1 - fy0);
      if (best && covered / total >= 0.5) {
        const q = (ty * tw + tx) * 4;
        out[q] = best[0];
        out[q + 1] = best[1];
        out[q + 2] = best[2];
        out[q + 3] = 255;
      }
    }
  }
  return out;
}

function transformFrame(data, union, tw, th, scale) {
  const sprite =
    scale === 1
      ? crop(data, union.minX, union.minY, union.w, union.h)
      : resampleCoverage(data, union.minX, union.minY, union.w, union.h, tw, th);
  const out = new Uint8ClampedArray(SIZE * SIZE * 4);
  const ox = Math.floor((SIZE - tw) / 2);
  const oy = Math.floor((SIZE - th) / 2);
  for (let y = 0; y < th; y++) {
    for (let x = 0; x < tw; x++) {
      const p = (y * tw + x) * 4;
      if (sprite[p + 3] !== 255) continue;
      const q = ((oy + y) * SIZE + (ox + x)) * 4;
      out[q] = sprite[p];
      out[q + 1] = sprite[p + 1];
      out[q + 2] = sprite[p + 2];
      out[q + 3] = 255;
    }
  }
  return out;
}

function nearestColor(r, g, b) {
  let best = PALETTE[0];
  let bd = Infinity;
  for (const c of PALETTE) {
    const d = (c[0] - r) ** 2 + (c[1] - g) ** 2 + (c[2] - b) ** 2;
    if (d < bd) {
      bd = d;
      best = c;
    }
  }
  return best;
}

function quantize(data) {
  const out = new Uint8ClampedArray(data.length);
  const used = new Set();
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] !== 255) continue;
    const c = nearestColor(data[i], data[i + 1], data[i + 2]);
    used.add(`${c[0]},${c[1]},${c[2]}`);
    out[i] = c[0];
    out[i + 1] = c[1];
    out[i + 2] = c[2];
    out[i + 3] = 255;
  }
  return { data: out, colors: used.size };
}

function countColors(data) {
  const s = new Set();
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 255) s.add(`${data[i]},${data[i + 1]},${data[i + 2]}`);
  }
  return s.size;
}

function assertFrame(data, label) {
  const colors = countColors(data);
  const bb = bboxOf(data);
  if (colors > MAX_COLORS) throw new Error(`${label}: ${colors} colors > ${MAX_COLORS}`);
  if (bb.w > MAX_SILHOUETTE || bb.h > MAX_SILHOUETTE) throw new Error(`${label}: bbox ${bb.w}x${bb.h}`);
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] !== 0 && data[i] !== 255) throw new Error(`${label}: soft alpha`);
  }
  return { colors, bbox: bb };
}

function toPng(data) {
  const c = createCanvas(SIZE, SIZE);
  const ctx = c.getContext('2d');
  const id = ctx.createImageData(SIZE, SIZE);
  id.data.set(data);
  ctx.putImageData(id, 0, 0);
  return c.toBuffer('image/png');
}

async function writeStrip(frames, file) {
  const c = createCanvas(SIZE * frames.length, SIZE);
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  for (let i = 0; i < frames.length; i++) {
    ctx.drawImage(await loadImage(toPng(frames[i])), i * SIZE, 0);
  }
  fs.writeFileSync(file, c.toBuffer('image/png'));
}

async function buildSheet(rows, outFile) {
  const scale = 4;
  const S = SIZE * scale;
  const gap = 6;
  const labelW = 190;
  const top = 40;
  const cols = Math.max(...rows.map((r) => r.frames.length));
  const probe = createCanvas(8, 8).getContext('2d');
  probe.font = '18px "Pixelify Sans"';
  const title = 'Ward Stones — idle 4f @ 3 fps loop · proc 5f @ 14 fps one-shot';
  const titleW = Math.ceil(probe.measureText(title).width) + 20;
  const width = Math.max(labelW + cols * (S + gap) + gap, titleW);
  const height = top + rows.length * (S + gap) + gap;
  const c = createCanvas(width, height);
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = '#2a2720';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#e6dfcf';
  ctx.font = '18px "Pixelify Sans"';
  ctx.fillText(title, 10, 26);
  for (let r = 0; r < rows.length; r++) {
    const y = top + r * (S + gap);
    ctx.fillStyle = '#cfc6b2';
    ctx.font = '16px "Pixelify Sans"';
    ctx.fillText(rows[r].label, 10, y + S / 2);
    ctx.fillStyle = '#a69d8b';
    ctx.font = '12px "Pixelify Sans"';
    ctx.fillText(rows[r].sub, 10, y + S / 2 + 20);
    for (let i = 0; i < rows[r].frames.length; i++) {
      const img = await loadImage(toPng(rows[r].frames[i]));
      ctx.drawImage(img, labelW + i * (S + gap), y, S, S);
    }
  }
  fs.writeFileSync(outFile, c.toBuffer('image/png'));
}

async function writeGif(name, frames, delaysCs) {
  const colorIndex = new Map();
  const palette = [];
  const idxFor = (rgb) => {
    let idx = colorIndex.get(rgb);
    if (idx === undefined) {
      idx = palette.length;
      palette.push([(rgb >> 16) & 0xff, (rgb >> 8) & 0xff, rgb & 0xff]);
      colorIndex.set(rgb, idx);
    }
    return idx;
  };
  const smallFrames = frames.map(buildFrame);
  idxFor((BG_A[0] << 16) | (BG_A[1] << 8) | BG_A[2]);
  idxFor((BG_B[0] << 16) | (BG_B[1] << 8) | BG_B[2]);
  for (const small of smallFrames) for (const rgb of small) idxFor(rgb);
  if (palette.length > 256) throw new Error(`${name}: palette too large (${palette.length})`);
  const gifFrames = smallFrames.map((small) => {
    const indices = new Uint8Array(CELL * CELL);
    for (let y = 0; y < CELL; y++) {
      const sy = y >> 3;
      for (let x = 0; x < CELL; x++) {
        indices[y * CELL + x] = colorIndex.get(small[sy * 32 + (x >> 3)]);
      }
    }
    return indices;
  });
  const buf = encodeGif({ frames: gifFrames, palette, delaysCs });
  fs.writeFileSync(path.join(PREVIEW_DIR, name), buf);
  console.log(`${name}: ${frames.length} frames, ${palette.length} colors, ${(buf.length / 1024).toFixed(1)} KB`);
}

function loadRaw(dir, clip) {
  const clipDir = path.join(RAW_DIR, dir, clip);
  const metaFile = path.join(clipDir, 'done.json');
  const meta = fs.existsSync(metaFile) ? JSON.parse(fs.readFileSync(metaFile, 'utf8')) : {};
  const files = fs.existsSync(clipDir)
    ? fs.readdirSync(clipDir).filter((f) => f.endsWith('.png')).sort()
    : [];
  return { files, meta };
}

async function loadRawFrames(dir, clip, baseRaw) {
  const { files, meta } = loadRaw(dir, clip);
  const frames = [];
  for (const raw of files) {
    const data = harden(await loadPixels(path.join(RAW_DIR, dir, clip, raw)));
    frames.push({ data, raw, diffToBase: pixelDiff(data, baseRaw) });
  }
  return { frames, meta, files };
}

function stripEcho(frames, expectedGenerated, label, baseRaw) {
  if (frames.length === 0) throw new Error(`${label}: no raw frames`);
  const nearBase = pixelDiff(frames[0].data, baseRaw) <= 24;
  const hasEcho = frames.length > expectedGenerated || nearBase;
  if (!hasEcho) return frames;
  if (frames.length < expectedGenerated + 1) {
    throw new Error(`${label}: echo detected but only ${frames.length} raw frames`);
  }
  console.log(`${label}: dropping echo frame ${frames[0].raw} (diff ${frames[0].diffToBase})`);
  return frames.slice(1);
}

const manifest = {
  generatedBy: 'outputs/ward-stones/gen.mjs',
  processedBy: 'outputs/ward-stones/build.mjs',
  directions: ['south', 'north'],
  wings: 'Shared clips for both wall wings',
  clips: {
    idle: { frames: IDLE_FRAMES, fps: 3, loop: true },
    proc: { frames: PROC_FRAMES, fps: 14, loop: false },
  },
  frameSize: SIZE,
  maxOpaqueColors: MAX_COLORS,
  maxSilhouette: MAX_SILHOUETTE,
  palette: PALETTE_HEX,
  directionsData: {},
};

fs.mkdirSync(FINAL_DIR, { recursive: true });
fs.mkdirSync(PREVIEW_DIR, { recursive: true });
fs.mkdirSync(PUBLIC_DIR, { recursive: true });

const sheetRows = [];
for (const { dir, label } of DIRECTIONS) {
  const baseRaw = harden(await loadPixels(path.join(RAW_DIR, dir, 'base.png')));
  const idleLoaded = await loadRawFrames(dir, 'idle', baseRaw);
  const procLoaded = await loadRawFrames(dir, 'proc', baseRaw);
  if (idleLoaded.frames.length < IDLE_FRAMES + 1) {
    throw new Error(`${dir}/idle: expected echo + ${IDLE_FRAMES} frames, got ${idleLoaded.frames.length}`);
  }
  if (procLoaded.frames.length < PROC_RAW_FRAMES + 1) {
    throw new Error(`${dir}/proc: expected echo + ${PROC_RAW_FRAMES} frames, got ${procLoaded.frames.length}`);
  }

  const idleGenerated = stripEcho(idleLoaded.frames, IDLE_FRAMES, `${dir}/idle`, baseRaw);
  const procGenerated = stripEcho(procLoaded.frames, PROC_RAW_FRAMES, `${dir}/proc`, baseRaw);
  if (idleGenerated.length < IDLE_FRAMES) throw new Error(`${dir}/idle: need ${IDLE_FRAMES} frames, got ${idleGenerated.length}`);
  if (procGenerated.length < PROC_FRAMES - 1) {
    throw new Error(`${dir}/proc: need ${PROC_FRAMES - 1} action frames, got ${procGenerated.length}`);
  }

  // Idle uses generated frames 1..4, aligned to the base so the stone stays planted.
  const idleRaw = idleGenerated.slice(0, IDLE_FRAMES).map((f) => {
    const aligned = alignToBase(f.data, baseRaw);
    return { data: aligned.data, raw: f.raw, shift: [aligned.dx, aligned.dy] };
  });
  // Proc keeps the generated motion (glyph brightens, glyph flash, sparks
  // burst, sparks fade) and ends on the base rest pose. Raw frame 1 is near
  // rest, so use frames 2..5. No alignment, so the spark burst is not
  // cancelled.
  const procRaw = procGenerated.slice(1, PROC_FRAMES).map((f) => ({
    data: f.data,
    raw: f.raw,
    shift: [0, 0],
  }));
  procRaw.push({ data: baseRaw, raw: 'base.png', shift: [0, 0] });

  // One common scale and centered placement for all frames of this direction.
  let union = null;
  for (const data of [baseRaw, ...idleRaw.map((f) => f.data), ...procRaw.map((f) => f.data)]) {
    const bb = bboxOf(data);
    if (!union) union = { minX: bb.minX, maxX: bb.maxX, minY: bb.minY, maxY: bb.maxY };
    else {
      union.minX = Math.min(union.minX, bb.minX);
      union.maxX = Math.max(union.maxX, bb.maxX);
      union.minY = Math.min(union.minY, bb.minY);
      union.maxY = Math.max(union.maxY, bb.maxY);
    }
  }
  union.w = union.maxX - union.minX + 1;
  union.h = union.maxY - union.minY + 1;
  const scale = Math.max(union.w, union.h) > MAX_SILHOUETTE ? MAX_SILHOUETTE / Math.max(union.w, union.h) : 1;
  const tw = Math.min(MAX_SILHOUETTE, Math.max(1, Math.round(union.w * scale)));
  const th = Math.min(MAX_SILHOUETTE, Math.max(1, Math.round(union.h * scale)));
  const prep = (data) => quantize(transformFrame(data, union, tw, th, scale));

  const idleFrames = idleRaw.map((f) => prep(f.data));
  const procFrames = procRaw.map((f) => prep(f.data));

  let maxColors = 0;
  let maxW = 0;
  let maxH = 0;
  for (const [clip, frames] of [['idle', idleFrames], ['proc', procFrames]]) {
    for (let i = 0; i < frames.length; i++) {
      const info = assertFrame(frames[i].data, `${dir}/${clip}/${i}`);
      maxColors = Math.max(maxColors, info.colors);
      maxW = Math.max(maxW, info.bbox.w);
      maxH = Math.max(maxH, info.bbox.h);
    }
    const framesDir = path.join(FINAL_DIR, dir, 'frames', clip);
    fs.mkdirSync(framesDir, { recursive: true });
    for (const old of fs.readdirSync(framesDir)) {
      if (old.endsWith('.png')) fs.unlinkSync(path.join(framesDir, old));
    }
    frames.forEach((f, i) => fs.writeFileSync(path.join(framesDir, `frame_${String(i).padStart(2, '0')}.png`), toPng(f.data)));
  }

  const idleStrip = path.join(FINAL_DIR, dir, 'ward_stones_idle_strip.png');
  const procStrip = path.join(FINAL_DIR, dir, 'ward_stones_proc_strip.png');
  await writeStrip(idleFrames.map((f) => f.data), idleStrip);
  await writeStrip(procFrames.map((f) => f.data), procStrip);
  fs.copyFileSync(idleStrip, path.join(PUBLIC_DIR, `${dir}_idle.png`));
  fs.copyFileSync(procStrip, path.join(PUBLIC_DIR, `${dir}_proc.png`));

  const idleSteps = [];
  for (let i = 1; i < idleFrames.length; i++) idleSteps.push(pixelDiff(idleFrames[i - 1].data, idleFrames[i].data));
  idleSteps.push(pixelDiff(idleFrames[idleFrames.length - 1].data, idleFrames[0].data));
  const procSteps = [];
  for (let i = 1; i < procFrames.length; i++) procSteps.push(pixelDiff(procFrames[i - 1].data, procFrames[i].data));

  await writeGif(`ward_stones_${dir}_idle.gif`, idleFrames.map((f) => f.data), [33, 33, 33, 34]);
  await writeGif(`ward_stones_${dir}_proc.gif`, procFrames.map((f) => f.data), [7, 7, 7, 7, 70]);

  manifest.directionsData[dir] = {
    label,
    rawJobIds: { idle: idleLoaded.meta.jobId ?? null, proc: procLoaded.meta.jobId ?? null },
    rawFrameCounts: { idle: idleLoaded.files.length, proc: procLoaded.files.length },
    idleSelection: idleRaw.map((f) => f.raw),
    procSelection: procRaw.map((f) => f.raw),
    alignmentShifts: {
      idle: idleRaw.map((f) => f.shift),
      proc: procRaw.map((f) => f.shift),
    },
    unionBBox: { w: union.w, h: union.h },
    scale: Number(scale.toFixed(4)),
    placedSize: { w: tw, h: th },
    maxColors,
    maxSilhouette: { w: maxW, h: maxH },
    idle: { frames: idleFrames.length, stepsPx: idleSteps, colors: idleFrames.map((f) => f.colors) },
    proc: { frames: procFrames.length, stepsPx: procSteps, colors: procFrames.map((f) => f.colors) },
    runtimeStrips: {
      idle: `public/assets/sprites/ward_stones/${dir}_idle.png`,
      proc: `public/assets/sprites/ward_stones/${dir}_proc.png`,
    },
  };

  console.log(
    `${dir}: union ${union.w}x${union.h} scale=${scale.toFixed(3)} placed ${tw}x${th} | idle ${idleFrames.length}f | proc ${procFrames.length}f | colors<=${maxColors} bbox<=${maxW}x${maxH}`,
  );
  sheetRows.push({ label: `${dir} idle`, sub: '4 frames · 3 fps · loop', frames: idleFrames.map((f) => f.data) });
  sheetRows.push({ label: `${dir} proc`, sub: '5 frames · 14 fps · one-shot', frames: procFrames.map((f) => f.data) });
}

await buildSheet(sheetRows, path.join(PREVIEW_DIR, 'ward_stones_sheet.png'));
fs.writeFileSync(path.join(OUT_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2));
console.log('ALL DONE');
