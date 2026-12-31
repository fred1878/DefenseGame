import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { CELL, encodeGif, buildFrame, BG_A, BG_B } from './gif-lib.mjs';

// Build a raw test GIF (and optional zoom sheet) from a PixelLab round clip.
// The sequence is: rest echo (frame_00), raw frames 1..8, rest hold.
// No palette cleanup and no fit are applied here: this is the raw output.
// Dependency-free: PNG decode/encode via node:zlib.
//
// Usage:
//   node outputs/wall-sentry-fix/gif-raw-test.mjs \
//     --raw <round clip dir> --out <gif file name> [--sheet <png path>]

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function decodePng(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('not a PNG');
  let off = 8;
  let w = 0, h = 0, depth = 0, colorType = 0, interlace = 0;
  const idat = [];
  let plte = null, trns = null;
  while (off < buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString('ascii', off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    off += 12 + len;
    if (type === 'IHDR') {
      w = data.readUInt32BE(0); h = data.readUInt32BE(4); depth = data[8]; colorType = data[9]; interlace = data[12];
    } else if (type === 'PLTE') plte = data;
    else if (type === 'tRNS') trns = data;
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
  }
  if (depth !== 8 || interlace !== 0) throw new Error(`unsupported PNG: depth=${depth} interlace=${interlace}`);
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[colorType];
  if (!channels) throw new Error(`unsupported color type ${colorType}`);
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = w * channels;
  const out = Buffer.alloc(stride * h);
  let p = 0;
  for (let y = 0; y < h; y++) {
    const ft = raw[p++];
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? out[y * stride + x - channels] : 0;
      const b = y > 0 ? out[(y - 1) * stride + x] : 0;
      const c = x >= channels && y > 0 ? out[(y - 1) * stride + x - channels] : 0;
      let v = raw[p++];
      if (ft === 1) v += a;
      else if (ft === 2) v += b;
      else if (ft === 3) v += (a + b) >> 1;
      else if (ft === 4) {
        const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      out[y * stride + x] = v & 0xff;
    }
  }
  const data = Buffer.alloc(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    let r, g, b, a = 255;
    if (colorType === 0) r = g = b = out[i];
    else if (colorType === 2) { r = out[i * 3]; g = out[i * 3 + 1]; b = out[i * 3 + 2]; }
    else if (colorType === 3) {
      const pi = out[i];
      r = plte[pi * 3]; g = plte[pi * 3 + 1]; b = plte[pi * 3 + 2];
      if (trns && pi < trns.length) a = trns[pi];
    } else if (colorType === 4) { r = g = b = out[i * 2]; a = out[i * 2 + 1]; }
    else { r = out[i * 4]; g = out[i * 4 + 1]; b = out[i * 4 + 2]; a = out[i * 4 + 3]; }
    data[i * 4] = r; data[i * 4 + 1] = g; data[i * 4 + 2] = b; data[i * 4 + 3] = a;
  }
  return { w, h, data };
}
function encodePng(w, h, rgba) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const stride = w * 4;
  const raw = Buffer.alloc((stride + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (stride + 1)] = 0;
    Buffer.from(rgba.buffer, rgba.byteOffset + y * stride, stride).copy(raw, y * (stride + 1) + 1);
  }
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

const args = {};
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if (!a.startsWith('--')) throw new Error(`unexpected arg: ${a}`);
  args[a.slice(2)] = process.argv[i + 1];
  i++;
}
if (!args.raw) throw new Error('need --raw <clip dir>');
const outName = args.out || 'test_raw.gif';
const PREVIEW_DIR = 'outputs/wall-sentry-final/preview';
const rawFiles = fs
  .readdirSync(args.raw)
  .filter((f) => /^frame_\d+\.png$/.test(f))
  .sort()
  .map((f) => path.join(args.raw, f));
if (rawFiles.length < 2) throw new Error('need at least 2 raw frames');

const raw = rawFiles.map((f) => decodePng(fs.readFileSync(f)));
raw.forEach((r, i) => {
  if (r.w !== 32 || r.h !== 32) throw new Error(`raw frame ${i} is ${r.w}x${r.h}, expected 32x32`);
});

