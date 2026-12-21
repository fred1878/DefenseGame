import fs from 'node:fs';
import path from 'node:path';
import { createCanvas, loadImage, GlobalFonts } from '@napi-rs/canvas';

GlobalFonts.registerFromPath('public/fonts/pixelify-sans/PixelifySans-Variable.ttf', 'Pixelify Sans');

// Process the generated 8-direction idle and fire clips:
//  - alpha threshold to hard edges, shared tier palette (<=12 opaque colors)
//  - one common scale + placement per tier so all directions and clips match,
//    every frame fits inside a 24x24 silhouette centered in the 32x32 canvas
//  - idle: cut the largest movement frames, keep a calm loop near the rest pose
//  - fire: base rest frame, raw 1..8, base (no blended frames)
// Writes per-direction frames and strips, rebuilds labeled preview sheets,
// and writes 8dir-anim-manifest.json.
const OUT_DIR = 'outputs/wall-sentry-final';
const PREVIEW_DIR = path.join(OUT_DIR, 'preview');
const RAW_DIR = process.env.WALL_RAW_DIR || 'outputs/wall-sentry-8dir-raw';
const MANIFEST_FILE = path.join(OUT_DIR, '8dir-anim-manifest.json');
const SIZE = 32;
const MAX_SILHOUETTE = 24;
const MAX_COLORS = 12;
const ALPHA_THRESHOLD = 128;

const DIRECTIONS = [
  { dir: 'south', short: 'S' },
  { dir: 'south-east', short: 'SE' },
  { dir: 'east', short: 'E' },
  { dir: 'north-east', short: 'NE' },
  { dir: 'north', short: 'N' },
  { dir: 'north-west', short: 'NW' },
  { dir: 'west', short: 'W' },
  { dir: 'south-west', short: 'SW' },
];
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
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < ALPHA_THRESHOLD) continue;
    out[i] = data[i]; out[i + 1] = data[i + 1]; out[i + 2] = data[i + 2]; out[i + 3] = 255;
  }
  return out;
}

// Drop detached specks (stray projectile/flash pixels) under minSize pixels.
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

function transformFrame(data, union, tw, th, scale) {
  const sprite = scale === 1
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
  const used = new Set();
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] !== 255) continue;
    const c = nearestColor(pal, data[i], data[i + 1], data[i + 2]);
    used.add(`${c[0]},${c[1]},${c[2]}`);
    out[i] = c[0]; out[i + 1] = c[1]; out[i + 2] = c[2]; out[i + 3] = 255;
  }
  return { data: out, colors: used.size };
}

function diffCount(a, b) {
  let n = 0;
  for (let i = 0; i < a.length; i += 4) {
    if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) + Math.abs(a[i + 3] - b[i + 3]) > 24) n++;
  }
  return n;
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

async function writeStrip(framesData, file) {
  const c = createCanvas(SIZE * framesData.length, SIZE);
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  for (let i = 0; i < framesData.length; i++) {
    ctx.drawImage(await loadImage(toPng(framesData[i])), i * SIZE, 0);
  }
  fs.writeFileSync(file, c.toBuffer('image/png'));
}

async function buildSheet(rows, cols, outFile, title) {
  const scale = 3, S = SIZE * scale, gap = 4, labelW = 128, top = 34;
  const probe = createCanvas(8, 8).getContext('2d');
  probe.font = '16px "Pixelify Sans"';
  const titleW = Math.ceil(probe.measureText(title).width) + 16;
  const width = Math.max(labelW + cols * (S + gap) + gap, titleW);
  const height = top + rows.length * (S + gap) + gap;
  const c = createCanvas(width, height);
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = '#2a2720';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#e6dfcf';
  ctx.font = '16px "Pixelify Sans"';
  ctx.fillText(title, 8, 22);
  for (let r = 0; r < rows.length; r++) {
    const y = top + r * (S + gap);
    ctx.fillStyle = '#cfc6b2';
    ctx.font = '15px "Pixelify Sans"';
    ctx.fillText(rows[r].label, 8, y + S / 2 + 5);
    ctx.fillStyle = '#a69d8b';
    ctx.font = '11px "Pixelify Sans"';
    ctx.fillText(rows[r].sub, 8, y + S / 2 + 22);
    for (let i = 0; i < rows[r].frames.length; i++) {
      const img = await loadImage(toPng(rows[r].frames[i]));
      ctx.drawImage(img, labelW + i * (S + gap), y, S, S);
    }
  }
  fs.writeFileSync(outFile, c.toBuffer('image/png'));
  return { file: path.basename(outFile), width, height };
}

const rotManifest = JSON.parse(fs.readFileSync(path.join(OUT_DIR, 'rotations-manifest.json'), 'utf8'));
const manifest = {
  generatedBy: 'outputs/wall-sentry-fix/gen-8dir-anims.mjs',
  processedBy: 'outputs/wall-sentry-fix/build-8dir.mjs',
  directions: DIRECTIONS.map((d) => d.dir),
  maxOpaqueColors: MAX_COLORS,
  maxSilhouette: MAX_SILHOUETTE,
  tiers: {},
};

