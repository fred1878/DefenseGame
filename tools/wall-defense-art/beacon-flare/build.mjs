import fs from "node:fs";
import path from "node:path";
import { encodePng } from "../wall-sentry-fix/png-lib.mjs";

// Beacon Flare (L10) beacon lantern sprite strips, drawn locally at 32x32 px.
// South strips face down into the field (north-wall view); north strips face
// up into the field (south-wall view). Both use the same lantern; the flare
// rays burst toward the field side. No third-party art or image API is used.
//
// Run from the repo root:
//   node tools/wall-defense-art/beacon-flare/build.mjs
// Add --preview to also write an 8x sheet under outputs/beacon-flare/preview/.

const SIZE = 32;
const OUT_DIR = "public/assets/sprites/beacon_flare";
const PREVIEW_DIR = "outputs/beacon-flare/preview";
const MANIFEST = "tools/wall-defense-art/beacon-flare/manifest.json";

const C = {
  body: [33, 24, 16, 255],
  deep: [20, 16, 12, 255],
  iron: [167, 122, 63, 255],
  ironDark: [110, 77, 34, 255],
  glass: [255, 212, 90, 255],
  bright: [255, 226, 122, 255],
  core: [255, 242, 184, 255],
  stone: [74, 72, 61, 255],
  stoneLit: [119, 115, 101, 255],
};

const IDLE_FRAMES = 6;
const IDLE_FPS = 5;
const FLARE_FRAMES = 8;
const FLARE_FPS = 12;
const COOLDOWN_FRAMES = 4;
const COOLDOWN_FPS = 6;

function canvas() {
  return new Uint8Array(SIZE * SIZE * 4);
}

function put(buf, x, y, color) {
  if (x < 0 || y < 0 || x >= SIZE || y >= SIZE) return;
  const i = (y * SIZE + x) * 4;
  buf[i] = color[0];
  buf[i + 1] = color[1];
  buf[i + 2] = color[2];
  buf[i + 3] = color[3];
}

function fill(buf, x0, y0, x1, y1, color) {
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) put(buf, x, y, color);
  }
}

function inPane(x, y) {
  if (y < 10 || y > 22) return false;
  if (x >= 13 && x <= 15) return true;
  return x >= 17 && x <= 19;
}

/** Static lantern: hook, iron cap and frame, two glass panes, stone base. */
function drawLantern(buf) {
  // Hook and cap.
  fill(buf, 15, 4, 16, 5, C.iron);
  fill(buf, 13, 6, 18, 6, C.iron);
  fill(buf, 11, 7, 20, 7, C.ironDark);
  fill(buf, 10, 8, 21, 8, C.iron);
  // Body frame and dark interior.
  fill(buf, 11, 9, 20, 23, C.deep);
  fill(buf, 11, 9, 11, 23, C.iron);
  fill(buf, 20, 9, 20, 23, C.iron);
  fill(buf, 12, 9, 12, 23, C.body);
  fill(buf, 19, 9, 19, 23, C.body);
  // Glass panes and centre mullion.
  fill(buf, 13, 10, 15, 22, C.glass);
  fill(buf, 17, 10, 19, 22, C.glass);
  fill(buf, 16, 9, 16, 23, C.ironDark);
  fill(buf, 12, 10, 19, 10, C.ironDark);
  fill(buf, 12, 22, 19, 22, C.ironDark);
  // Bottom rim and stone plinth.
  fill(buf, 10, 24, 21, 24, C.ironDark);
  fill(buf, 9, 25, 22, 25, C.stoneLit);
  fill(buf, 9, 26, 22, 26, C.stone);
  fill(buf, 10, 27, 21, 27, C.stone);
  put(buf, 11, 27, C.deep);
  put(buf, 20, 27, C.deep);
}

/** Teardrop flame clipped to the two glass panes. */
function drawFlame(buf, { cx, top, bottom, half }) {
  for (let y = top; y <= bottom; y++) {
    const t = (y - top) / Math.max(1, bottom - top);
    const spread = half * Math.sin(Math.PI * Math.min(1, 0.25 + t * 0.75));
    for (let x = 13; x <= 19; x++) {
      if (!inPane(x, y)) continue;
      const d = Math.abs(x - cx);
      if (d > spread) continue;
      const inner = spread - 1.05;
      put(buf, x, y, d <= inner && t > 0.2 ? C.core : C.bright);
    }
  }
}

