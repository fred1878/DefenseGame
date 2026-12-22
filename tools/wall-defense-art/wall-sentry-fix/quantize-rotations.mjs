import fs from 'node:fs';
import path from 'node:path';
import { createCanvas, loadImage, GlobalFonts } from '@napi-rs/canvas';

GlobalFonts.registerFromPath('public/fonts/pixelify-sans/PixelifySans-Variable.ttf', 'Pixelify Sans');

// Quantize the Wall Sentry 8-direction rotation frames:
//  - at most 12 opaque colors per frame, using one shared palette per tier
//  - silhouette fits inside a 24x24 px area, centered in the 32x32 canvas
//  - crisp hard pixels: alpha thresholded, no anti-aliasing
// Raw PixelLab frames are kept in <tier>/rotations-raw/ (copied on first run).
// Rebuilds the strip, the labeled preview sheets, and rotations-manifest.json.
const OUT_DIR = 'outputs/wall-sentry-final';
const PREVIEW_DIR = path.join(OUT_DIR, 'preview');
const SIZE = 32;
const MAX_COLORS = 12;
const MAX_SILHOUETTE = 24;
const ALPHA_THRESHOLD = 128;

const DIRECTIONS = [
  'south',
  'south-east',
  'east',
  'north-east',
  'north',
  'north-west',
  'west',
  'south-west',
];
const SHORT = ['S', 'SE', 'E', 'NE', 'N', 'NW', 'W', 'SW'];
const TIERS = [
  { tier: 'tier1', ver: 'v6' },
  { tier: 'tier2plus', ver: 'v5' },
];

async function loadPixels(file) {
  const img = await loadImage(file);
  if (img.width !== SIZE || img.height !== SIZE) throw new Error(`${file}: expected ${SIZE}x${SIZE}, got ${img.width}x${img.height}`);
  const c = createCanvas(SIZE, SIZE);
  const ctx = c.getContext('2d');
  ctx.drawImage(img, 0, 0);
  return ctx.getImageData(0, 0, SIZE, SIZE).data;
}

function harden(data) {
  const out = new Uint8ClampedArray(data.length);
  let soft = 0;
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a >= ALPHA_THRESHOLD) {
      out[i] = data[i];
      out[i + 1] = data[i + 1];
      out[i + 2] = data[i + 2];
      out[i + 3] = 255;
      if (a < 255) soft++;
    } else if (a > 0) {
      soft++;
    }
  }
  return { data: out, soft };
}

function toPng(data) {
  const c = createCanvas(SIZE, SIZE);
  const ctx = c.getContext('2d');
  const id = ctx.createImageData(SIZE, SIZE);
  id.data.set(data);
  ctx.putImageData(id, 0, 0);
  return c.toBuffer('image/png');
}

function rgbToHex([r, g, b]) {
  return '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');
}

function makeBox(pts) {
  const range = [0, 0, 0];
  let ch = 0;
  for (let c = 0; c < 3; c++) {
    let lo = 255, hi = 0;
    for (const p of pts) {
      if (p[c] < lo) lo = p[c];
      if (p[c] > hi) hi = p[c];
    }
    range[c] = hi - lo;
    if (range[c] > range[ch]) ch = c;
  }
  return { pts, range, ch };
}

function medianCut(pts, k) {
  let boxes = [makeBox(pts.slice())];
  while (boxes.length < k) {
    let bi = -1, best = 0;
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      if (b.pts.length < 2 || b.range[b.ch] === 0) continue;
      const score = b.range[b.ch] * b.pts.length;
      if (score > best) { best = score; bi = i; }
    }
    if (bi < 0) break;
    const b = boxes[bi];
    const sorted = b.pts.slice().sort((p, q) => p[b.ch] - q[b.ch]);
    const mid = sorted.length >> 1;
    boxes.splice(bi, 1, makeBox(sorted.slice(0, mid)), makeBox(sorted.slice(mid)));
  }
  return boxes.map((b) => {
    const n = b.pts.length;
    const sum = [0, 0, 0];
    for (const p of b.pts) { sum[0] += p[0]; sum[1] += p[1]; sum[2] += p[2]; }
    return [Math.round(sum[0] / n), Math.round(sum[1] / n), Math.round(sum[2] / n)];
  });
}

