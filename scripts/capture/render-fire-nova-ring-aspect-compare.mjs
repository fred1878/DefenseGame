#!/usr/bin/env node
/**
 * Side-by-side plume silhouette: uniform vs +30% height at gameplay blast size.
 * Uses flame-ring frame 12 (tallest rising plumes), not the peak ground ring frame.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createCanvas, loadImage } from "@napi-rs/canvas";

const repoRoot = fileURLToPath(new URL("../..", import.meta.url));
const outPath =
  process.env.FIRE_NOVA_COMPARE_OUT ??
  "/opt/cursor/artifacts/fire-nova-plume-stretch-compare.png";

const FLAME_RING_SOURCE_W = 112;
const FLAME_RING_SOURCE_H = 80;
const FLAME_RING_PEAK_OUTER_RADIUS_PX = 52;
const FLAME_RING_VERTICAL_DISPLAY_STRETCH = 1.3;
const FLAME_RING_ORIGIN_X = 56 / FLAME_RING_SOURCE_W;
const FLAME_RING_ORIGIN_Y = 60 / FLAME_RING_SOURCE_H;
/** Tallest plumes above pivot (see `fire-flame-ring.png`). */
const PLUME_FRAME = 12;
const COLS = 8;

/** fire_nova `blastRadiusWu` at 1:1 worldUnit */
const blastRadiusPx = 140;
const scale = blastRadiusPx / FLAME_RING_PEAK_OUTER_RADIUS_PX;

function panelSize(uniform) {
  const w = FLAME_RING_SOURCE_W * scale;
  const h =
    FLAME_RING_SOURCE_H *
    scale *
    (uniform ? 1 : FLAME_RING_VERTICAL_DISPLAY_STRETCH);
  return { w, h };
}

const pad = 48;
const labelH = 40;
const uniform = panelSize(true);
const stretched = panelSize(false);
const panelW = Math.ceil(Math.max(uniform.w, stretched.w) + pad * 2);
const panelH = Math.ceil(Math.max(uniform.h, stretched.h) + pad * 2 + labelH);
const totalW = panelW * 2 + pad;
const totalH = panelH;

const canvas = createCanvas(totalW, totalH);
const ctx = canvas.getContext("2d");
ctx.fillStyle = "#1a1410";
ctx.fillRect(0, 0, totalW, totalH);

const sheet = await loadImage(
  path.join(repoRoot, "public/assets/combat/fx/pvfx/fire-flame-ring.png"),
);
const frameCanvas = createCanvas(FLAME_RING_SOURCE_W, FLAME_RING_SOURCE_H);
const frameCtx = frameCanvas.getContext("2d");
const col = PLUME_FRAME % COLS;
const row = Math.floor(PLUME_FRAME / COLS);
frameCtx.drawImage(
  sheet,
  col * FLAME_RING_SOURCE_W,
  row * FLAME_RING_SOURCE_H,
  FLAME_RING_SOURCE_W,
  FLAME_RING_SOURCE_H,
  0,
  0,
  FLAME_RING_SOURCE_W,
  FLAME_RING_SOURCE_H,
);

function drawPanel(x0, title, uniformScale) {
  const { w, h } = panelSize(uniformScale);
  const cx = x0 + pad + w * FLAME_RING_ORIGIN_X;
  const cy = pad + labelH + h * FLAME_RING_ORIGIN_Y;

  ctx.strokeStyle = "rgba(120, 220, 140, 0.85)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, blastRadiusPx, 0, Math.PI * 2);
  ctx.stroke();

  ctx.save();
  ctx.translate(x0 + pad, pad + labelH);
  ctx.scale(w / FLAME_RING_SOURCE_W, h / FLAME_RING_SOURCE_H);
  ctx.drawImage(frameCanvas, 0, 0);
  ctx.restore();

  ctx.fillStyle = "#f0e6d8";
  ctx.font = "600 20px system-ui, sans-serif";
  ctx.fillText(title, x0 + pad, pad + 26);

  ctx.fillStyle = "rgba(200,180,160,0.75)";
  ctx.font = "14px system-ui, sans-serif";
  const detail = uniformScale
    ? `plume frame · ${w.toFixed(0)}×${h.toFixed(0)} px uniform`
    : `plume frame · ${w.toFixed(0)}×${h.toFixed(0)} px (+30% height)`;
  ctx.fillText(detail, x0 + pad, totalH - 16);
}

drawPanel(0, "Current — plumes squat vs blast circle", true);
drawPanel(panelW + pad, "+30% height — plumes vs blast circle", false);

mkdirSync(path.dirname(outPath), { recursive: true });
writeFileSync(outPath, canvas.toBuffer("image/png"));
console.log(
  JSON.stringify(
    {
      outPath,
      blastRadiusPx,
      verticalStretch: FLAME_RING_VERTICAL_DISPLAY_STRETCH,
      frame: PLUME_FRAME,
    },
    null,
    2,
  ),
);
