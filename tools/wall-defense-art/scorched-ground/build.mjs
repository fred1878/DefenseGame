import fs from 'node:fs';
import path from 'node:path';
import { createCanvas, loadImage, GlobalFonts } from '@napi-rs/canvas';
import { CELL, encodeGif } from '../wall-sentry-fix/gif-lib.mjs';

GlobalFonts.registerFromPath('public/fonts/pixelify-sans/PixelifySans-Variable.ttf', 'Pixelify Sans');

// Build the Scorched Ground tiles and ember overlay from the PixelLab raw tiles.
//  - Four 64x64 tiles: two scorched floor tiles and two scorched road tiles.
//    Tiles are opaque, quantized to the char/ash/ember palette.
//  - Four 64x64 edge tiles: the same art with a ragged dithered top fringe
//    (hard alpha) so the outer rows of the scorched strip blend into the
//    normal map instead of ending in a straight line.
//  - One shared 4-frame ember overlay loop at 4 fps (64x64, hard alpha, drawn
//    locally in this script: sparse 1-2 px embers so the field stays readable).
//  - Every tile frame: one shared 12-color-or-fewer palette.
const OUT_DIR = 'outputs/scorched-ground';
const RAW_DIR = path.join(OUT_DIR, 'raw');
const FINAL_DIR = path.join(OUT_DIR, 'final');
const PREVIEW_DIR = path.join(OUT_DIR, 'preview');
const PUBLIC_DIR = 'public/assets/sprites/scorched_ground';
const SIZE = 64;
const MAX_COLORS = 12;
const ALPHA_THRESHOLD = 128;
const EMBER_FRAMES = 4;
const EMBER_FPS = 4;
const EMBER_MAX_PIXELS = 160;

const TILES = [
  { id: 'tile_00', role: 'floor', label: 'tile_00 · floor' },
  { id: 'tile_01', role: 'floor', label: 'tile_01 · floor' },
  { id: 'tile_02', role: 'road', label: 'tile_02 · road' },
  { id: 'tile_03', role: 'road', label: 'tile_03 · road' },
];

// Scorched Ground palette: char base, cracks, ash and a faint ember glow.
// Accent colors from the spec: cracks #080605, char #17120e, ash #3a332b,
// ember glow #d97a2b, with a few in-between shades for pixel-art shading.
// Tiles map almost every pixel to the char/ash ramp. Only the strongest hot
// pixels keep an ember color, capped per tile so the field stays readable.
const CHAR_ASH_PALETTE_HEX = [
  '#080605', // cracks
  '#0f0b09', // deep char
  '#17120e', // char base
  '#211a14', // char light
  '#2c251e', // ash shadow
  '#3a332b', // ash
  '#4f463b', // ash light
];
const EMBER_PALETTE_HEX = [
  '#7a421f', // ember dim
  '#a65a22', // ember mid
  '#d97a2b', // ember glow
];
const TILE_PALETTE_HEX = [...CHAR_ASH_PALETTE_HEX, ...EMBER_PALETTE_HEX];
const toRgb = (h) => [
  parseInt(h.slice(1, 3), 16),
  parseInt(h.slice(3, 5), 16),
  parseInt(h.slice(5, 7), 16),
];
const CHAR_ASH_PALETTE = CHAR_ASH_PALETTE_HEX.map(toRgb);
const EMBER_TILE_PALETTE = EMBER_PALETTE_HEX.map(toRgb);
if (TILE_PALETTE_HEX.length > MAX_COLORS) {
  throw new Error(`palette has ${TILE_PALETTE_HEX.length} colors`);
}
/** Most hot pixels a tile may keep, so embers stay sparse on the field. */
const MAX_TILE_EMBER_PX = 40;

const C = (hex) => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
];
const EMBER_DIM = C('#7a421f');
const EMBER_MID = C('#a65a22');
const EMBER_GLOW = C('#d97a2b');
const EMBER_TRANSPARENT = [0, 0, 0, 0];

// Sparse embers per 64x64 tile. Kept away from the edges so tiles repeat
// cleanly, and small so the overlay stays subtle.
const EMBERS = [
  { x: 12, y: 14, size: 2, phase: 0 },
  { x: 44, y: 10, size: 1, phase: 1 },
  { x: 27, y: 31, size: 2, phase: 2 },
  { x: 52, y: 41, size: 1, phase: 3 },
  { x: 17, y: 50, size: 1, phase: 1 },
  { x: 39, y: 55, size: 2, phase: 0 },
];
// Brightness level per loop step, rotated per ember by its phase.
const EMBER_LEVELS = [2, 3, 2, 1];

