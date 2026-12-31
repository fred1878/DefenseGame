// Shared GIF89a encoder helpers for the Wall Sentry preview GIFs.
// Dependency-free: palette-indexed LZW, 256x256 canvas, 8x nearest-neighbor.
export const SCALE = 8;
export const CELL = 32 * SCALE;
export const BG_A = [0x26, 0x23, 0x1d];
export const BG_B = [0x2a, 0x27, 0x20];

function ascii(s) {
  return [...s].map((c) => c.charCodeAt(0));
}

export function lzwEncode(indices, minCodeSize) {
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

export function encodeGif({ frames, palette, delaysCs }) {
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

// Composite a 32x32 RGBA frame on the checker backdrop, then scale 8x.
export function buildFrame(rgba) {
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
