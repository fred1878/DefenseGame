import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { decodePng, encodePng } from './png-lib.mjs';
import { CELL, BG_A, BG_B, buildFrame, encodeGif } from './gif-lib.mjs';

// Apply the repaired fire clips (all 4 diagonals plus east and west, both
// tiers) to the built Wall Sentry outputs:
//   - quantize each repaired frame to the tier palette (<=12 opaque colors)
//   - verify silhouette <=24x24 and hard alpha
//   - write 10-frame fire clips (rest, repaired 1..8, rest), strips and manifest
//   - rebuild the 8 diagonal fire preview GIFs and their hashes
//   - copy all runtime strips into public/assets/sprites/wall_sentry/<tier>/
// Raw PixelLab rounds and repair round folders are read-only inputs.
const OUT_DIR = 'outputs/wall-sentry-final';
const PREVIEW_DIR = path.join(OUT_DIR, 'preview');
const MANIFEST_FILE = path.join(OUT_DIR, '8dir-anim-manifest.json');
const GIF_MANIFEST = 'outputs/wall-sentry-fix/8dir-gif-manifest.json';
const PUBLIC_DIR = 'public/assets/sprites/wall_sentry';
const SIZE = 32;
const MAX_COLORS = 12;
const MAX_SILHOUETTE = 24;
const FIRE_DELAYS = [8, 8, 9, 8, 8, 9, 8, 8, 9, 120];

const REPAIRED = [
  { key: 'se', dir: 'south-east' },
  { key: 'ne', dir: 'north-east' },
  { key: 'nw', dir: 'north-west' },
  { key: 'sw', dir: 'south-west' },
  { key: 'east', dir: 'east' },
  { key: 'west', dir: 'west' },
];
const ALL_DIRS = [
  'south',
  'south-east',
  'east',
  'north-east',
  'north',
  'north-west',
  'west',
  'south-west',
];
const TIERS = ['tier1', 'tier2plus'];

const rotManifest = JSON.parse(
  fs.readFileSync(path.join(OUT_DIR, 'rotations-manifest.json'), 'utf8'),
);
const manifest = JSON.parse(fs.readFileSync(MANIFEST_FILE, 'utf8'));
const gifManifest = JSON.parse(fs.readFileSync(GIF_MANIFEST, 'utf8'));

function hexToRgb(h) {
  return [
    parseInt(h.slice(1, 3), 16),
    parseInt(h.slice(3, 5), 16),
    parseInt(h.slice(5, 7), 16),
  ];
}

function quantize(img, pal) {
  const data = Buffer.alloc(img.data.length);
  for (let i = 0; i < img.data.length; i += 4) {
    if (img.data[i + 3] < 128) continue;
    let best = pal[0];
    let bd = Infinity;
    for (const c of pal) {
      const d =
        (c[0] - img.data[i]) ** 2 +
        (c[1] - img.data[i + 1]) ** 2 +
        (c[2] - img.data[i + 2]) ** 2;
      if (d < bd) {
        bd = d;
        best = c;
      }
    }
    data[i] = best[0];
    data[i + 1] = best[1];
    data[i + 2] = best[2];
    data[i + 3] = 255;
  }
  return { w: SIZE, h: SIZE, data };
}

function countColors(img) {
  const s = new Set();
  for (let i = 0; i < img.data.length; i += 4) {
    if (img.data[i + 3] === 255) {
      s.add(`${img.data[i]},${img.data[i + 1]},${img.data[i + 2]}`);
    }
  }
  return s.size;
}