async function loadImageData(file) {
  const img = await loadImage(file);
  if (img.width !== SIZE || img.height !== SIZE) {
    throw new Error(`${file}: expected ${SIZE}x${SIZE}, got ${img.width}x${img.height}`);
  }
  const c = createCanvas(SIZE, SIZE);
  const ctx = c.getContext('2d');
  ctx.drawImage(img, 0, 0);
  return ctx.getImageData(0, 0, SIZE, SIZE).data;
}

function nearestColor(r, g, b, palette) {
  let best = palette[0];
  let bd = Infinity;
  for (const c of palette) {
    const d = (c[0] - r) ** 2 + (c[1] - g) ** 2 + (c[2] - b) ** 2;
    if (d < bd) {
      bd = d;
      best = c;
    }
  }
  return best;
}

function quantizeTile(raw, label) {
  // Find the hottest pixels (strong orange: high red, low blue) and keep only
  // the strongest few as embers. Every other pixel maps to the char/ash ramp.
  const hotAt = new Map();
  for (let i = 0; i < raw.length; i += 4) {
    if (raw[i + 3] < ALPHA_THRESHOLD) {
      throw new Error(`${label}: tile has a transparent pixel`);
    }
    const r = raw[i];
    const g = raw[i + 1];
    const b = raw[i + 2];
    const heat = r - b;
    if (r > 120 && heat > 55 && r > g * 1.15) {
      hotAt.set(i, { i, score: heat + r, r });
    }
  }
  const hotPx = hotAt.size;
  // Group hot pixels into 4-neighbor blobs and drop big blobs (for example a
  // painted flame streak), so only small isolated embers survive.
  const seen = new Set();
  const emberCandidates = [];
  for (const key of hotAt.keys()) {
    if (seen.has(key)) continue;
    const stack = [key];
    const blob = [];
    seen.add(key);
    while (stack.length > 0) {
      const i = stack.pop();
      blob.push(hotAt.get(i));
      const x = (i / 4) % SIZE;
      const y = Math.floor(i / 4 / SIZE);
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= SIZE || ny >= SIZE) continue;
        const ni = (ny * SIZE + nx) * 4;
        if (!hotAt.has(ni) || seen.has(ni)) continue;
        seen.add(ni);
        stack.push(ni);
      }
    }
    if (blob.length > 6) continue;
    emberCandidates.push(...blob);
  }
  emberCandidates.sort((a, b) => b.score - a.score);
  const kept = emberCandidates.slice(0, MAX_TILE_EMBER_PX);
  const emberAt = new Map();
  for (let k = 0; k < kept.length; k++) {
    const third = Math.floor((k * 3) / Math.max(1, kept.length));
    emberAt.set(kept[k].i, EMBER_TILE_PALETTE[Math.min(2, 2 - third)]);
  }
  const out = new Uint8ClampedArray(SIZE * SIZE * 4);
  for (let i = 0; i < raw.length; i += 4) {
    const c = emberAt.get(i) ?? nearestColor(raw[i], raw[i + 1], raw[i + 2], CHAR_ASH_PALETTE);
    out[i] = c[0];
    out[i + 1] = c[1];
    out[i + 2] = c[2];
    out[i + 3] = 255;
  }
  return { data: out, emberPx: kept.length, hotPx };
}

function hash01(x, y, seed) {
  let h = Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263) ^ seed;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smooth 1D value noise in [0, 1] along the tile width. */
function smoothNoise(t, seed) {
  const i = Math.floor(t);
  const f = t - i;
  const a = hash01(i, 0, seed);
  const b = hash01(i + 1, 0, seed);
  const u = f * f * (3 - 2 * f);
  return a + (b - a) * u;
}

/**
 * Top-edge fringe mask: 1 = opaque scorched pixel, 0 = transparent. The
 * boundary wanders along x and has a ragged dithered band, like the map's own
 * grass/dirt shoulder tiles. Hard alpha only.
 */
