import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createCanvas, loadImage } from '@napi-rs/canvas';

// Build animated GIFs from the fixed Wall Sentry frame folders.
//  - Idle GIFs: Tier 1 is 4 frames at 4 fps (1.0 s loop); tier 2+ is 2 frames
//    at 2 fps (1.0 s loop). Both loop forever.
//  - Fire GIFs: 10 frames, 12 fps, hold rest pose 1.2 s, loops forever.
//  - Showcase GIFs: one idle loop (1.0 s), then fire, then loop.
// Frames are composited on a dark checker backdrop, scaled 8x nearest-neighbor.
// Exact colors only: every clip uses one global palette (all unique colors < 256).
const OUT_DIR = 'outputs/wall-sentry-final';
const PREVIEW_DIR = path.join(OUT_DIR, 'preview');
const MANIFEST = 'outputs/wall-sentry-fix/gif-manifest.json';

const SCALE = 8;
const CELL = 32 * SCALE;
const BG_A = [0x26, 0x23, 0x1d];
const BG_B = [0x2a, 0x27, 0x20];

function ascii(s) {
  return [...s].map((c) => c.charCodeAt(0));
}

function lzwEncode(indices, minCodeSize) {
  const clearCode = 1 << minCodeSize;
  const eoiCode = clearCode + 1;
  let codeSize = minCodeSize + 1;
  let nextCode = eoiCode + 1;
  const dict = new Map();
  const out = [];
  let bitBuf = 0;
  let bitCount = 0;

  const emit = (code) => {
    bitBuf |= code << bitCount;
    bitCount += codeSize;
    while (bitCount >= 8) {
      out.push(bitBuf & 0xff);
      bitBuf >>>= 8;
      bitCount -= 8;
    }
  };

  emit(clearCode);
  let prefix = indices[0];
  for (let i = 1; i < indices.length; i++) {
    const k = indices[i];
    const key = (prefix << 8) | k;
    const found = dict.get(key);
    if (found !== undefined) {
      prefix = found;
      continue;
    }
    emit(prefix);
    if (nextCode < 4096) {
      dict.set(key, nextCode);
      nextCode++;
      if (nextCode > 1 << codeSize && codeSize < 12) codeSize++;
    } else {
      emit(clearCode);
      dict.clear();
      nextCode = eoiCode + 1;
      codeSize = minCodeSize + 1;
    }
    prefix = k;
  }
  emit(prefix);
  emit(eoiCode);
  if (bitCount > 0) out.push(bitBuf & 0xff);
  return out;
}

function encodeGif({ frames, palette, delaysCs }) {
  let tableSize = 2;
  let bits = 1;
  while (tableSize < palette.length) {
    tableSize <<= 1;
    bits++;
  }
  if (tableSize > 256) throw new Error(`palette too large: ${palette.length}`);
  const minCodeSize = Math.max(2, bits);
  const bytes = [];
  const u16 = (v) => bytes.push(v & 0xff, (v >> 8) & 0xff);

  bytes.push(...ascii('GIF89a'));
  u16(CELL);
  u16(CELL);
  bytes.push(0x80 | 0x70 | (bits - 1), 0, 0);
  for (let i = 0; i < tableSize; i++) {
    const c = palette[i] ?? [0, 0, 0];
    bytes.push(c[0], c[1], c[2]);
  }
  // NETSCAPE2.0 loop extension, repeat forever.
  bytes.push(0x21, 0xff, 0x0b, ...ascii('NETSCAPE2.0'), 0x03, 0x01, 0x00, 0x00, 0x00);

  frames.forEach((indices, i) => {
    const delay = delaysCs[i];
    // Graphic control extension: disposal = 1 (keep), no transparency.
    bytes.push(0x21, 0xf9, 0x04, 0x04, delay & 0xff, (delay >> 8) & 0xff, 0x00, 0x00);
    bytes.push(0x2c);
    u16(0);
    u16(0);
    u16(CELL);
    u16(CELL);
    bytes.push(0x00);
    bytes.push(minCodeSize);
    const data = lzwEncode(indices, minCodeSize);
    for (let p = 0; p < data.length; p += 255) {
      const chunk = data.slice(p, p + 255);
      bytes.push(chunk.length, ...chunk);
    }
    bytes.push(0x00);
  });
  bytes.push(0x3b);
  return Buffer.from(bytes);
}

