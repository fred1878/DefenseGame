import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createCanvas, loadImage, GlobalFonts } from '@napi-rs/canvas';

GlobalFonts.registerFromPath('public/fonts/pixelify-sans/PixelifySans-Variable.ttf', 'Pixelify Sans');

// Build the single-direction (south-facing) Wall Sentry strips.
//  - Idle: keep only the rest pose and the frames nearest to it, cutting the
//    largest movement frames so the loop stays calm. Tier 1 (v6) uses 0,6,5,6;
//    tier 2+ (v5) uses 0,1.
//  - Fire: the processed 8-direction south fire clip (rest, regenerated
//    direction-locked south frames 1..8, rest). No blended frames.
//  - Idle frames are mapped to the same rotation-still scale and 24x24 fit as
//    the south fire clip, so the sprite keeps the same size in idle and fire.
//  - Every frame uses the tier palette (<=12 opaque colors), hard alpha, and
//    fits a 24x24 silhouette.
const OUT_DIR = 'outputs/wall-sentry-final';
const PREVIEW_DIR = path.join(OUT_DIR, 'preview');
const RAW_8DIR = 'outputs/wall-sentry-8dir-raw';
const SIZE = 32;
const MAX_SILHOUETTE = 24;
const MAX_COLORS = 12;
const ALPHA_THRESHOLD = 128;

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
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < ALPHA_THRESHOLD) continue;
    out[i] = data[i]; out[i + 1] = data[i + 1]; out[i + 2] = data[i + 2]; out[i + 3] = 255;
  }
  return out;
}

function removeSmallComponents(data, minSize) {
  const seen = new Uint8Array(SIZE * SIZE);
  const out = new Uint8ClampedArray(data);
  for (let i = 0; i < SIZE * SIZE; i++) {
    if (seen[i] || data[i * 4 + 3] !== 255) continue;
    const st = [i];
    seen[i] = 1;
    const comp = [];
    while (st.length) {
      const p = st.pop();
      comp.push(p);
      const x = p % SIZE, y = (p / SIZE) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= SIZE || ny >= SIZE) continue;
        const q = ny * SIZE + nx;
        if (seen[q] || data[q * 4 + 3] !== 255) continue;
        seen[q] = 1;
        st.push(q);
      }
    }
    if (comp.length < minSize) {
      for (const p of comp) {
        out[p * 4] = 0; out[p * 4 + 1] = 0; out[p * 4 + 2] = 0; out[p * 4 + 3] = 0;
      }
    }
  }
  return out;
}

function toPng(data) {
  const c = createCanvas(SIZE, SIZE);
  const ctx = c.getContext('2d');
  const id = ctx.createImageData(SIZE, SIZE);
  id.data.set(data);
  ctx.putImageData(id, 0, 0);
  return c.toBuffer('image/png');
}

function countColors(data) {
  const s = new Set();
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 255) s.add(`${data[i]},${data[i + 1]},${data[i + 2]}`);
  }
  return s.size;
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

function crop(src, x0, y0, w, h) {
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = ((y0 + y) * SIZE + (x0 + x)) * 4;
      if (src[p + 3] !== 255) continue;
      const q = (y * w + x) * 4;
      out[q] = src[p]; out[q + 1] = src[p + 1]; out[q + 2] = src[p + 2]; out[q + 3] = 255;
    }
  }
  return out;
}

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

function transformFrame(data, box, tw, th, scale) {
  const sprite = scale === 1
    ? crop(data, box.minX, box.minY, box.w, box.h)
    : resampleCoverage(data, box.minX, box.minY, box.w, box.h, tw, th);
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
  return out;
}

function nearestColor(pal, r, g, b) {
  let best = pal[0], bd = Infinity;
  for (const c of pal) {
    const d = (c[0] - r) ** 2 + (c[1] - g) ** 2 + (c[2] - b) ** 2;
    if (d < bd) { bd = d; best = c; }
  }
  return best;
}

function quantize(data, pal) {
  const out = new Uint8ClampedArray(data.length);
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] !== 255) continue;
    const c = nearestColor(pal, data[i], data[i + 1], data[i + 2]);
    out[i] = c[0]; out[i + 1] = c[1]; out[i + 2] = c[2]; out[i + 3] = 255;
  }
  return out;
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

function diffCount(a, b) {
  let n = 0;
  for (let i = 0; i < a.length; i += 4) {
    if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) + Math.abs(a[i + 3] - b[i + 3]) > 24) n++;
  }
  return n;
}