function edgeMask(seed) {
  const mask = new Uint8Array(SIZE * SIZE);
  const depthAt = (x) =>
    14 + 4.5 * smoothNoise(x / 10, seed) + 2.5 * smoothNoise(x / 4.5, seed + 31);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const depth = depthAt(x);
      const jitter = (hash01(x, y, seed + 101) - 0.5) * 7;
      let field = y - depth + jitter;
      // Extra holes inside the scorch just past the fringe.
      if (field >= 0 && field < 4.5 && hash01(x, y, seed + 211) < 0.16) field = -1;
      // A few stray scorched pixels out in the fringe.
      if (field < 0 && field > -4.5 && hash01(x, y, seed + 307) < 0.2) field = 1;
      mask[y * SIZE + x] = field >= 0 ? 1 : 0;
    }
  }
  return mask;
}

function makeEdgeTile(data, seed, label) {
  const mask = edgeMask(seed);
  const out = new Uint8ClampedArray(data.length);
  let opaque = 0;
  for (let p = 0; p < mask.length; p++) {
    const i = p * 4;
    if (mask[p]) {
      out[i] = data[i];
      out[i + 1] = data[i + 1];
      out[i + 2] = data[i + 2];
      out[i + 3] = 255;
      opaque++;
    } else {
      out[i] = 0;
      out[i + 1] = 0;
      out[i + 2] = 0;
      out[i + 3] = 0;
    }
  }
  const colors = countColors(out);
  if (colors > MAX_COLORS) throw new Error(`${label}: ${colors} colors > ${MAX_COLORS}`);
  for (let i = 3; i < out.length; i += 4) {
    if (out[i] !== 0 && out[i] !== 255) throw new Error(`${label}: soft alpha`);
  }
  const total = SIZE * SIZE;
  if (opaque < total * 0.6 || opaque > total * 0.9) {
    throw new Error(`${label}: edge keeps ${opaque}/${total} opaque px`);
  }
  return { data: out, colors, opaque, transparent: total - opaque };
}

function setPixel(frame, x, y, rgb) {
  if (x < 0 || y < 0 || x >= SIZE || y >= SIZE) return;
  const p = (y * SIZE + x) * 4;
  frame[p] = rgb[0];
  frame[p + 1] = rgb[1];
  frame[p + 2] = rgb[2];
  frame[p + 3] = 255;
}

function drawEmber(frame, ember, level) {
  const { x, y, size } = ember;
  if (level <= 0) return;
  if (level === 1) {
    setPixel(frame, x, y, EMBER_DIM);
    if (size > 1) setPixel(frame, x + 1, y, EMBER_DIM);
    return;
  }
  const core = level === 3 ? EMBER_GLOW : EMBER_MID;
  for (let dy = 0; dy < size; dy++) {
    for (let dx = 0; dx < size; dx++) setPixel(frame, x + dx, y + dy, core);
  }
  const ring = level === 3 ? EMBER_MID : EMBER_DIM;
  for (let dy = -1; dy <= size; dy++) {
    for (let dx = -1; dx <= size; dx++) {
      if (dx >= 0 && dx < size && dy >= 0 && dy < size) continue;
      setPixel(frame, x + dx, y + dy, ring);
    }
  }
  if (level === 3) {
    // Small cross spark arms around the bright core.
    for (const [dx, dy] of [
      [-2, 0],
      [size + 1, 0],
      [0, -2],
      [0, size + 1],
    ]) {
      for (let k = 0; k < size; k++) {
        setPixel(
          frame,
          x + dx + (dy === 0 ? 0 : k),
          y + dy + (dy === 0 ? k : 0),
          EMBER_DIM,
        );
      }
    }
  }
}

function buildEmberFrames() {
  const frames = [];
  for (let t = 0; t < EMBER_FRAMES; t++) {
    const frame = new Uint8ClampedArray(SIZE * SIZE * 4);
    for (const ember of EMBERS) {
      const level = EMBER_LEVELS[(t + ember.phase) % EMBER_FRAMES];
      drawEmber(frame, ember, level);
    }
    frames.push(frame);
  }
  return frames;
}

function countColors(data) {
  const s = new Set();
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 255) s.add(`${data[i]},${data[i + 1]},${data[i + 2]}`);
  }
  return s.size;
}

function opaqueCount(data) {
  let n = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i] === 255) n++;
  return n;
}