function refinePalette(pts, centers, iterations = 16) {
  const pal = centers.map((c) => c.slice());
  for (let it = 0; it < iterations; it++) {
    const sums = pal.map(() => [0, 0, 0, 0]);
    for (const p of pts) {
      let bi = 0, bd = Infinity;
      for (let j = 0; j < pal.length; j++) {
        const d = (pal[j][0] - p[0]) ** 2 + (pal[j][1] - p[1]) ** 2 + (pal[j][2] - p[2]) ** 2;
        if (d < bd) { bd = d; bi = j; }
      }
      sums[bi][0] += p[0]; sums[bi][1] += p[1]; sums[bi][2] += p[2]; sums[bi][3]++;
    }
    let moved = false;
    for (let j = 0; j < pal.length; j++) {
      if (sums[j][3] === 0) continue;
      const c = [
        Math.round(sums[j][0] / sums[j][3]),
        Math.round(sums[j][1] / sums[j][3]),
        Math.round(sums[j][2] / sums[j][3]),
      ];
      if (c[0] !== pal[j][0] || c[1] !== pal[j][1] || c[2] !== pal[j][2]) moved = true;
      pal[j] = c;
    }
    if (!moved) break;
  }
  const unique = [];
  for (const c of pal) {
    if (!unique.some((u) => u[0] === c[0] && u[1] === c[1] && u[2] === c[2])) unique.push(c);
  }
  return unique;
}

function buildPalette(pixelArrays, k) {
  const pts = [];
  for (const d of pixelArrays) {
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] === 255) pts.push([d[i], d[i + 1], d[i + 2]]);
    }
  }
  if (pts.length === 0) throw new Error('no opaque pixels');
  return refinePalette(pts, medianCut(pts, k));
}

function nearestColor(pal, r, g, b) {
  let best = pal[0], bd = Infinity;
  for (const c of pal) {
    const d = (c[0] - r) ** 2 + (c[1] - g) ** 2 + (c[2] - b) ** 2;
    if (d < bd) { bd = d; best = c; }
  }
  return best;
}

function bboxOf(data) {
  let minX = SIZE, maxX = -1, minY = SIZE, maxY = -1;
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

function countColors(data) {
  const s = new Set();
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 255) s.add(`${data[i]},${data[i + 1]},${data[i + 2]}`);
  }
  return s.size;
}

function crop(src, x0, y0, w, h) {
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = ((y0 + y) * SIZE + (x0 + x)) * 4;
      const q = (y * w + x) * 4;
      if (src[p + 3] !== 255) continue;
      out[q] = src[p]; out[q + 1] = src[p + 1]; out[q + 2] = src[p + 2]; out[q + 3] = 255;
    }
  }
  return out;
}

// Coverage-based downscale with hard alpha. Color comes from the source pixel
// with the largest overlap, so pixel colors stay from the original art.
function resampleCoverage(src, x0, y0, w, h, tw, th) {
  const out = new Uint8ClampedArray(tw * th * 4);
  for (let ty = 0; ty < th; ty++) {
    for (let tx = 0; tx < tw; tx++) {
      const fx0 = (tx * w) / tw, fx1 = ((tx + 1) * w) / tw;
      const fy0 = (ty * h) / th, fy1 = ((ty + 1) * h) / th;
      let covered = 0, bestOverlap = 0, best = null;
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
        out[q] = best[0]; out[q + 1] = best[1]; out[q + 2] = best[2]; out[q + 3] = 255;
      }
    }
  }
  return out;
}

function fitSilhouette(src) {
  const before = bboxOf(src);
  let sprite, tw, th;
  if (Math.max(before.w, before.h) <= MAX_SILHOUETTE) {
    tw = before.w;
    th = before.h;
    sprite = crop(src, before.minX, before.minY, tw, th);
  } else {
    const s = MAX_SILHOUETTE / Math.max(before.w, before.h);
    tw = Math.min(MAX_SILHOUETTE, Math.max(1, Math.round(before.w * s)));
    th = Math.min(MAX_SILHOUETTE, Math.max(1, Math.round(before.h * s)));
    sprite = resampleCoverage(src, before.minX, before.minY, before.w, before.h, tw, th);
  }
  const out = new Uint8ClampedArray(SIZE * SIZE * 4);
  const ox = Math.floor((SIZE - tw) / 2);
  const oy = Math.floor((SIZE - th) / 2);
  for (let y = 0; y < th; y++) {
    for (let x = 0; x < tw; x++) {
      const p = (y * tw + x) * 4;
      if (sprite[p + 3] !== 255) continue;
      const q = ((oy + y) * SIZE + (ox + x)) * 4;
      out[q] = sprite[p]; out[q + 1] = sprite[p + 1]; out[q + 2] = sprite[p + 2]; out[q + 3] = 255;
    }
  }
  const after = bboxOf(out);
  return {
    data: out,
    before: { x0: before.minX, x1: before.maxX, y0: before.minY, y1: before.maxY, w: before.w, h: before.h },
    after: { x0: after.minX, x1: after.maxX, y0: after.minY, y1: after.maxY, w: after.w, h: after.h },
  };
}

function quantize(data, pal) {
  const out = new Uint8ClampedArray(data.length);
  const used = new Set();
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] !== 255) continue;
    const c = nearestColor(pal, data[i], data[i + 1], data[i + 2]);
    used.add(`${c[0]},${c[1]},${c[2]}`);
    out[i] = c[0]; out[i + 1] = c[1]; out[i + 2] = c[2]; out[i + 3] = 255;
  }
  return { data: out, colors: used.size };
}

