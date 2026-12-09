/**
 * Peter review: shadow bolt flight/impact frames with manifest pivot vs frame centre.
 *
 *   node scripts/capture/shadow-bolt-pivot-review.mjs
 */
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const CELL_W = 112;
const CELL_H = 56;
const PIVOT_X = 86;
const PIVOT_Y = 30;
const REVIEW_ROOT = "/opt/cursor/artifacts/review";
const DATE_TAG = "2026-12-09";
const sha = process.env.GIT_SHA?.slice(0, 7) ?? "local";

const __dirname = dirname(fileURLToPath(import.meta.url));
const pvfxDir = join(__dirname, "../../public/assets/combat/fx/pvfx");

async function drawFrameReview(sheetPath, frameCount, label) {
  const sheet = await loadImage(sheetPath);
  const pad = 4;
  const marker = 6;
  const rowH = CELL_H + pad * 2 + 14;
  const outW = frameCount * (CELL_W + pad * 2) + pad;
  const outH = rowH * 2 + pad;
  const canvas = createCanvas(outW, outH);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#1a1a24";
  ctx.fillRect(0, 0, outW, outH);
  ctx.font = "11px monospace";
  ctx.fillStyle = "#c8c8d0";

  for (let i = 0; i < frameCount; i += 1) {
    const x0 = pad + i * (CELL_W + pad * 2);
    const yCentre = pad;
    const yPivot = pad + rowH;
    ctx.fillStyle = "#2a2a36";
    ctx.fillRect(x0, yCentre, CELL_W + pad, CELL_H + pad);
    ctx.fillRect(x0, yPivot, CELL_W + pad, CELL_H + pad);
    ctx.drawImage(
      sheet,
      i * CELL_W,
      0,
      CELL_W,
      CELL_H,
      x0,
      yCentre,
      CELL_W,
      CELL_H,
    );
    ctx.drawImage(
      sheet,
      i * CELL_W,
      0,
      CELL_W,
      CELL_H,
      x0,
      yPivot,
      CELL_W,
      CELL_H,
    );

    const cx = x0 + CELL_W / 2;
    const cyC = yCentre + CELL_H / 2;
    const px = x0 + PIVOT_X;
    const pyP = yPivot + PIVOT_Y;

    ctx.strokeStyle = "#ff6b6b";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx - marker, cyC);
    ctx.lineTo(cx + marker, cyC);
    ctx.moveTo(cx, cyC - marker);
    ctx.lineTo(cx, cyC + marker);
    ctx.stroke();

    ctx.strokeStyle = "#6bff9a";
    ctx.beginPath();
    ctx.moveTo(px - marker, pyP);
    ctx.lineTo(px + marker, pyP);
    ctx.moveTo(px, pyP - marker);
    ctx.lineTo(px, pyP + marker);
    ctx.stroke();

    ctx.fillStyle = "#9090a8";
    ctx.fillText(`f${i}`, x0, yPivot + CELL_H + pad + 10);
  }

  ctx.fillStyle = "#e8e8f0";
  ctx.fillText(
    `${label} — top: centre (0.5) red · bottom: manifest pivot (${PIVOT_X},${PIVOT_Y}) green`,
    pad,
    outH - 2,
  );
  return canvas;
}

mkdirSync(REVIEW_ROOT, { recursive: true });
const flight = await drawFrameReview(
  join(pvfxDir, "projectiles-shadow-bolt-flight.png"),
  8,
  "shadow-bolt flight",
);
const impact = await drawFrameReview(
  join(pvfxDir, "projectiles-shadow-bolt-impact.png"),
  10,
  "shadow-bolt impact",
);

const flightOut = join(
  REVIEW_ROOT,
  `shadow-bolt-flight-pivot-${DATE_TAG}-${sha}.png`,
);
const impactOut = join(
  REVIEW_ROOT,
  `shadow-bolt-impact-pivot-${DATE_TAG}-${sha}.png`,
);
writeFileSync(flightOut, flight.toBuffer("image/png"));
writeFileSync(impactOut, impact.toBuffer("image/png"));
console.log(flightOut);
console.log(impactOut);