function assertOpaqueTile(data, label) {
  const colors = countColors(data);
  if (colors > MAX_COLORS) throw new Error(`${label}: ${colors} colors > ${MAX_COLORS}`);
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] !== 255) throw new Error(`${label}: tile must be fully opaque`);
  }
  return { colors };
}

function assertOverlayFrame(data, label) {
  const colors = countColors(data);
  if (colors > MAX_COLORS) throw new Error(`${label}: ${colors} colors > ${MAX_COLORS}`);
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] !== 0 && data[i] !== 255) throw new Error(`${label}: soft alpha`);
  }
  const px = opaqueCount(data);
  if (px === 0) throw new Error(`${label}: empty overlay frame`);
  if (px > EMBER_MAX_PIXELS) throw new Error(`${label}: ${px} px > ${EMBER_MAX_PIXELS}`);
  return { colors, pixels: px };
}

function toPng(data, w = SIZE, h = SIZE) {
  const c = createCanvas(w, h);
  const ctx = c.getContext('2d');
  const id = ctx.createImageData(w, h);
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

// Composite one overlay frame over one tile frame (same 64x64 size).
function composite(tile, overlay) {
  const out = new Uint8ClampedArray(tile.length);
  for (let i = 0; i < tile.length; i += 4) {
    const a = overlay[i + 3];
    if (a === 0) {
      out[i] = tile[i];
      out[i + 1] = tile[i + 1];
      out[i + 2] = tile[i + 2];
    } else {
      out[i] = overlay[i];
      out[i + 1] = overlay[i + 1];
      out[i + 2] = overlay[i + 2];
    }
    out[i + 3] = 255;
  }
  return out;
}

// 4x4 field mix (256x256 px at 1x): two floor and two road tiles repeated,
// so the preview shows all four variants and the ember overlay together.
function fieldMix(tiles, overlay) {
  const cols = 4;
  const out = new Uint8ClampedArray(SIZE * cols * SIZE * cols * 4);
  for (let ty = 0; ty < cols; ty++) {
    for (let tx = 0; tx < cols; tx++) {
      const tileIndex = (tx + ty * 2) % tiles.length;
      const src = composite(tiles[tileIndex].data, overlay);
      for (let y = 0; y < SIZE; y++) {
        for (let x = 0; x < SIZE; x++) {
          const p = (y * SIZE + x) * 4;
          const q = ((ty * SIZE + y) * SIZE * cols + (tx * SIZE + x)) * 4;
          out[q] = src[p];
          out[q + 1] = src[p + 1];
          out[q + 2] = src[p + 2];
          out[q + 3] = 255;
        }
      }
    }
  }
  return out;
}

// Scale a 64x64 RGBA frame 4x to the 256x256 GIF cell as a palette-indexed frame.
function gifFrameFrom64(rgba, paletteList, colorIndex) {
  const W = SIZE * 4;
  const idx = new Uint8Array(CELL * CELL);
  for (let y = 0; y < CELL; y++) {
    const sy = y >> 2;
    for (let x = 0; x < CELL; x++) {
      const sx = x >> 2;
      const p = (sy * SIZE + sx) * 4;
      const rgb = (rgba[p] << 16) | (rgba[p + 1] << 8) | rgba[p + 2];
      let i = colorIndex.get(rgb);
      if (i === undefined) {
        i = paletteList.length;
        paletteList.push([(rgb >> 16) & 0xff, (rgb >> 8) & 0xff, rgb & 0xff]);
        colorIndex.set(rgb, i);
      }
      idx[y * CELL + x] = i;
    }
  }
  if (W !== CELL) throw new Error('unexpected GIF cell size');
  return idx;
}

// 256x256 field frame at 1x, indexed to a GIF palette.
function gifFrameFrom256(rgba, paletteList, colorIndex) {
  const idx = new Uint8Array(CELL * CELL);
  for (let y = 0; y < CELL; y++) {
    for (let x = 0; x < CELL; x++) {
      const p = (y * CELL + x) * 4;
      const rgb = (rgba[p] << 16) | (rgba[p + 1] << 8) | rgba[p + 2];
      let i = colorIndex.get(rgb);
      if (i === undefined) {
        i = paletteList.length;
        paletteList.push([(rgb >> 16) & 0xff, (rgb >> 8) & 0xff, rgb & 0xff]);
        colorIndex.set(rgb, i);
      }
      idx[y * CELL + x] = i;
    }
  }
  return idx;
}

function writeGif(name, frames, delaysCs) {
  const palette = [];
  const colorIndex = new Map();
  const gifFrames = frames.map(({ rgba, scale }) =>
    scale === 4
      ? gifFrameFrom64(rgba, palette, colorIndex)
      : gifFrameFrom256(rgba, palette, colorIndex),
  );
  if (palette.length > 255) throw new Error(`${name}: palette too large (${palette.length})`);
  const buf = encodeGif({ frames: gifFrames, palette, delaysCs });
  fs.writeFileSync(path.join(PREVIEW_DIR, name), buf);
  console.log(`${name}: ${frames.length} frames, ${palette.length} colors, ${(buf.length / 1024).toFixed(1)} KB`);
}

async function buildSheet(rows, outFile, title) {
  const scale = 3;
  const S = SIZE * scale;
  const gap = 10;
  const labelW = 230;
  const top = 40;
  const cols = Math.max(...rows.map((r) => r.cells.length));
  const probe = createCanvas(8, 8).getContext('2d');
  probe.font = '18px "Pixelify Sans"';
  const titleW = Math.ceil(probe.measureText(title).width) + 20;
  const width = Math.max(labelW + cols * (S + gap) + gap, titleW);
  const rowH = (row) => (row.cellSize ?? S) + gap;
  const height = top + rows.reduce((sum, row) => sum + rowH(row), 0) + gap;
  const c = createCanvas(width, height);
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = '#2a2720';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#e6dfcf';
  ctx.font = '18px "Pixelify Sans"';
  ctx.fillText(title, 10, 26);
  let y = top;
  for (const row of rows) {
    const size = row.cellSize ?? S;
    const cellW = row.cellWidth ?? size;
    ctx.fillStyle = '#cfc6b2';
    ctx.font = '16px "Pixelify Sans"';
    ctx.fillText(row.label, 10, y + size / 2);
    if (row.sub) {
      ctx.fillStyle = '#a69d8b';
      ctx.font = '12px "Pixelify Sans"';
      ctx.fillText(row.sub, 10, y + size / 2 + 20);
    }
    for (let i = 0; i < row.cells.length; i++) {
      const cell = row.cells[i];
      const buf = toPng(cell.data, cell.width ?? SIZE, cell.height ?? SIZE);
      const img = await loadImage(buf);
      ctx.drawImage(img, labelW + i * (cellW + gap), y, cellW, size);
    }
    y += size + gap;
  }
  fs.writeFileSync(outFile, c.toBuffer('image/png'));
}

const manifest = {
  generatedBy: 'outputs/scorched-ground/gen.mjs',
  processedBy: 'outputs/scorched-ground/build.mjs',
  direction: 'Tile texture; same art on north and south walls',
  tiles: { size: SIZE, count: TILES.length, roles: { floor: 2, road: 2 } },
  ember: {
    frames: EMBER_FRAMES,
    fps: EMBER_FPS,
    loop: true,
    size: SIZE,
    method: 'drawn locally in build.mjs (sparse 1-2 px embers)',
  },
  maxOpaqueColors: MAX_COLORS,
  palette: TILE_PALETTE_HEX,
  tilesData: {},
};

fs.mkdirSync(FINAL_DIR, { recursive: true });
fs.mkdirSync(PREVIEW_DIR, { recursive: true });
fs.mkdirSync(PUBLIC_DIR, { recursive: true });

const tiles = [];
for (const tile of TILES) {
  const raw = await loadImageData(path.join(RAW_DIR, tile.id, 'base.png'));
  const { data, emberPx, hotPx } = quantizeTile(raw, tile.id);
  const info = assertOpaqueTile(data, tile.id);
  const donePath = path.join(RAW_DIR, tile.id, 'done.json');
  const meta = fs.existsSync(donePath) ? JSON.parse(fs.readFileSync(donePath, 'utf8')) : {};
  const png = toPng(data);
  const finalPath = path.join(FINAL_DIR, `${tile.id}.png`);
  fs.writeFileSync(finalPath, png);
  fs.copyFileSync(finalPath, path.join(PUBLIC_DIR, `${tile.id}.png`));
  const edge = makeEdgeTile(
    data,
    9001 + tiles.length * 7919,
    `${tile.id}_edge`,
  );
  const edgePath = path.join(FINAL_DIR, `${tile.id}_edge.png`);
  fs.writeFileSync(edgePath, toPng(edge.data));
  fs.copyFileSync(edgePath, path.join(PUBLIC_DIR, `${tile.id}_edge.png`));
  tiles.push({ ...tile, data, edge: edge.data, colors: info.colors });
  manifest.tilesData[tile.id] = {
    role: tile.role,
    rawSeed: meta.seed ?? null,
    colors: info.colors,
    emberPx,
    hotPx,
    runtimeFile: `public/assets/sprites/scorched_ground/${tile.id}.png`,
    edgeRuntimeFile: `public/assets/sprites/scorched_ground/${tile.id}_edge.png`,
    edgeOpaquePx: edge.opaque,
    edgeColors: edge.colors,
  };
  console.log(
    `${tile.id} (${tile.role}): ${info.colors} colors, opaque 64x64, ember ${emberPx}/${hotPx} hot px; edge ${edge.opaque}/${SIZE * SIZE} opaque px, ${edge.colors} colors`,
  );
}

const emberFrames = buildEmberFrames();
const emberInfo = [];
const emberDir = path.join(FINAL_DIR, 'ember');
fs.mkdirSync(emberDir, { recursive: true });
for (let i = 0; i < emberFrames.length; i++) {
  const info = assertOverlayFrame(emberFrames[i], `ember/${i}`);
  emberInfo.push(info);
  fs.writeFileSync(path.join(emberDir, `frame_${String(i).padStart(2, '0')}.png`), toPng(emberFrames[i]));
}
const emberStrip = path.join(FINAL_DIR, 'ember_strip.png');
await writeStrip(emberFrames, emberStrip);
fs.copyFileSync(emberStrip, path.join(PUBLIC_DIR, 'ember.png'));
manifest.ember.pixels = emberInfo.map((i) => i.pixels);
manifest.ember.colors = emberInfo.map((i) => i.colors);
manifest.ember.runtimeFile = 'public/assets/sprites/scorched_ground/ember.png';
console.log(`ember: ${emberFrames.length} frames, pixels ${emberInfo.map((i) => i.pixels).join('/')}, colors <=${Math.max(...emberInfo.map((i) => i.colors))}`);

// Preview GIFs: the ember loop over tile_00 (4x zoom) and a 4x4 field mix (1x).
const emberDelays = Array.from({ length: EMBER_FRAMES }, () => 100 / EMBER_FPS);
writeGif(
  'scorched_ground_ember_v5.gif',
  emberFrames.map((f) => ({ rgba: composite(tiles[0].data, f), scale: 4 })),
  emberDelays,
);
writeGif(
  'scorched_ground_field_v5.gif',
  emberFrames.map((f) => ({ rgba: fieldMix(tiles, f), scale: 1 })),
  emberDelays,
);

// Preview sheet: the four tiles at 3x, the edge tiles over grass, the ember
// loop frames, and the field mix.
const tileCells = tiles.map((t) => ({ data: t.data }));
const grassBg = await loadImageData(
  'public/assets/tilesets/ground/night_grass_64.png',
);
const edgeCells = tiles.map((t) => ({
  data: composite(grassBg, t.edge),
}));
const sheetRows = [
  {
    label: 'tiles (3x)',
    sub: '64x64 · 2 floor · 2 road',
    cells: tileCells,
  },
  {
    label: 'edge tiles (3x)',
    sub: 'top fringe over grass · 2 floor · 2 road',
    cells: edgeCells,
  },
  {
    label: 'ember loop',
    sub: '4 frames · 4 fps · loop (3x over tile_00)',
    cells: emberFrames.map((f) => ({ data: composite(tiles[0].data, f) })),
  },
  {
    label: 'field mix (2x)',
    sub: '4x4 tiles · ember frame 0',
    cells: [
      { data: fieldMix(tiles, emberFrames[0]), width: SIZE * 4, height: SIZE * 4 },
    ],
    cellSize: SIZE * 4 * 2,
    cellWidth: SIZE * 4 * 2,
  },
];
await buildSheet(
  sheetRows,
  path.join(PREVIEW_DIR, 'scorched_ground_sheet_v5.png'),
  'Scorched Ground — 64×64 scorched tiles + 4f @ 4 fps ember overlay',
);

fs.writeFileSync(path.join(OUT_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2));
console.log('ALL DONE');