async function labelSheet(frames, outFile, title) {
  const scale = 6, S = SIZE * scale, pad = 26, gap = 8;
  const c = createCanvas(frames.length * (S + gap) + gap, S + pad + gap + 26);
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = '#2a2720';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.fillStyle = '#e6dfcf';
  ctx.font = '16px "Pixelify Sans"';
  ctx.fillText(title, 8, 18);
  for (let i = 0; i < frames.length; i++) {
    const x = gap + i * (S + gap), y = 26 + gap;
    const img = await loadImage(frames[i].buf);
    ctx.drawImage(img, x, y + pad, S, S);
    ctx.fillStyle = '#e6dfcf';
    ctx.fillText(`${SHORT[i]} (${frames[i].dir})`, x + 2, y + 17);
  }
  fs.writeFileSync(outFile, c.toBuffer('image/png'));
}

async function buildStrip(frames, outFile) {
  const c = createCanvas(SIZE * frames.length, SIZE);
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  for (let i = 0; i < frames.length; i++) {
    ctx.drawImage(await loadImage(frames[i].buf), i * SIZE, 0);
  }
  fs.writeFileSync(outFile, c.toBuffer('image/png'));
}

let manifest = {};
const manifestFile = path.join(OUT_DIR, 'rotations-manifest.json');
if (fs.existsSync(manifestFile)) manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));

const tiersOut = {};
for (const { tier, ver } of TIERS) {
  const tierDir = path.join(OUT_DIR, tier);
  const rawDir = path.join(tierDir, 'rotations-raw');
  const rotDir = path.join(tierDir, 'rotations');
  if (!fs.existsSync(rawDir)) {
    fs.mkdirSync(rawDir, { recursive: true });
    for (const f of fs.readdirSync(rotDir)) {
      if (f.endsWith('.png')) fs.copyFileSync(path.join(rotDir, f), path.join(rawDir, f));
    }
    console.log(`${tier}: copied raw rotations to ${rawDir}`);
  }

  const hardened = [];
  for (let i = 0; i < DIRECTIONS.length; i++) {
    const file = path.join(rawDir, `${String(i).padStart(2, '0')}_${DIRECTIONS[i]}.png`);
    const raw = await loadPixels(file);
    hardened.push(harden(raw));
  }
  const palette = buildPalette(hardened.map((h) => h.data), MAX_COLORS);
  console.log(`${tier}: shared palette (${palette.length}): ${palette.map(rgbToHex).join(' ')}`);

  const frameInfos = [];
  const frames = [];
  for (let i = 0; i < DIRECTIONS.length; i++) {
    const dir = DIRECTIONS[i];
    const name = `${String(i).padStart(2, '0')}_${dir}.png`;
    const colorsBefore = countColors(hardened[i].data);
    const fitted = fitSilhouette(hardened[i].data);
    const q = quantize(fitted.data, palette);
    if (q.colors > MAX_COLORS) throw new Error(`${tier} ${dir}: ${q.colors} colors > ${MAX_COLORS}`);
    if (fitted.after.w > MAX_SILHOUETTE || fitted.after.h > MAX_SILHOUETTE) throw new Error(`${tier} ${dir}: bbox ${fitted.after.w}x${fitted.after.h}`);
    const buf = toPng(q.data);
    fs.writeFileSync(path.join(rotDir, name), buf);
    frames.push({ dir, buf });
    frameInfos.push({
      file: name,
      direction: dir,
      colorsBefore,
      colorsAfter: q.colors,
      softAlphaPixelsBefore: hardened[i].soft,
      bboxBefore: fitted.before,
      bboxAfter: fitted.after,
    });
    console.log(
      `${tier} ${name}: colors ${colorsBefore}->${q.colors} | bbox ${fitted.before.w}x${fitted.before.h} -> ${fitted.after.w}x${fitted.after.h} | soft alpha ${hardened[i].soft}`,
    );
  }

  await buildStrip(frames, path.join(tierDir, 'wall_sentry_rotations_strip.png'));
  await labelSheet(
    frames,
    path.join(PREVIEW_DIR, `${tier}_rotations_labeled.png`),
    `${tier} (${ver}) 8-direction rotations (clockwise from south) - <=${MAX_COLORS} colors, ${MAX_SILHOUETTE}x${MAX_SILHOUETTE} silhouette`,
  );

  tiersOut[tier] = {
    version: ver,
    palette: palette.map(rgbToHex),
    frames: frameInfos,
  };
}

manifest.directions = DIRECTIONS;
manifest.quantized = {
  script: 'outputs/wall-sentry-fix/quantize-rotations.mjs',
  maxOpaqueColors: MAX_COLORS,
  maxSilhouette: MAX_SILHOUETTE,
  alphaThreshold: ALPHA_THRESHOLD,
  sharedPalettePerTier: true,
  tiers: tiersOut,
};
fs.writeFileSync(manifestFile, JSON.stringify(manifest, null, 2));
console.log('ALL DONE');
