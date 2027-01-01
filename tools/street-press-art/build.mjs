/**
 * Street press daytime lane art — procedural 64px tiles for town-lantern-lane.
 * Cooler slate cobbles and a green stall cloth, distinct from market-street stone.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createCanvas } from "@napi-rs/canvas";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "../..");
const OUT = path.join(ROOT, "public/assets/tilesets/ground");
const EDITOR_OUT = path.join(
  ROOT,
  "tools/config-editor/public/assets/tilesets/ground",
);
const SIZE = 64;

function mulberry32(seed) {
  return () => {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function drawSlate(ctx, seed) {
  const rand = mulberry32(seed);
  const base = ["#6d7380", "#5c6270", "#7a8190", "#4e5462"];
  ctx.fillStyle = base[0];
  ctx.fillRect(0, 0, SIZE, SIZE);
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const ox = (y % 2) * 4 + x * 8;
      const oy = y * 8;
      const jitter = (rand() - 0.5) * 2;
      ctx.fillStyle = base[1 + Math.floor(rand() * 3)];
      ctx.fillRect(ox + jitter, oy + jitter, 7, 7);
      ctx.fillStyle = "#3e4450";
      ctx.fillRect(ox + 6 + jitter, oy + 6 + jitter, 1, 1);
    }
  }
}

function drawYard(ctx, seed) {
  const rand = mulberry32(seed);
  ctx.fillStyle = "#8a8474";
  ctx.fillRect(0, 0, SIZE, SIZE);
  for (let i = 0; i < 140; i++) {
    const x = Math.floor(rand() * SIZE);
    const y = Math.floor(rand() * SIZE);
    ctx.fillStyle = rand() > 0.5 ? "#746e60" : "#9a9484";
    ctx.fillRect(x, y, 1, 1);
  }
}

function drawEdge(ctx, seed) {
  const rand = mulberry32(seed);
  drawSlate(ctx, seed);
  for (let y = 0; y < SIZE; y++) {
    const fringe = Math.floor(6 + rand() * 4);
    for (let x = 0; x < fringe; x++) {
      if (rand() > 0.35) {
        ctx.fillStyle = rand() > 0.5 ? "#4f6a48" : "#3f5a3a";
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
}

function drawAwning(ctx) {
  ctx.clearRect(0, 0, 128, 128);
  ctx.fillStyle = "rgba(36, 92, 78, 0.9)";
  ctx.beginPath();
  ctx.moveTo(4, 8);
  ctx.lineTo(124, 14);
  ctx.lineTo(120, 36);
  ctx.lineTo(8, 30);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#e7d7b0";
  for (let x = 12; x < 116; x += 8) {
    ctx.fillRect(x, 34, 3, 70);
  }
}

function writeTile(name, drawFn, size = SIZE) {
  const canvas = createCanvas(size, size);
  const ctx = canvas.getContext("2d");
  drawFn(ctx);
  const buf = canvas.toBuffer("image/png");
  fs.mkdirSync(OUT, { recursive: true });
  fs.mkdirSync(EDITOR_OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, name), buf);
  fs.writeFileSync(path.join(EDITOR_OUT, name), buf);
  console.log(`wrote ${name} (${buf.length} bytes)`);
}

const tiles = [
  { file: "town_lane_64.png", key: "lane", seed: 91 },
  { file: "town_lane_b_64.png", key: "lane", seed: 97 },
  { file: "town_lane_c_64.png", key: "lane", seed: 103 },
  { file: "town_lane_d_64.png", key: "lane", seed: 109 },
  { file: "town_lane_yard_64.png", key: "yard", seed: 71 },
  { file: "town_lane_yard_b_64.png", key: "yard", seed: 73 },
  { file: "town_lane_yard_c_64.png", key: "yard", seed: 79 },
  { file: "town_lane_yard_d_64.png", key: "yard", seed: 83 },
  { file: "town_lane_edge_64.png", key: "edge", seed: 61 },
  { file: "town_lane_edge_b_64.png", key: "edge", seed: 67 },
  { file: "town_lane_edge_c_64.png", key: "edge", seed: 71 },
  { file: "town_lane_edge_d_64.png", key: "edge", seed: 77 },
];

for (const tile of tiles) {
  writeTile(tile.file, (ctx) => {
    if (tile.key === "yard") drawYard(ctx, tile.seed);
    else if (tile.key === "edge") drawEdge(ctx, tile.seed);
    else drawSlate(ctx, tile.seed);
  });
}
writeTile("town_lane_awning_128.png", drawAwning, 128);

fs.writeFileSync(
  path.join(OUT, "street-press-art-manifest.json"),
  JSON.stringify(
    {
      generatedBy: "tools/street-press-art/build.mjs procedural tiles",
      tiles: [...tiles.map((tile) => tile.file), "town_lane_awning_128.png"],
    },
    null,
    2,
  ),
);