function pixel(rgba, x, y) {
  const i = (y * rgba.w + x) * 4;
  return [rgba.data[i], rgba.data[i + 1], rgba.data[i + 2], rgba.data[i + 3]];
}
function stats(rgba) {
  const colors = new Map();
  let opaque = 0;
  let minX = 1e9, minY = 1e9, maxX = -1, maxY = -1;
  let cx = 0, cy = 0;
  let bn = 0, bx = 0, by = 0, far = null;
  for (let y = 0; y < rgba.h; y++) {
    for (let x = 0; x < rgba.w; x++) {
      const c = pixel(rgba, x, y);
      if (c[3] < 128) continue;
      opaque++;
      cx += x; cy += y;
      minX = Math.min(minX, x); maxX = Math.max(maxX, x);
      minY = Math.min(minY, y); maxY = Math.max(maxY, y);
      const key = `${c[0]},${c[1]},${c[2]}`;
      colors.set(key, (colors.get(key) || 0) + 1);
      if (Math.min(c[0], c[1], c[2]) > 170) { bn++; bx += x; by += y; }
    }
  }
  if (bn) {
    const mcx = cx / opaque, mcy = cy / opaque;
    for (let y = 0; y < rgba.h; y++) {
      for (let x = 0; x < rgba.w; x++) {
        const c = pixel(rgba, x, y);
        if (c[3] < 128 || Math.min(c[0], c[1], c[2]) <= 170) continue;
        const dx = x - mcx, dy = y - mcy;
        const d2 = dx * dx + dy * dy;
        if (!far || d2 > far.d2) far = { d2, x, y, dx: +dx.toFixed(1), dy: +dy.toFixed(1) };
      }
    }
  }
  return {
    opaque,
    colors: colors.size,
    bbox: opaque ? `${maxX - minX + 1}x${maxY - minY + 1} @(${minX},${minY})` : 'none',
    centroid: opaque ? `${(cx / opaque).toFixed(2)},${(cy / opaque).toFixed(2)}` : 'none',
    bright: bn ? `${bn}px @(${(bx / bn).toFixed(1)},${(by / bn).toFixed(1)}) far(${far.x},${far.y}) d(${far.dx},${far.dy})` : 'none',
  };
}
function diffCount(a, b, tol = 24) {
  let n = 0;
  let minX = 1e9, minY = 1e9, maxX = -1, maxY = -1;
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const ca = pixel(a, x, y), cb = pixel(b, x, y);
      const ta = ca[3] < 128, tb = cb[3] < 128;
      const changed = ta !== tb || (!ta && Math.abs(ca[0] - cb[0]) + Math.abs(ca[1] - cb[1]) + Math.abs(ca[2] - cb[2]) > tol);
      if (!changed) continue;
      n++;
      minX = Math.min(minX, x); maxX = Math.max(maxX, x);
      minY = Math.min(minY, y); maxY = Math.max(maxY, y);
    }
  }
  return { n, bbox: n ? `${maxX - minX + 1}x${maxY - minY + 1} @(${minX},${minY})` : '-' };
}

// Timeline: frame_00 is the echo of the rest still. Then frames 1..8, then a
// final rest hold using frame_00 again.
const timeline = [...raw.map((_, i) => i), 0];
const delaysCs = [8, 8, 9, 8, 8, 9, 8, 8, 9, 120];

console.log(`raw frames: ${raw.length}`);
raw.forEach((r, i) => console.log(`frame_${String(i).padStart(2, '0')}:`, JSON.stringify(stats(r))));
console.log('steps (sum RGB diff > 24):');
for (let i = 1; i < timeline.length; i++) {
  console.log(`  f${timeline[i - 1]} -> f${timeline[i]}:`, JSON.stringify(diffCount(raw[timeline[i - 1]], raw[timeline[i]])));
}