async function writeStrip(bufs, file) {
  const c = createCanvas(32 * bufs.length, 32);
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  for (let i = 0; i < bufs.length; i++) ctx.drawImage(await loadImage(bufs[i]), i * 32, 0);
  fs.writeFileSync(file, c.toBuffer('image/png'));
}

async function labelSheet(frames, outFile, title) {
  const scale = 3, S = 32 * scale, pad = 26, gap = 4, cols = 13;
  const rows = Math.ceil(frames.length / cols);
  const c = createCanvas(cols * (S + gap) + gap, rows * (S + pad + gap) + gap + 26);
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = '#2a2720'; ctx.fillRect(0, 0, c.width, c.height);
  ctx.fillStyle = '#e6dfcf';   ctx.font = '16px "Pixelify Sans"';
  ctx.fillText(title, 8, 18);
  for (let i = 0; i < frames.length; i++) {
    const col = i % cols, row = Math.floor(i / cols);
    const x = gap + col * (S + gap), y = 26 + gap + row * (S + pad + gap);
    const img = await loadImage(frames[i].buf);
    ctx.drawImage(img, x, y + pad, S, S);
    ctx.fillText(frames[i].label, x + 2, y + 17);
  }
  fs.writeFileSync(outFile, c.toBuffer('image/png'));
}

const rotManifest = JSON.parse(fs.readFileSync(path.join(OUT_DIR, 'rotations-manifest.json'), 'utf8'));
const animManifest = JSON.parse(fs.readFileSync(path.join(OUT_DIR, '8dir-anim-manifest.json'), 'utf8'));
const TIERS = [
  { tier: 'tier1', ver: 'v6', idle: [0, 6, 5, 6] },
  { tier: 'tier2plus', ver: 'v5', idle: [0, 1] },
];

