import fs from 'node:fs';
import crypto from 'node:crypto';

// Independent GIF parser + LZW decoder used to check the generated GIFs.
// It is deliberately written from the GIF89a spec, not shared with the encoder.
function parseGif(buf) {
  let p = 0;
  const u16 = () => { const v = buf[p] | (buf[p + 1] << 8); p += 2; return v; };
  const header = buf.slice(0, 6).toString('latin1');
  p = 6;
  if (header !== 'GIF89a' && header !== 'GIF87a') throw new Error(`bad header ${header}`);
  const width = u16();
  const height = u16();
  const packed = buf[p++];
  const bgIndex = buf[p++];
  const aspect = buf[p++];
  let gct = null;
  if (packed & 0x80) {
    const n = 1 << ((packed & 7) + 1);
    gct = [];
    for (let i = 0; i < n; i++) { gct.push([buf[p], buf[p + 1], buf[p + 2]]); p += 3; }
  }
  const readSubBlocks = () => {
    const parts = [];
    for (;;) {
      const len = buf[p++];
      if (len === 0) break;
      parts.push(buf.subarray(p, p + len));
      p += len;
    }
    return Buffer.concat(parts);
  };

  const frames = [];
  const delays = [];
  const loopBlocks = [];
  let pending = { disposal: 0, transparent: false, transparentIndex: 0, delayCs: 0 };
  for (;;) {
    const b = buf[p++];
    if (b === 0x3b) break;
    if (b === 0x21) {
      const label = buf[p++];
      if (label === 0xf9) {
        const size = buf[p++];
        if (size !== 4) throw new Error(`bad GCE size ${size}`);
        const gpacked = buf[p++];
        pending = {
          disposal: (gpacked >> 2) & 7,
          transparent: (gpacked & 1) === 1,
          transparentIndex: buf[p + 2],
          delayCs: buf[p] | (buf[p + 1] << 8),
        };
        p += 3;
        if (buf[p++] !== 0) throw new Error('GCE not terminated');
      } else if (label === 0xff) {
        const size = buf[p++];
        const app = buf.slice(p, p + size).toString('latin1');
        p += size;
        const data = readSubBlocks();
        if (app === 'NETSCAPE2.0') loopBlocks.push(data);
      } else {
        // Application/text/comment extension: skip sub-blocks.
        if (label === 0x01) p += 13;
        readSubBlocks();
      }
      continue;
    }
    if (b !== 0x2c) throw new Error(`unexpected block 0x${b.toString(16)} at ${p - 1}`);
    const x = u16(), y = u16(), w = u16(), h = u16();
    const ipacked = buf[p++];
    let lct = null;
    if (ipacked & 0x80) {
      const n = 1 << ((ipacked & 7) + 1);
      lct = [];
      for (let i = 0; i < n; i++) { lct.push([buf[p], buf[p + 1], buf[p + 2]]); p += 3; }
    }
    const interlaced = (ipacked & 0x40) !== 0;
    const minCodeSize = buf[p++];
    const lzw = readSubBlocks();
    frames.push({ x, y, w, h, interlaced, palette: lct ?? gct, minCodeSize, lzw, ...pending });
    delays.push(pending.delayCs);
    pending = { disposal: 0, transparent: false, transparentIndex: 0, delayCs: 0 };
  }
  if (p !== buf.length) throw new Error(`trailing bytes: ${buf.length - p}`);
  return { header, width, height, gct, frames, delays, loopBlocks };
}

function lzwDecode(data, minCodeSize, pixelCount) {
  const clear = 1 << minCodeSize;
  const eoi = clear + 1;
  let dict = [];
  let codeSize = minCodeSize + 1;
  const reset = () => {
    dict = Array.from({ length: clear }, (_, i) => [i]);
    dict.length = clear + 2;
    codeSize = minCodeSize + 1;
  };
  reset();
  let bitPos = 0;
  const readCode = () => {
    let code = 0;
    for (let i = 0; i < codeSize; i++) {
      const byteIdx = bitPos >> 3;
      if (byteIdx >= data.length) throw new Error('LZW stream ended early');
      code |= ((data[byteIdx] >> (bitPos & 7)) & 1) << i;
      bitPos++;
    }
    return code;
  };
  const out = [];
  let prev = null;
  for (;;) {
    if (out.length >= pixelCount) break;
    const code = readCode();
    if (code === clear) { reset(); prev = null; continue; }
    if (code === eoi) break;
    let entry;
    if (code < dict.length && dict[code]) entry = dict[code];
    else if (code === dict.length && prev) entry = [...prev, prev[0]];
    else throw new Error(`invalid LZW code ${code} (table ${dict.length}, codeSize ${codeSize})`);
    for (const v of entry) out.push(v);
    if (prev) {
      dict.push([...prev, entry[0]]);
      if (dict.length === 1 << codeSize && codeSize < 12) codeSize++;
    }
    prev = entry;
  }
  if (out.length !== pixelCount) throw new Error(`decoded ${out.length} pixels, expected ${pixelCount}`);
  return out;
}

