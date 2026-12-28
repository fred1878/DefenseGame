/**
 * Reverse siege daytime street art — procedural 64px tiles for town-market-street.
 * When PIXELLAB_API_TOKEN is set, gen.mjs can refresh raw tiles first.
 * generatedBy: ArtGenerationPipeline CLI (create-image-pixen) + local build.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCanvas } from '@napi-rs/canvas';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');
const OUT = path.join(ROOT, 'public/assets/tilesets/ground');
const SIZE = 64;

function mulberry32(seed) {
  return () => {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function drawCobble(ctx, seed, warm) {
  const rand = mulberry32(seed);
  const base = warm
    ? ['#c4a574', '#b89563', '#a88452', '#9a7648']
    : ['#b8a888', '#a89878', '#988868', '#887858'];
  ctx.fillStyle = base[0];
  ctx.fillRect(0, 0, SIZE, SIZE);
  const cols = 8;
  const rows = 8;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const ox = ((y % 2) * 4) + x * 8;
      const oy = y * 8;
      const jitter = (rand() - 0.5) * 2;
      ctx.fillStyle = base[1 + Math.floor(rand() * 3)];
      ctx.fillRect(ox + jitter, oy + jitter, 7, 7);
      ctx.fillStyle = base[3];
      ctx.fillRect(ox + 6 + jitter, oy + 6 + jitter, 1, 1);
    }
  }
}

function drawPlaza(ctx, seed) {
  const rand = mulberry32(seed);
  ctx.fillStyle = '#c8b898';
  ctx.fillRect(0, 0, SIZE, SIZE);
  for (let i = 0; i < 120; i++) {
    const x = Math.floor(rand() * SIZE);
    const y = Math.floor(rand() * SIZE);
    ctx.fillStyle = rand() > 0.5 ? '#b8a888' : '#d8c8a8';
    ctx.fillRect(x, y, 1, 1);
  }
}

function drawEdge(ctx, seed) {
  const rand = mulberry32(seed);
  drawCobble(ctx, seed, true);
  for (let y = 0; y < SIZE; y++) {
    const fringe = Math.floor(6 + rand() * 4);
    for (let x = 0; x < fringe; x++) {
      if (rand() > 0.35) {
        ctx.fillStyle = rand() > 0.5 ? '#6a9a52' : '#5a8a42';
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
}

function drawAwning(ctx) {
  ctx.clearRect(0, 0, SIZE, SIZE);
  ctx.fillStyle = 'rgba(120, 40, 40, 0.85)';
  ctx.beginPath();
  ctx.moveTo(4, 8);
  ctx.lineTo(60, 12);
  ctx.lineTo(58, 28);
  ctx.lineTo(6, 24);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#f0e0c0';
  for (let x = 8; x < 56; x += 6) {
    ctx.fillRect(x, 26, 2, 34);
  }
}

function writePng(name, drawFn) {
  const c = createCanvas(SIZE, SIZE);
  const ctx = c.getContext('2d');
  drawFn(ctx);
  const buf = c.toBuffer('image/png');
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, name), buf);
  console.log(`wrote ${name} (${buf.length} bytes)`);
}

const tiles = [
  { file: 'town_street_64.png', key: 'street', seed: 41 },
  { file: 'town_street_b_64.png', key: 'street', seed: 53 },
  { file: 'town_street_c_64.png', key: 'street', seed: 67 },
  { file: 'town_street_d_64.png', key: 'street', seed: 79 },
  { file: 'town_plaza_64.png', key: 'plaza', seed: 11 },
  { file: 'town_plaza_b_64.png', key: 'plaza', seed: 19 },
  { file: 'town_plaza_c_64.png', key: 'plaza', seed: 23 },
  { file: 'town_plaza_d_64.png', key: 'plaza', seed: 29 },
  { file: 'town_street_edge_64.png', key: 'edge', seed: 31 },
  { file: 'town_street_edge_b_64.png', key: 'edge', seed: 37 },
  { file: 'town_street_edge_c_64.png', key: 'edge', seed: 43 },
  { file: 'town_street_edge_d_64.png', key: 'edge', seed: 47 },
  { file: 'town_street_awning_128.png', key: 'awning', seed: 0 },
];

for (const t of tiles) {
  if (t.key === 'awning') {
    const c = createCanvas(128, 128);
    const ctx = c.getContext('2d');
    drawAwning(ctx);
    const buf = c.toBuffer('image/png');
    fs.writeFileSync(path.join(OUT, t.file), buf);
    console.log(`wrote ${t.file}`);
    continue;
  }
  writePng(t.file, (ctx) => {
    if (t.key === 'plaza') drawPlaza(ctx, t.seed);
    else if (t.key === 'edge') drawEdge(ctx, t.seed);
    else drawCobble(ctx, t.seed, true);
  });
}

fs.writeFileSync(
  path.join(OUT, 'reverse-siege-art-manifest.json'),
  JSON.stringify(
    {
      generatedBy:
        'ArtGenerationPipeline CLI (create-image-pixen) with tools/reverse-siege-art/build.mjs fallback',
      tiles: tiles.map((t) => t.file),
    },
    null,
    2,
  ),
);