/** A four-point star flash centred at (cx, cy) with field-biased arms. */
function drawStar(
  buf,
  { cx, cy, field, back, side, diag, dim, fieldDir },
) {
  const tip = dim ? C.glass : C.bright;
  const mid = dim ? C.bright : C.core;
  const ray = (dx, dy, len) => {
    for (let i = 0; i <= len; i++) {
      const color = i < len * 0.35 ? mid : i < len * 0.75 ? tip : C.glass;
      put(buf, cx + dx * i, cy + dy * i, color);
    }
  };
  ray(0, fieldDir, field);
  ray(0, -fieldDir, back);
  ray(1, 0, side);
  ray(-1, 0, side);
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      for (let i = 1; i <= diag; i++) {
        put(buf, cx + sx * i, cy + sy * i, i <= diag * 0.6 ? tip : C.glass);
      }
    }
  }
  // Bright diamond core.
  put(buf, cx, cy, C.core);
  put(buf, cx - 1, cy, C.core);
  put(buf, cx + 1, cy, C.core);
  put(buf, cx, cy - 1, C.core);
  put(buf, cx, cy + 1, C.core);
  const thick = Math.max(field, side) >= 8;
  if (thick) {
    put(buf, cx - 1, cy - 1, C.bright);
    put(buf, cx + 1, cy - 1, C.bright);
    put(buf, cx - 1, cy + 1, C.bright);
    put(buf, cx + 1, cy + 1, C.bright);
  }
}

const IDLE_PARAMS = [
  { cx: 16, top: 13, bottom: 21, half: 2.6 },
  { cx: 16, top: 12, bottom: 21, half: 3.0, spark: [17, 11] },
  { cx: 15.5, top: 14, bottom: 21, half: 2.5 },
  { cx: 16, top: 14, bottom: 21, half: 2.1 },
  { cx: 16.5, top: 13, bottom: 21, half: 2.8, spark: [14, 12] },
  { cx: 16, top: 13, bottom: 21, half: 2.6 },
];

/** One idle frame: lantern with a flickering flame. */
function idleFrame(index) {
  const buf = canvas();
  drawLantern(buf);
  const p = IDLE_PARAMS[index];
  drawFlame(buf, p);
  if (p.spark) put(buf, p.spark[0], p.spark[1], C.core);
  return buf;
}

/** One cooldown frame: lantern with a dimmed glass and low flame. */
function cooldownFrame(index) {
  const buf = canvas();
  drawLantern(buf);
  // Dim the glass panes by overpainting with a darker amber.
  for (let y = 10; y <= 22; y++) {
    for (let x = 13; x <= 19; x++) {
      if (!inPane(x, y)) continue;
      const i = (y * SIZE + x) * 4;
      if (buf[i + 3] === 0) continue;
      buf[i] = 120;
      buf[i + 1] = 90;
      buf[i + 2] = 40;
    }
  }
  const p = IDLE_PARAMS[index % IDLE_PARAMS.length];
  drawFlame(buf, { cx: p.cx, top: 16, bottom: 20, half: 1.4 });
  return buf;
}

/** One flare frame; `fieldDir` is +1 down (south strip) or -1 up (north). */
function flareFrame(index, fieldDir) {
  const buf = canvas();
  drawLantern(buf);
  const rest = IDLE_PARAMS[0];
  if (index === 0 || index === 7) {
    drawFlame(buf, rest);
    return buf;
  }
  const cx = 16;
  const cy = 16;
  if (index === 1) {
    drawFlame(buf, { cx, top: 11, bottom: 22, half: 3.4 });
    drawStar(buf, {
      cx,
      cy,
      field: 2,
      back: 2,
      side: 1,
      diag: 0,
      dim: true,
      fieldDir,
    });
    return buf;
  }
  if (index === 2) {
    drawFlame(buf, { cx, top: 12, bottom: 22, half: 3.2 });
    drawStar(buf, {
      cx,
      cy,
      field: 6,
      back: 4,
      side: 4,
      diag: 2,
      fieldDir,
    });
    return buf;
  }
  if (index === 3) {
    drawFlame(buf, { cx, top: 12, bottom: 22, half: 3.2 });
    drawStar(buf, {
      cx,
      cy,
      field: 10,
      back: 6,
      side: 7,
      diag: 4,
      fieldDir,
    });
    return buf;
  }
  if (index === 4) {
    drawFlame(buf, { cx, top: 12, bottom: 22, half: 3.4 });
    drawStar(buf, {
      cx,
      cy,
      field: 11,
      back: 7,
      side: 9,
      diag: 5,
      fieldDir,
    });
    return buf;
  }
  if (index === 5) {
    drawFlame(buf, { cx, top: 13, bottom: 22, half: 3.0 });
    drawStar(buf, {
      cx,
      cy,
      field: 8,
      back: 5,
      side: 6,
      diag: 3,
      dim: true,
      fieldDir,
    });
    return buf;
  }
  // index 6: fading embers drifting toward the field.
  drawFlame(buf, { cx, top: 15, bottom: 21, half: 2.2 });
  const embers = [
    [10, 11],
    [22, 12],
    [12, 8],
    [20, 7],
  ];
  for (const [ex, ey] of embers) {
    const y = cy + (ey - cy) * fieldDir;
    put(buf, ex, Math.round(y), C.bright);
  }
  return buf;
}