for (const { tier, ver } of TIERS) {
  const paletteHex = rotManifest.quantized.tiers[tier].palette;
  const palette = paletteHex.map((h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]);
  if (palette.length > MAX_COLORS) throw new Error(`${tier}: palette has ${palette.length} colors`);

  const perDir = [];
  for (let di = 0; di < DIRECTIONS.length; di++) {
    const { dir, short } = DIRECTIONS[di];
    const baseFile = path.join(OUT_DIR, tier, 'rotations', `${String(di).padStart(2, '0')}_${dir}.png`);
    const base = harden(await loadPixels(baseFile));
    const clips = {};
    for (const clip of ['idle', 'fire']) {
      const clipDir = path.join(RAW_DIR, tier, dir, clip);
      const doneFile = path.join(clipDir, 'done.json');
      if (!fs.existsSync(doneFile)) throw new Error(`missing raw clip: ${tier}/${dir}/${clip}`);
      const meta = JSON.parse(fs.readFileSync(doneFile, 'utf8'));
      const files = fs.readdirSync(clipDir).filter((f) => f.endsWith('.png')).sort();
      const raw = [];
      for (const f of files) raw.push(removeSmallComponents(harden(await loadPixels(path.join(clipDir, f))), 8));
      const frameCount = clip === 'idle' ? 6 : 8;
      const anim = raw.length > frameCount ? raw.slice(raw.length - frameCount) : raw;
      if (anim.length !== frameCount) throw new Error(`${tier}/${dir}/${clip}: ${anim.length} anim frames, expected ${frameCount}`);
      clips[clip] = { anim, jobId: meta.jobId ?? null, source: meta.source ?? 'pixellab', rawCount: raw.length };
    }
    let union = null;
    for (const data of [base, ...clips.idle.anim, ...clips.fire.anim]) {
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
    perDir.push({ dir, short, base, clips, union });
  }

  console.log(`${tier} (${ver}): palette ${palette.length}`);

  const tierOut = { version: ver, palette: paletteHex, directions: {} };
  const idleRows = [];
  const fireRows = [];

  for (const pd of perDir) {
    const { dir, short, base, clips, union } = pd;
    // One shared scale and placement for all frames and clips of this direction.
    const maxUnion = Math.max(union.w, union.h);
    const scale = maxUnion > MAX_SILHOUETTE ? MAX_SILHOUETTE / maxUnion : 1;
    const tw = Math.min(MAX_SILHOUETTE, Math.max(1, Math.round(union.w * scale)));
    const th = Math.min(MAX_SILHOUETTE, Math.max(1, Math.round(union.h * scale)));
    const prep = (data) => quantize(transformFrame(data, union, tw, th, scale), palette).data;

    const baseQ = prep(base);
    const idleAnims = clips.idle.anim.map(prep);
    const fireAnims = clips.fire.anim.map(prep);

    // Calm idle loop: nearest single frame, or a nearby consecutive pair
    // [base, p, q, p] when it stays as calm as the best single frame.
    let singleIdx = 0, singleScore = Infinity;
    for (let i = 0; i < idleAnims.length; i++) {
      const d = diffCount(baseQ, idleAnims[i]);
      if (d < singleScore) { singleScore = d; singleIdx = i; }
    }
    let idleSeq = [];
    let idleRawIdx = [0];
    if (singleScore > 0) {
      idleSeq = [idleAnims[singleIdx]];
      idleRawIdx = [0, singleIdx + 1];
      let bestPair = null;
      for (let i = 0; i < idleAnims.length - 1; i++) {
        const between = diffCount(idleAnims[i], idleAnims[i + 1]);
        if (between === 0) continue;
        const di = diffCount(baseQ, idleAnims[i]);
        const dj = diffCount(baseQ, idleAnims[i + 1]);
        const [p, q] = di <= dj ? [i, i + 1] : [i + 1, i];
        const score = Math.max(diffCount(baseQ, idleAnims[p]), between);
        if (score <= singleScore + 6 && (!bestPair || score < bestPair.score || (score === bestPair.score && p > bestPair.p))) {
          bestPair = { score, p, q, between, di: diffCount(baseQ, idleAnims[p]) };
        }
      }
      if (bestPair) {
        idleSeq = [idleAnims[bestPair.p], idleAnims[bestPair.q], idleAnims[bestPair.p]];
        idleRawIdx = [0, bestPair.p + 1, bestPair.q + 1, bestPair.p + 1];
      }
    }
    const idleFrames = [baseQ, ...idleSeq];

    // Fire: rest, raw 1..8, rest. No blended frames.
    const fireFrames = [baseQ, ...fireAnims.slice(0, 8), baseQ];

    let maxColors = 0, maxW = 0, maxH = 0;
    for (let i = 0; i < idleFrames.length; i++) {
      const info = assertFrame(idleFrames[i], `${tier}/${dir}/idle/${i}`);
      maxColors = Math.max(maxColors, info.colors);
      maxW = Math.max(maxW, info.bbox.w);
      maxH = Math.max(maxH, info.bbox.h);
    }
    for (let i = 0; i < fireFrames.length; i++) {
      const info = assertFrame(fireFrames[i], `${tier}/${dir}/fire/${i}`);
      maxColors = Math.max(maxColors, info.colors);
      maxW = Math.max(maxW, info.bbox.w);
      maxH = Math.max(maxH, info.bbox.h);
    }

    const dirOut = path.join(OUT_DIR, tier, 'dirs', dir);
    for (const [clip, frames] of [['idle', idleFrames], ['fire', fireFrames]]) {
      const framesDir = path.join(dirOut, 'frames', clip);
      fs.mkdirSync(framesDir, { recursive: true });
      for (const old of fs.readdirSync(framesDir)) if (old.endsWith('.png')) fs.unlinkSync(path.join(framesDir, old));
      frames.forEach((data, i) => fs.writeFileSync(path.join(framesDir, `frame_${String(i).padStart(2, '0')}.png`), toPng(data)));
      await writeStrip(frames, path.join(dirOut, `wall_sentry_${clip}_strip.png`));
    }

    const idleSteps = [];
    for (let i = 1; i < idleFrames.length; i++) idleSteps.push(diffCount(idleFrames[i - 1], idleFrames[i]));
    if (idleFrames.length > 2) idleSteps.push(diffCount(idleFrames[idleFrames.length - 1], idleFrames[0]));
    const fireSteps = [];
    for (let i = 1; i < fireFrames.length; i++) fireSteps.push(diffCount(fireFrames[i - 1], fireFrames[i]));

    const idleDelaysCs = idleFrames.length === 4 ? [25, 25, 25, 25] : idleFrames.length === 2 ? [50, 50] : [100];

    tierOut.directions[dir] = {
      short,
      jobIds: { idle: clips.idle.jobId, fire: clips.fire.jobId },
      fireSource: clips.fire.source,
      rawFrameCounts: { idle: clips.idle.rawCount, fire: clips.fire.rawCount },
      unionBBox: { w: union.w, h: union.h },
      scale: Number(scale.toFixed(4)),
      placedSize: { w: tw, h: th },
      idle: {
        frames: idleFrames.length,
        rawIndices: idleRawIdx,
        delaysCs: idleDelaysCs,
        maxStepPx: idleSteps.length ? Math.max(...idleSteps) : 0,
        stepsPx: idleSteps,
      },
      fire: {
        frames: fireFrames.length,
        stepsPx: fireSteps,
      },
      maxColors,
      maxSilhouette: { w: maxW, h: maxH },
      colors: { idle: idleFrames.map((d) => countColors(d)), fire: fireFrames.map((d) => countColors(d)) },
    };
    console.log(
      `${tier} ${dir}: union ${union.w}x${union.h} scale=${scale.toFixed(3)} placed ${tw}x${th} | idle ${idleFrames.length}f raw[${idleRawIdx.join(',')}] maxStep=${Math.max(0, ...idleSteps)} | fire ${fireFrames.length}f | colors<=${maxColors} bbox<=${maxW}x${maxH}`,
    );
    idleRows.push({ label: `${short} (${dir})`, sub: `${idleFrames.length}f, 1.0s loop`, frames: idleFrames });
    fireRows.push({ label: `${short} (${dir})`, sub: `${fireFrames.length}f, 12 fps`, frames: fireFrames });
  }

  tierOut.sheets = {};
  tierOut.sheets.idle = await buildSheet(
    idleRows,
    Math.max(...idleRows.map((r) => r.frames.length)),
    path.join(PREVIEW_DIR, `${tier}_8dir_idle_sheet.png`),
    `${tier} (${ver}) 8-direction idle - calm loop near rest, <=${MAX_COLORS} colors, ${MAX_SILHOUETTE}x${MAX_SILHOUETTE} silhouette`,
  );
  tierOut.sheets.fire = await buildSheet(
    fireRows,
    13,
    path.join(PREVIEW_DIR, `${tier}_8dir_fire_sheet.png`),
    `${tier} (${ver}) 8-direction fire - 10 frames, 12 fps, <=${MAX_COLORS} colors, ${MAX_SILHOUETTE}x${MAX_SILHOUETTE} silhouette`,
  );
  manifest.tiers[tier] = tierOut;
}

fs.writeFileSync(MANIFEST_FILE, JSON.stringify(manifest, null, 2));
console.log(`manifest: ${MANIFEST_FILE}`);
console.log('ALL DONE');
