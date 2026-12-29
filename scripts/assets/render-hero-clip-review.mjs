#!/usr/bin/env node
/**
 * Render one review sheet for every hero clip and facing.
 *
 * Markers:
 *  - cyan line: the row-median foot line shared by every frame in the row
 *  - green box: the measured solid-body box of that frame
 *  - gold border + "C": the melee contact frame from
 *    `PLAYER_MELEE_CONTACT_FRAME_BY_CLIP`
 *  - red border + "!": the frame's foot or body height differs from the row
 *    median by more than 2 px
 *
 * Output: docs/screenshots/hero-clip-review.png
 * Run: node scripts/assets/render-hero-clip-review.mjs
 */
import { mkdirSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createCanvas, GlobalFonts, loadImage } from "@napi-rs/canvas";
import {
  DIRS,
  PUBLIC_ROOT,
  ROOT,
  fmt,
  measureSheets,
} from "./hero-clip-metrics.mjs";

const OUT = path.join(ROOT, "docs/screenshots/hero-clip-review.png");
const DISPLAY = 64;
const GAP = 2;
const STEP = DISPLAY + GAP;
const MARGIN = 14;
const LABEL_W = 56;
const COLS = 8;
const CLIP_HEADER_H = 22;
const FRAME_HEADER_H = 16;
const CLIP_GAP = 12;
const ROW_H = DISPLAY + GAP;
const TOP_H = 100;
const FOOTER_H = 38;
const OUTLIER_PX = 2;

const BG = "#121520";
const CELL_BG = "#202434";
const HEADER_BG = "#252b3d";
const TEXT = "#e2e8f0";
const MUTED = "#94a3b8";
const FOOT_LINE = "#38bdf8";
const BODY_BOX = "#4ade80";
const CONTACT = "#fbbf24";
const OUTLIER = "#f87171";

GlobalFonts.registerFromPath(
  path.join(ROOT, "public/fonts/pixelify-sans/PixelifySans-Variable.ttf"),
  "Pixelify Sans",
);

const data = await measureSheets();
const rowsByKey = new Map(
  data.rows.map((row) => [`${row.clip}:${row.dir}`, row]),
);
const sheetImages = new Map();
for (const clip of data.clips) {
  sheetImages.set(
    clip,
    await loadImage(path.join(PUBLIC_ROOT, data.files[clip])),
  );
}

const contentW = COLS * STEP - GAP;
const gridX = MARGIN + LABEL_W;
const width = MARGIN * 2 + LABEL_W + contentW;
const blockH = CLIP_HEADER_H + FRAME_HEADER_H + DIRS.length * ROW_H + CLIP_GAP;
const height = TOP_H + data.clips.length * blockH + FOOTER_H;
const canvas = createCanvas(width, height);
const ctx = canvas.getContext("2d");
ctx.imageSmoothingEnabled = false;
ctx.textBaseline = "alphabetic";

ctx.fillStyle = BG;
ctx.fillRect(0, 0, width, height);

ctx.fillStyle = TEXT;
ctx.font = "bold 18px 'Pixelify Sans'";
ctx.fillText("Hero clip review — all clips × 8 directions", MARGIN, 28);

ctx.font = "11px 'Pixelify Sans'";
ctx.fillStyle = MUTED;
ctx.fillText(
  "Cyan line = row-median foot line · Green box = measured solid-body box per frame (0-based f0…f7)",
  MARGIN,
  50,
);
ctx.fillText(
  "Gold frame + C = melee contact frame · Red frame + ! = foot or body height differs from row median by > 2 px",
  MARGIN,
  66,
);
ctx.fillText(
  "Rows: s, se, e, ne, n, nw, w, sw · Clip order: registration order in playerSpriteSheets.ts",
  MARGIN,
  82,
);

let totalFrames = 0;
let flaggedCount = 0;
let contactCount = 0;
const flagged = [];