async function loadClip(tier, clip) {
  const dir = path.join(OUT_DIR, tier, 'frames', clip);
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.png')).sort();
  const frames = [];
  for (const f of files) {
    const img = await loadImage(path.join(dir, f));
    const c = createCanvas(32, 32);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#26231d';
    ctx.fillRect(0, 0, 32, 32);
    ctx.drawImage(img, 0, 0);
    frames.push(ctx.getImageData(0, 0, 32, 32).data);
  }
  return frames;
}

// Composite a 32x32 RGBA frame on the checker backdrop, then scale 8x.
function buildFrame(rgba) {
  const small = new Uint32Array(32 * 32);
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const i = (y * 32 + x) * 4;
      const a = rgba[i + 3];
      const bg = ((x >> 2) + (y >> 2)) & 1 ? BG_B : BG_A;
      const r = Math.round((rgba[i] * a + bg[0] * (255 - a)) / 255);
      const g = Math.round((rgba[i + 1] * a + bg[1] * (255 - a)) / 255);
      const b = Math.round((rgba[i + 2] * a + bg[2] * (255 - a)) / 255);
      small[y * 32 + x] = (r << 16) | (g << 8) | b;
    }
  }
  return small;
}

function delayPattern(frameCount, pattern) {
  return Array.from({ length: frameCount }, (_, i) => pattern[i % pattern.length]);
}

// Idle: 1.0 s loop per tier. Fire: 12 fps (8,8,9 cs) plus a rest hold.
const IDLE_DELAYS = { tier1: () => delayPattern(4, [25]), tier2plus: () => delayPattern(2, [50]) };
const FIRE_DELAYS = (holdCs) => {
  const d = delayPattern(10, [8, 8, 9]);
  d[9] = holdCs;
  return d;
};

async function writeGif(name, frameRgbas, delaysCs) {
  // Exact global palette over all frames of this GIF.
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
  // Register backdrop colors first, then every sprite color.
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
    // Hash of the opaque RGB pixels the browser should decode.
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
  const file = path.join(PREVIEW_DIR, name);
  fs.writeFileSync(file, buf);
  const totalCs = delaysCs.reduce((a, b) => a + b, 0);
  console.log(`${name}: ${gifFrames.length} frames, ${palette.length} colors, ${(buf.length / 1024).toFixed(1)} KB, ${(totalCs / 100).toFixed(2)} s`);
  return { file: name, width: CELL, height: CELL, frames: delaysCs.map((cs, i) => ({ delayCs: cs, sha256: hashes[i] })) };
}

const manifest = {};
for (const tier of ['tier1', 'tier2plus']) {
  const idle = await loadClip(tier, 'idle');
  const fire = await loadClip(tier, 'fire');
  const idleDelays = IDLE_DELAYS[tier]();
  manifest[`${tier}_idle.gif`] = await writeGif(`${tier}_idle.gif`, idle, idleDelays);
  manifest[`${tier}_fire.gif`] = await writeGif(`${tier}_fire.gif`, fire, FIRE_DELAYS(120));
  // Showcase: idle once (1.0 s), fire (1.08 s) + rest hold (0.8 s), then loop.
  const showcaseDelays = [...idleDelays, ...FIRE_DELAYS(80)];
  manifest[`${tier}_showcase.gif`] = await writeGif(`${tier}_showcase.gif`, [...idle, ...fire], showcaseDelays);
}
fs.writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2));
console.log(`manifest: ${MANIFEST}`);