// GIF, same palette/encoder path as the other preview GIFs.
{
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
  const smallFrames = timeline.map((i) => buildFrame(raw[i].data));
  idxFor((BG_A[0] << 16) | (BG_A[1] << 8) | BG_A[2]);
  idxFor((BG_B[0] << 16) | (BG_B[1] << 8) | BG_B[2]);
  for (const small of smallFrames) for (const rgb of small) idxFor(rgb);
  if (palette.length > 255) throw new Error(`palette too large (${palette.length})`);
  const gifFrames = [];
  for (const small of smallFrames) {
    const indices = new Uint8Array(CELL * CELL);
    for (let y = 0; y < CELL; y++) {
      const sy = y >> 3;
      for (let x = 0; x < CELL; x++) indices[y * CELL + x] = colorIndex.get(small[sy * 32 + (x >> 3)]);
    }
    gifFrames.push(indices);
  }
  const buf = encodeGif({ frames: gifFrames, palette, delaysCs });
  fs.writeFileSync(path.join(PREVIEW_DIR, outName), buf);
  console.log(`${outName}: ${gifFrames.length} frames, ${palette.length} colors, ${(buf.length / 1024).toFixed(1)} KB`);
}

// Optional zoom sheet for review: 5 columns, 2 rows.
// Order: rest, raw 1..4 (top row); raw 5..8, rest hold (bottom row).
if (args.sheet) {
  const Z = Number(args.zoom || 6);
  const TILE = 32 * Z;
  const GAP = 8;
  const BORDER = 2;
  const cols = Number(args.cols || 5);
  const rows = Math.ceil((args.files ? args.files.split(',').length : timeline.length) / cols);
  const W = GAP + cols * (TILE + GAP);
  const H = GAP + rows * (TILE + GAP);
  const out = Buffer.alloc(W * H * 4, 0);
  for (let i = 0; i < W * H; i++) {
    out[i * 4] = 0x1b; out[i * 4 + 1] = 0x19; out[i * 4 + 2] = 0x16; out[i * 4 + 3] = 255;
  }
  const put = (x, y, r, g, b) => {
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const i = (y * W + x) * 4;
    out[i] = r; out[i + 1] = g; out[i + 2] = b; out[i + 3] = 255;
  };
  const compareFiles = args.files ? args.files.split(',') : null;
  const sheetFrames = compareFiles
    ? compareFiles.map((f) => decodePng(fs.readFileSync(f)))
    : timeline.map((i) => raw[i]);
  const sheetCount = sheetFrames.length;
  const sheetRows = Math.ceil(sheetCount / cols);
  for (let k = 0; k < sheetCount; k++) {
    const col = k % cols, row = Math.floor(k / cols);
    const ox = GAP + col * (TILE + GAP), oy = GAP + row * (TILE + GAP);
    // Frame border.
    for (let by = oy - BORDER; by < oy + TILE + BORDER; by++) {
      for (let bx = ox - BORDER; bx < ox + TILE + BORDER; bx++) {
        const edge = bx < ox || bx >= ox + TILE || by < oy || by >= oy + TILE;
        if (edge) put(bx, by, 0x44, 0x40, 0x3a);
      }
    }
    for (let ty = 0; ty < 32; ty++) {
      for (let tx = 0; tx < 32; tx++) {
        const c = pixel(sheetFrames[k], tx, ty);
        const bg = ((tx >> 2) + (ty >> 2)) & 1 ? BG_B : BG_A;
        const a = c[3] / 255;
        const r = Math.round(c[0] * a + bg[0] * (1 - a));
        const g = Math.round(c[1] * a + bg[1] * (1 - a));
        const b = Math.round(c[2] * a + bg[2] * (1 - a));
        for (let yy = 0; yy < Z; yy++) for (let xx = 0; xx < Z; xx++) put(ox + tx * Z + xx, oy + ty * Z + yy, r, g, b);
      }
    }
  }
  fs.mkdirSync(path.dirname(args.sheet), { recursive: true });
  fs.writeFileSync(args.sheet, encodePng(W, H, out));
  console.log(`sheet: ${args.sheet} (${W}x${H})`);
}
