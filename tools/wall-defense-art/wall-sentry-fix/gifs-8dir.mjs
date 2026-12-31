import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { CELL, BG_A, BG_B, encodeGif, buildFrame } from './gif-lib.mjs';

// Build 8-direction idle and fire GIFs from the processed per-direction frames.
// Idle loops once per second (4 frames at 4 fps, 2 frames at 2 fps, or a
// static 1.0 s hold). Fire plays 10 frames at 12 fps, rests, then loops.
const OUT_DIR = 'outputs/wall-sentry-final';
const PREVIEW_DIR = path.join(OUT_DIR, 'preview');
const MANIFEST_FILE = 'outputs/wall-sentry-final/8dir-anim-manifest.json';
const GIF_MANIFEST = 'outputs/wall-sentry-fix/8dir-gif-manifest.json';

const manifest = JSON.parse(fs.readFileSync(MANIFEST_FILE, 'utf8'));

async function loadClip(tier, dir, clip) {
  const framesDir = path.join(OUT_DIR, tier, 'dirs', dir, 'frames', clip);
  const files = fs.readdirSync(framesDir).filter((f) => f.endsWith('.png')).sort();
  const frames = [];
  for (const f of files) {
    const img = await loadImage(path.join(framesDir, f));
    const c = createCanvas(32, 32);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#26231d';
    ctx.fillRect(0, 0, 32, 32);
    ctx.drawImage(img, 0, 0);
    frames.push(ctx.getImageData(0, 0, 32, 32).data);
  }
  return frames;
}

async function writeGif(name, frameRgbas, delaysCs) {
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
  const smallFrames = frameRgbas.map(buildFrame);
  idxFor((BG_A[0] << 16) | (BG_A[1] << 8) | BG_A[2]);
  idxFor((BG_B[0] << 16) | (BG_B[1] << 8) | BG_B[2]);
  for (const small of smallFrames) for (const rgb of small) idxFor(rgb);
  if (palette.length > 256) throw new Error(`${name}: palette too large (${palette.length})`);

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
    hashes.push(crypto.createHash('sha256').update(rgba).digest('hex'));
  }

  const buf = encodeGif({ frames: gifFrames, palette, delaysCs });
  fs.writeFileSync(path.join(PREVIEW_DIR, name), buf);
  const totalCs = delaysCs.reduce((a, b) => a + b, 0);
  console.log(`${name}: ${gifFrames.length} frames, ${palette.length} colors, ${(buf.length / 1024).toFixed(1)} KB, ${(totalCs / 100).toFixed(2)} s`);
  return { file: name, width: CELL, height: CELL, frames: delaysCs.map((cs, i) => ({ delayCs: cs, sha256: hashes[i] })) };
}

const fireDelays = (holdCs) => {
  const d = Array.from({ length: 10 }, (_, i) => [8, 8, 9][i % 3]);
  d[9] = holdCs;
  return d;
};

const gifManifest = {};
for (const tier of Object.keys(manifest.tiers)) {
  const tierInfo = manifest.tiers[tier];
  for (const dir of manifest.directions) {
    const dirInfo = tierInfo.directions[dir];
    const idle = await loadClip(tier, dir, 'idle');
    const fire = await loadClip(tier, dir, 'fire');
    gifManifest[`8dir_${tier}_${dir}_idle.gif`] = await writeGif(
      `8dir_${tier}_${dir}_idle.gif`,
      idle,
      dirInfo.idle.delaysCs,
    );
    gifManifest[`8dir_${tier}_${dir}_fire.gif`] = await writeGif(
      `8dir_${tier}_${dir}_fire.gif`,
      fire,
      fireDelays(120),
    );
  }
}
fs.writeFileSync(GIF_MANIFEST, JSON.stringify(gifManifest, null, 2));
console.log(`manifest: ${GIF_MANIFEST}`);