for (const { tier, ver, idle } of TIERS) {
  const paletteHex = rotManifest.quantized.tiers[tier].palette;
  const palette = paletteHex.map((h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]);
  if (palette.length > MAX_COLORS) throw new Error(`${tier}: palette has ${palette.length} colors`);

  const rawDir = `outputs/wall-sentry-${ver}/raw`;
  const raw = (clip, i) => path.join(rawDir, clip, `frame_${String(i).padStart(2, '0')}.png`);

  // Verify the echo frame is the same rest pose in both clips.
  const hash = (f) => crypto.createHash('md5').update(fs.readFileSync(f)).digest('hex');
  if (hash(raw('idle', 0)) !== hash(raw('fire', 0))) throw new Error(`${ver}: idle and fire base frames differ`);

  // Step 1: raw base still -> quantized rotation still (same fit as quantize-rotations.mjs).
  const southInfo = rotManifest.quantized.tiers[tier].frames[0];
  const rb = southInfo.bboxBefore;
  const rawBox = { minX: rb.x0, minY: rb.y0, w: rb.w, h: rb.h };
  const rawScale = Math.max(rb.w, rb.h) > MAX_SILHOUETTE ? MAX_SILHOUETTE / Math.max(rb.w, rb.h) : 1;
  const rawTw = Math.min(MAX_SILHOUETTE, Math.max(1, Math.round(rb.w * rawScale)));
  const rawTh = Math.min(MAX_SILHOUETTE, Math.max(1, Math.round(rb.h * rawScale)));
  const toRotationSpace = (data) => transformFrame(data, rawBox, rawTw, rawTh, rawScale);

  // Step 2: rotation still space -> processed 8-direction south space.
  // Rebuild the south union box exactly as build-8dir.mjs does.
  const southBase = harden(await loadPixels(path.join(OUT_DIR, tier, 'rotations', '00_south.png')));
  const southClips = {};
  for (const clip of ['idle', 'fire']) {
    const clipDir = path.join(RAW_8DIR, tier, 'south', clip);
    const files = fs.readdirSync(clipDir).filter((f) => f.endsWith('.png')).sort();
    const rawFrames = [];
    for (const f of files) rawFrames.push(removeSmallComponents(harden(await loadPixels(path.join(clipDir, f))), 8));
    const frameCount = clip === 'idle' ? 6 : 8;
    southClips[clip] = rawFrames.slice(rawFrames.length - frameCount);
  }
  let union = null;
  for (const data of [southBase, ...southClips.idle, ...southClips.fire]) {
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
  const maxUnion = Math.max(union.w, union.h);
  const scale = maxUnion > MAX_SILHOUETTE ? MAX_SILHOUETTE / maxUnion : 1;
  const tw = Math.min(MAX_SILHOUETTE, Math.max(1, Math.round(union.w * scale)));
  const th = Math.min(MAX_SILHOUETTE, Math.max(1, Math.round(union.h * scale)));
  const southInfoOut = animManifest.tiers[tier].directions.south;
  if (southInfoOut.placedSize.w !== tw || southInfoOut.placedSize.h !== th) {
    throw new Error(`${tier}: south fit ${tw}x${th} does not match 8dir manifest ${southInfoOut.placedSize.w}x${southInfoOut.placedSize.h}`);
  }
  const toSouthSpace = (data) => quantize(transformFrame(data, union, tw, th, scale), palette);

  // Idle frames: raw idle selection mapped to the south clip scale.
  // Frame 0 is the exact processed south rest frame so idle and fire start identical.
  const southIdleRest = await loadPixels(path.join(OUT_DIR, tier, 'dirs', 'south', 'frames', 'idle', 'frame_00.png'));
  const idleFrames = [];
  for (const i of idle) {
    if (i === 0) {
      idleFrames.push({ label: '0', data: southIdleRest });
      continue;
    }
    const rawData = removeSmallComponents(harden(await loadPixels(raw('idle', i))), 8);
    idleFrames.push({ label: String(i), data: toSouthSpace(toRotationSpace(rawData)) });
  }

  // Fire frames: the processed 8-direction south fire clip (already in south space).
  const southFireDir = path.join(OUT_DIR, tier, 'dirs', 'south', 'frames', 'fire');
  const fireFiles = fs.readdirSync(southFireDir).filter((f) => f.endsWith('.png')).sort();
  const fireFrames = [];
  for (let i = 0; i < fireFiles.length; i++) {
    const data = await loadPixels(path.join(southFireDir, fireFiles[i]));
    fireFrames.push({ label: i === fireFiles.length - 1 ? '0 end' : String(i), data });
  }

  for (const [clip, frames] of [['idle', idleFrames], ['fire', fireFrames]]) {
    frames.forEach((f, i) => {
      const info = assertFrame(f.data, `${tier}/${clip}/${i}`);
      f.buf = toPng(f.data);
      f.info = info;
    });
  }

  const tierDir = path.join(OUT_DIR, tier);
  fs.mkdirSync(path.join(tierDir, 'frames', 'idle'), { recursive: true });
  fs.mkdirSync(path.join(tierDir, 'frames', 'fire'), { recursive: true });
  for (const [clip, frames] of [['idle', idleFrames], ['fire', fireFrames]]) {
    const clipDir = path.join(tierDir, 'frames', clip);
    for (const old of fs.readdirSync(clipDir)) if (old.endsWith('.png')) fs.unlinkSync(path.join(clipDir, old));
    frames.forEach((f, i) => fs.writeFileSync(path.join(clipDir, `frame_${String(i).padStart(2, '0')}.png`), f.buf));
    await writeStrip(frames.map((f) => f.buf), path.join(tierDir, `wall_sentry_${clip}_strip.png`));
  }

  const describe = (frames) => frames.map((f) => `${f.info.bbox.w}x${f.info.bbox.h}`).join(',');
  console.log(`${tier} (${ver}): palette ${palette.length} | south union ${union.w}x${union.h} scale=${scale.toFixed(3)} placed ${tw}x${th}`);
  console.log(`${tier} idle: ${idleFrames.length} frames | bbox ${describe(idleFrames)} | colors<=${Math.max(...idleFrames.map((f) => f.info.colors))}`);
  console.log(`${tier} fire: ${fireFrames.length} frames | bbox ${describe(fireFrames)} | colors<=${Math.max(...fireFrames.map((f) => f.info.colors))}`);
  console.log(`${tier} idle/fire rest diff px: ${diffCount(idleFrames[0].data, fireFrames[0].data)}`);

  await labelSheet(idleFrames, path.join(tierDir, 'wall_sentry_idle_labeled.png'), `${tier} single-direction idle (${ver}) - ${idleFrames.length} frames, 1.0 s loop`);
  await labelSheet(fireFrames, path.join(tierDir, 'wall_sentry_fire_labeled.png'), `${tier} single-direction fire (${ver}) - ${fireFrames.length} frames, 12 fps`);

  // copies for the preview page
  fs.copyFileSync(path.join(tierDir, 'wall_sentry_idle_strip.png'), path.join(PREVIEW_DIR, `${tier}_idle.png`));
  fs.copyFileSync(path.join(tierDir, 'wall_sentry_fire_strip.png'), path.join(PREVIEW_DIR, `${tier}_fire.png`));
  console.log(`${tier}: idle ${idleFrames.length} frames, fire ${fireFrames.length} frames`);
}
console.log('ALL DONE');