function bboxOf(img) {
  let minX = SIZE,
    maxX = -1,
    minY = SIZE,
    maxY = -1;
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      if (img.data[(y * SIZE + x) * 4 + 3] === 255) {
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

function diffCount(a, b) {
  let n = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    if (
      Math.abs(a.data[i] - b.data[i]) +
        Math.abs(a.data[i + 1] - b.data[i + 1]) +
        Math.abs(a.data[i + 2] - b.data[i + 2]) +
        Math.abs(a.data[i + 3] - b.data[i + 3]) >
      24
    ) {
      n++;
    }
  }
  return n;
}

function assertFrame(img, label) {
  const colors = countColors(img);
  const bb = bboxOf(img);
  if (colors > MAX_COLORS) {
    throw new Error(`${label}: ${colors} colors > ${MAX_COLORS}`);
  }
  if (bb.w > MAX_SILHOUETTE || bb.h > MAX_SILHOUETTE) {
    throw new Error(`${label}: bbox ${bb.w}x${bb.h}`);
  }
  for (let i = 3; i < img.data.length; i += 4) {
    if (img.data[i] !== 0 && img.data[i] !== 255) {
      throw new Error(`${label}: soft alpha`);
    }
  }
  return { colors, bbox: bb };
}

function makeStrip(frames) {
  const w = SIZE * frames.length;
  const data = Buffer.alloc(w * SIZE * 4);
  frames.forEach((img, f) => {
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const src = (y * SIZE + x) * 4;
        const dst = (y * w + f * SIZE + x) * 4;
        data[dst] = img.data[src];
        data[dst + 1] = img.data[src + 1];
        data[dst + 2] = img.data[src + 2];
        data[dst + 3] = img.data[src + 3];
      }
    }
  });
  return encodePng(w, SIZE, data);
}

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function writeGif(name, frames) {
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
  // Same compositing as gifs-8dir.mjs: transparent art over solid #26231d.
  const opaqueFrames = frames.map((img) => {
    const rgba = Buffer.alloc(SIZE * SIZE * 4);
    for (let i = 0; i < SIZE * SIZE; i++) {
      const a = img.data[i * 4 + 3] / 255;
      rgba[i * 4] = Math.round(img.data[i * 4] * a + 0x26 * (1 - a));
      rgba[i * 4 + 1] = Math.round(img.data[i * 4 + 1] * a + 0x23 * (1 - a));
      rgba[i * 4 + 2] = Math.round(img.data[i * 4 + 2] * a + 0x1d * (1 - a));
      rgba[i * 4 + 3] = 255;
    }
    return rgba;
  });
  const smallFrames = opaqueFrames.map(buildFrame);
  idxFor((BG_A[0] << 16) | (BG_A[1] << 8) | BG_A[2]);
  idxFor((BG_B[0] << 16) | (BG_B[1] << 8) | BG_B[2]);
  for (const small of smallFrames) for (const rgb of small) idxFor(rgb);
  if (palette.length > 256) {
    throw new Error(`${name}: palette too large (${palette.length})`);
  }
  const gifFrames = [];
  const hashes = [];
  for (const small of smallFrames) {
    const indices = new Uint8Array(CELL * CELL);
    for (let y = 0; y < CELL; y++) {
      const sy = y >> 3;
      for (let x = 0; x < CELL; x++) {
        indices[y * CELL + x] = colorIndex.get(small[sy * 32 + (x >> 3)]);
      }
    }
    gifFrames.push(indices);
    const rgba = Buffer.alloc(CELL * CELL * 4);
    for (let p = 0; p < CELL * CELL; p++) {
      const c = palette[indices[p]];
      rgba[p * 4] = c[0];
      rgba[p * 4 + 1] = c[1];
      rgba[p * 4 + 2] = c[2];
      rgba[p * 4 + 3] = 255;
    }
    hashes.push(sha256(rgba));
  }
  const buf = encodeGif({
    frames: gifFrames,
    palette,
    delaysCs: FIRE_DELAYS,
  });
  fs.writeFileSync(path.join(PREVIEW_DIR, name), buf);
  console.log(
    `gif ${name}: ${gifFrames.length} frames, ${palette.length} colors, ${(buf.length / 1024).toFixed(1)} KB`,
  );
  return {
    file: name,
    width: CELL,
    height: CELL,
    frames: FIRE_DELAYS.map((delayCs, i) => ({ delayCs, sha256: hashes[i] })),
  };
}

function fixDirFor(tier, key) {
  if (key === 'east' || key === 'west') {
    return `outputs/wall-sentry-fix/rounds/ew-${tier}-${key}-fix`;
  }
  if (tier === 'tier1') return `outputs/wall-sentry-fix/rounds/t1-${key}-fix`;
  if (key === 'se' || key === 'sw') {
    return `outputs/wall-sentry-fix/rounds/${key}-test-fix-v2`;
  }
  return `outputs/wall-sentry-fix/rounds/${key}-test-fix`;
}