function decodeToRgba(gif, expectedWidth, expectedHeight) {
  // Full-canvas state, frame-by-frame, honoring disposal 1/2/3 and transparency.
  const W = gif.width, H = gif.height;
  if (W !== expectedWidth || H !== expectedHeight) throw new Error(`canvas ${W}x${H}`);
  let canvas = new Uint8Array(W * H * 4).fill(0);
  let prevCanvas = null;
  const out = [];
  for (let fi = 0; fi < gif.frames.length; fi++) {
    const f = gif.frames[fi];
    if (f.disposal === 3) prevCanvas = canvas.slice();
    const pixels = lzwDecode(f.lzw, f.minCodeSize, f.w * f.h);
    const rows = f.interlaced
      ? (() => {
          const order = [];
          for (const [start, step] of [[0, 8], [4, 8], [2, 4], [1, 2]]) for (let y = start; y < f.h; y += step) order.push(y);
          return order;
        })()
      : Array.from({ length: f.h }, (_, i) => i);
    for (let row = 0; row < f.h; row++) {
      const destY = f.y + rows[row];
      for (let col = 0; col < f.w; col++) {
        const idx = pixels[row * f.w + col];
        if (f.transparent && idx === f.transparentIndex) continue;
        const c = f.palette[idx];
        if (!c) throw new Error(`palette index ${idx} out of range`);
        const di = (destY * W + f.x + col) * 4;
        canvas[di] = c[0]; canvas[di + 1] = c[1]; canvas[di + 2] = c[2]; canvas[di + 3] = 255;
      }
    }
    out.push(Buffer.from(canvas));
    if (f.disposal === 2) {
      for (let yy = f.y; yy < f.y + f.h; yy++) for (let xx = f.x; xx < f.x + f.w; xx++) {
        const di = (yy * W + xx) * 4;
        canvas[di] = 0; canvas[di + 1] = 0; canvas[di + 2] = 0; canvas[di + 3] = 0;
      }
    } else if (f.disposal === 3 && prevCanvas) {
      canvas = prevCanvas;
    }
  }
  return out;
}

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

// Control: decode the known-good animated Wikimedia GIF if it is reachable.
const CONTROL = 'https://upload.wikimedia.org/wikipedia/commons/2/2c/Rotating_earth_%28large%29.gif';
if (process.argv[2] === '--control') {
  const r = await fetch(CONTROL);
  const buf = Buffer.from(await r.arrayBuffer());
  const gif = parseGif(buf);
  const frames = decodeToRgba(gif, gif.width, gif.height);
  console.log(`control: ${gif.header} ${gif.width}x${gif.height}, ${gif.frames.length} frames, delays[0..4]=${gif.delays.slice(0, 5)}, decoded ${frames.length} frames, sha[0]=${sha256(frames[0]).slice(0, 12)}`);
}

const manifests = ['outputs/wall-sentry-fix/gif-manifest.json', 'outputs/wall-sentry-fix/8dir-gif-manifest.json'];
let ok = true;
let total = 0;
for (const manifestFile of manifests) {
  if (!fs.existsSync(manifestFile)) continue;
  const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
  for (const [name, exp] of Object.entries(manifest)) {
    total++;
    const file = `outputs/wall-sentry-final/preview/${name}`;
    try {
      const gif = parseGif(fs.readFileSync(file));
      const frames = decodeToRgba(gif, 256, 256);
      const hashes = frames.map(sha256);
      const mismatches = exp.frames.map((f, i) => (f.sha256 === hashes[i] ? -1 : i)).filter((i) => i >= 0);
      const delaysOk = gif.delays.length === exp.frames.length && exp.frames.every((f, i) => f.delayCs === gif.delays[i]);
      const loopOk = gif.loopBlocks.length === 1 && gif.loopBlocks[0].length === 3 && gif.loopBlocks[0][1] === 0 && gif.loopBlocks[0][2] === 0;
      const pass = frames.length === exp.frames.length && mismatches.length === 0 && delaysOk && loopOk;
      if (!pass) ok = false;
      console.log(`${pass ? 'PASS' : 'FAIL'} ${name}: frames=${frames.length}/${exp.frames.length} delaysOk=${delaysOk} loop=${loopOk} hashMismatch=[${mismatches.join(',')}]`);
    } catch (e) {
      ok = false;
      console.log(`FAIL ${name}: ${e.message}`);
    }
  }
}
console.log(`${ok ? 'ALL PASS' : 'FAILURES'} (${total} GIFs)`);
if (!ok) process.exitCode = 1;