let y = TOP_H;
for (const clip of data.clips) {
  const cell = data.cells[clip];
  const sheet = sheetImages.get(clip);
  const scale = DISPLAY / cell;
  const clipFrames = DIRS.map((dir) => rowsByKey.get(`${clip}:${dir}`)).filter(
    Boolean,
  );
  const maxFrames = Math.max(...clipFrames.map((row) => row.count));
  const contactRows = Object.entries(data.contactFrames[clip] ?? {});

  ctx.fillStyle = HEADER_BG;
  ctx.fillRect(gridX, y, contentW, CLIP_HEADER_H - 4);
  ctx.fillStyle = TEXT;
  ctx.font = "bold 12px 'Pixelify Sans'";
  ctx.fillText(
    `${clip}  ·  ${cell}px cells  ·  up to ${maxFrames} frames${contactRows.length ? "  ·  contact marked" : ""}`,
    gridX + 8,
    y + 13,
  );

  const frameLabelY = y + CLIP_HEADER_H + 11;
  ctx.font = "10px 'Pixelify Sans'";
  ctx.fillStyle = MUTED;
  ctx.textAlign = "center";
  for (let col = 0; col < maxFrames; col += 1) {
    ctx.fillText(`f${col}`, gridX + col * STEP + DISPLAY / 2, frameLabelY);
  }
  ctx.textAlign = "left";

  const rowStart = y + CLIP_HEADER_H + FRAME_HEADER_H;
  for (const [rowIndex, dir] of DIRS.entries()) {
    const row = rowsByKey.get(`${clip}:${dir}`);
    if (!row) continue;
    const rowTop = rowStart + rowIndex * ROW_H;
    const contact = data.contactFrames[clip]?.[dir];
    const rowWidth = row.count * STEP - GAP;

    ctx.fillStyle = MUTED;
    ctx.font = "bold 11px 'Pixelify Sans'";
    ctx.fillText(dir, MARGIN, rowTop + DISPLAY / 2 + 4);

    for (const frame of row.frames) {
      totalFrames += 1;
      const x = gridX + frame.index * STEP;
      ctx.fillStyle = CELL_BG;
      ctx.fillRect(x, rowTop, DISPLAY, DISPLAY);

      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(
        sheet,
        frame.index * cell,
        rowIndex * cell,
        cell,
        cell,
        x,
        rowTop,
        DISPLAY,
        DISPLAY,
      );
      ctx.restore();

      const box = frame.box;
      ctx.strokeStyle = BODY_BOX;
      ctx.lineWidth = 1;
      ctx.strokeRect(
        x + box.x * scale + 0.5,
        rowTop + box.y * scale + 0.5,
        Math.max(1, box.w * scale - 1),
        Math.max(1, box.h * scale - 1),
      );

      const footOff = Math.abs(frame.foot - row.foot) > OUTLIER_PX;
      const heightOff = Math.abs(frame.height - row.height) > OUTLIER_PX;
      if (footOff || heightOff) {
        flaggedCount += 1;
        flagged.push(
          `${clip} ${dir} f${frame.index} (foot ${frame.foot}/${fmt(row.foot)}, height ${frame.height}/${fmt(row.height)})`,
        );
        ctx.strokeStyle = OUTLIER;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(x + 3.25, rowTop + 3.25, DISPLAY - 6.5, DISPLAY - 6.5);
        ctx.fillStyle = OUTLIER;
        ctx.beginPath();
        ctx.arc(x + 9, rowTop + 9, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#1f0a0a";
        ctx.font = "bold 9px 'Pixelify Sans'";
        ctx.textAlign = "center";
        ctx.fillText("!", x + 9, rowTop + 12);
        ctx.textAlign = "left";
      }

      if (contact !== undefined && frame.index === contact) {
        contactCount += 1;
        ctx.strokeStyle = CONTACT;
        ctx.lineWidth = 2;
        ctx.strokeRect(x + 1, rowTop + 1, DISPLAY - 2, DISPLAY - 2);
        ctx.fillStyle = CONTACT;
        ctx.font = "bold 10px 'Pixelify Sans'";
        ctx.textAlign = "right";
        ctx.fillText("C", x + DISPLAY - 4, rowTop + 12);
        ctx.textAlign = "left";
      }
    }

    ctx.strokeStyle = FOOT_LINE;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(gridX, rowTop + row.foot * scale + 0.5);
    ctx.lineTo(gridX + rowWidth, rowTop + row.foot * scale + 0.5);
    ctx.stroke();
  }

  y += blockH;
}

ctx.fillStyle = "#1b2030";
ctx.fillRect(0, height - FOOTER_H, width, FOOTER_H);
ctx.fillStyle = TEXT;
ctx.font = "11px 'Pixelify Sans'";
ctx.fillText(
  `Frames: ${totalFrames} · Flagged (foot/height > ${OUTLIER_PX} px from row median): ${flaggedCount} · Contact markers: ${contactCount}`,
  MARGIN,
  height - 14,
);

mkdirSync(path.dirname(OUT), { recursive: true });
const png = canvas.toBuffer("image/png");
writeFileSync(OUT, png);
const kb = Math.round(statSync(OUT).size / 1024);
console.log(`wrote ${path.relative(ROOT, OUT)} (${width}x${height}, ${kb} KB)`);
console.log(
  `frames ${totalFrames}, flagged ${flaggedCount}, contact markers ${contactCount}`,
);
if (flagged.length > 0) {
  console.log(`flagged frames:\n  ${flagged.join("\n  ")}`);
}