for (const tier of TIERS) {
  const paletteHex = rotManifest.quantized.tiers[tier].palette;
  const pal = paletteHex.map(hexToRgb);
  if (pal.length > MAX_COLORS) throw new Error(`${tier}: palette > ${MAX_COLORS}`);
  for (const { key, dir } of REPAIRED) {
    const fixDir = fixDirFor(tier, key);
    const fixed = [];
    for (let k = 0; k <= 8; k++) {
      fixed.push(
        quantize(decodePng(fs.readFileSync(path.join(fixDir, `frame_0${k}.png`))), pal),
      );
    }
    const fireFrames = [fixed[0], ...fixed.slice(1), fixed[0]];
    fireFrames.forEach((img, i) =>
      assertFrame(img, `${tier}/${dir}/fire/${i}`),
    );
    const sizes = fireFrames.map(bboxOf);
    const dirOut = path.join(OUT_DIR, tier, 'dirs', dir);
    const framesDir = path.join(dirOut, 'frames', 'fire');
    fs.mkdirSync(framesDir, { recursive: true });
    for (const old of fs.readdirSync(framesDir)) {
      if (old.endsWith('.png')) fs.unlinkSync(path.join(framesDir, old));
    }
    fireFrames.forEach((img, i) =>
      fs.writeFileSync(
        path.join(framesDir, `frame_${String(i).padStart(2, '0')}.png`),
        encodePng(img.w, img.h, img.data),
      ),
    );
    fs.writeFileSync(path.join(dirOut, 'wall_sentry_fire_strip.png'), makeStrip(fireFrames));

    // Runtime asset strips: fire (new) + idle (unchanged copy).
    const runtimeDir = path.join(PUBLIC_DIR, tier);
    fs.mkdirSync(runtimeDir, { recursive: true });
    fs.writeFileSync(path.join(runtimeDir, `${dir}_fire.png`), makeStrip(fireFrames));

    // Manifest: fire clip stats from the repaired frames.
    const entry = manifest.tiers[tier].directions[dir];
    const steps = [];
    for (let i = 1; i < fireFrames.length; i++) {
      steps.push(diffCount(fireFrames[i - 1], fireFrames[i]));
    }
    entry.fireSource = 'pixellab-repaired';
    entry.rawFrameCounts.fire = 9;
    entry.fire = { frames: fireFrames.length, stepsPx: steps };
    const idleFramesDir = path.join(dirOut, 'frames', 'idle');
    const idleFiles = fs.readdirSync(idleFramesDir).filter((f) => f.endsWith('.png')).sort();
    const idleImgs = idleFiles.map((f) =>
      decodePng(fs.readFileSync(path.join(idleFramesDir, f))),
    );
    const idleColors = idleImgs.map(countColors);
    const fireColors = fireFrames.map(countColors);
    entry.colors = { idle: idleColors, fire: fireColors };
    entry.maxColors = Math.max(...idleColors, ...fireColors);
    const allSizes = [...idleImgs.map(bboxOf), ...sizes];
    entry.maxSilhouette = {
      w: Math.max(...allSizes.map((s) => s.w)),
      h: Math.max(...allSizes.map((s) => s.h)),
    };
    // Raw job id for this repaired fire clip.
    const doneFile =
      key === 'east' || key === 'west'
        ? `outputs/wall-sentry-8dir-raw/${tier}/${dir}/fire/done.json`
        : tier === 'tier1'
          ? `outputs/wall-sentry-8dir-raw/rounds/t1-${key}/tier1/${dir}/fire/done.json`
          : `outputs/wall-sentry-8dir-raw/rounds/${key}-test/tier2plus/${dir}/fire/done.json`;
    if (fs.existsSync(doneFile)) {
      entry.jobIds.fire = JSON.parse(fs.readFileSync(doneFile, 'utf8')).jobId ?? null;
    }

    const gifName = `8dir_${tier}_${dir}_fire.gif`;
    gifManifest[gifName] = writeGif(gifName, fireFrames);
    console.log(
      `${tier} ${dir}: 10 frames repaired, colors<=${entry.maxColors}, bbox<=${entry.maxSilhouette.w}x${entry.maxSilhouette.h}`,
    );
  }
}

// Copy every idle strip (and any fire strip already built) into the runtime
// asset folder so the game can load all 8 directions for both tiers.
for (const tier of TIERS) {
  const runtimeDir = path.join(PUBLIC_DIR, tier);
  fs.mkdirSync(runtimeDir, { recursive: true });
  for (const dir of ALL_DIRS) {
    for (const clip of ['idle', 'fire']) {
      const src = path.join(OUT_DIR, tier, 'dirs', dir, `wall_sentry_${clip}_strip.png`);
      if (!fs.existsSync(src)) throw new Error(`missing strip: ${src}`);
      fs.copyFileSync(src, path.join(runtimeDir, `${dir}_${clip}.png`));
    }
  }
}

fs.writeFileSync(MANIFEST_FILE, JSON.stringify(manifest, null, 2));
fs.writeFileSync(GIF_MANIFEST, JSON.stringify(gifManifest, null, 2));
console.log(`updated ${MANIFEST_FILE}, ${GIF_MANIFEST}`);
console.log(`runtime assets: ${PUBLIC_DIR}`);