function framesToStrip(frames) {
  const w = SIZE * frames.length;
  const rgba = new Uint8Array(w * SIZE * 4);
  frames.forEach((frame, f) => {
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const src = (y * SIZE + x) * 4;
        const dst = (y * w + f * SIZE + x) * 4;
        rgba[dst] = frame[src];
        rgba[dst + 1] = frame[src + 1];
        rgba[dst + 2] = frame[src + 2];
        rgba[dst + 3] = frame[src + 3];
      }
    }
  });
  return { w, h: SIZE, rgba };
}

function stats(frame) {
  const colors = new Set();
  let minX = SIZE;
  let minY = SIZE;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const i = (y * SIZE + x) * 4;
      if (frame[i + 3] === 0) continue;
      colors.add(`${frame[i]},${frame[i + 1]},${frame[i + 2]}`);
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }
  }
  return {
    colors: colors.size,
    bbox: { minX, minY, maxX, maxY, width: maxX - minX + 1, height: maxY - minY + 1 },
  };
}

/** Scale a frame 8x onto an RGBA sheet cell for visual review. */
function previewSheet(strips) {
  const cell = SIZE * 8;
  const cols = Math.max(...strips.map((s) => s.frames.length));
  const rows = strips.length;
  const w = cell * cols;
  const h = cell * rows;
  const rgba = new Uint8Array(w * h * 4).fill(28);
  for (let i = 3; i < rgba.length; i += 4) rgba[i] = 255;
  strips.forEach((strip, row) => {
    strip.frames.forEach((frame, f) => {
      for (let y = 0; y < SIZE; y++) {
        for (let x = 0; x < SIZE; x++) {
          const src = (y * SIZE + x) * 4;
          if (frame[src + 3] === 0) continue;
          for (let dy = 0; dy < 8; dy++) {
            for (let dx = 0; dx < 8; dx++) {
              const px = f * cell + x * 8 + dx;
              const py = row * cell + y * 8 + dy;
              const dst = (py * w + px) * 4;
              rgba[dst] = frame[src];
              rgba[dst + 1] = frame[src + 1];
              rgba[dst + 2] = frame[src + 2];
              rgba[dst + 3] = 255;
            }
          }
        }
      }
    });
  });
  return { w, h, rgba };
}

function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const manifest = {
    generatedBy: "tools/wall-defense-art/beacon-flare/build.mjs",
    method: "drawn locally (no image API); deterministic pixel shapes",
    size: SIZE,
    palette: Object.fromEntries(
      Object.entries(C).map(([name, c]) => [
        name,
        `#${[c[0], c[1], c[2]].map((v) => v.toString(16).padStart(2, "0")).join("")}`,
      ]),
    ),
    directions: {
      south: "faces down into the field (north-wall view)",
      north: "faces up into the field (south-wall view)",
    },
    clips: {
      idle: { frames: IDLE_FRAMES, fps: IDLE_FPS, loop: true },
      flare: { frames: FLARE_FRAMES, fps: FLARE_FPS, loop: false },
      cooldown: { frames: COOLDOWN_FRAMES, fps: COOLDOWN_FPS, loop: false },
    },
    strips: {},
  };
  const previews = [];
  for (const direction of ["south", "north"]) {
    const towardField = direction === "south" ? 1 : -1;
    const idle = Array.from({ length: IDLE_FRAMES }, (_, i) => idleFrame(i));
    const flare = Array.from({ length: FLARE_FRAMES }, (_, i) =>
      flareFrame(i, towardField),
    );
    const cooldown = Array.from({ length: COOLDOWN_FRAMES }, (_, i) =>
      cooldownFrame(i),
    );
    // Validate every frame against the shared sprite rules.
    for (const frame of [...idle, ...flare, ...cooldown]) {
      const s = stats(frame);
      if (s.colors > 12) throw new Error(`too many colors: ${s.colors}`);
      if (s.bbox.width > 24 || s.bbox.height > 24) {
        throw new Error(`silhouette too large: ${JSON.stringify(s.bbox)}`);
      }
    }
    for (const [clip, frames] of [
      ["idle", idle],
      ["flare", flare],
      ["cooldown", cooldown],
    ]) {
      const strip = framesToStrip(frames);
      const file = `${direction}_${clip}.png`;
      fs.writeFileSync(path.join(OUT_DIR, file), encodePng(strip.w, strip.h, strip.rgba));
      manifest.strips[`${direction}_${clip}`] = {
        file,
        width: strip.w,
        height: strip.h,
        frames: frames.map((f) => stats(f)),
      };
      previews.push({ frames });
    }
  }
  fs.writeFileSync(MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`wrote ${OUT_DIR}/{south,north}_{idle,flare,cooldown}.png`);
  if (process.argv.includes("--preview")) {
    fs.mkdirSync(PREVIEW_DIR, { recursive: true });
    const sheet = previewSheet(previews);
    fs.writeFileSync(
      path.join(PREVIEW_DIR, "beacon_flare_sheet.png"),
      encodePng(sheet.w, sheet.h, sheet.rgba),
    );
    console.log(`wrote ${PREVIEW_DIR}/beacon_flare_sheet.png`);
  }
}

main();
