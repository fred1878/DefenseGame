import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createCanvas, loadImage, GlobalFonts } from "@napi-rs/canvas";
import { encodeGif } from "../../../wall-sentry-fix/gif-lib.mjs";

const HERE = fileURLToPath(new URL(".", import.meta.url));
GlobalFonts.registerFromPath(
  path.resolve(HERE, "../../../../public/fonts/pixelify-sans/PixelifySans-Variable.ttf"),
  "Pixelify Sans",
);
const meta = JSON.parse(fs.readFileSync(path.join(HERE, "capture.json"), "utf8"));
const rawDir = path.join(HERE, "raw");

// Right sentry is state index 1; side 1 in shot logs.
const rightShots = meta.shots.filter((s) => s.side === 1);
const leftShots = meta.shots.filter((s) => s.side === 0);
const t0 = rightShots[0].t;

const rawFrames = meta.frames.map((f) => ({ ...f, tMs: f.ts * 1000 }));
const imageCache = new Map();
async function rawImage(i) {
  if (!imageCache.has(i)) {
    const file = path.join(rawDir, `frame_${String(i).padStart(4, "0")}.jpg`);
    imageCache.set(i, await loadImage(file));
  }
  return imageCache.get(i);
}

// Crop box on the 1024x659 page, centred on the right sentry (from its live screen position).
const CROP = { x: 568, y: 100, size: 64 };

// Build frame-hold segments from the rAF state samples.
const samples = meta.samples;
const segs = [];
let cur = null;
for (const s of samples) {
  const key = `${s.clip}:${s.dir}:${s.frame}`;
  if (!cur || cur.key !== key) {
    if (cur) cur.endT = s.t;
    cur = {
      key,
      clip: s.clip,
      dir: s.dir,
      frame: s.frame,
      startT: s.t,
      endT: s.t,
    };
    segs.push(cur);
  }
}

const fireSegs = segs.filter((s) => s.clip === "fire");
const clips = [];
let clip = null;
for (const seg of fireSegs) {
  if (
    !clip ||
    (clip.segs.length &&
      clip.segs[clip.segs.length - 1].frame === 9 &&
      seg.frame === 0)
  ) {
    clip = { segs: [] };
    clips.push(clip);
  }
  clip.segs.push(seg);
}
const completeClips = clips.filter((c) => c.segs.length === 10);
if (completeClips.length < 4) {
  throw new Error(`expected 4 complete clips, got ${completeClips.length}`);
}
const allShots = [...rightShots, ...leftShots];

function pickFrame(seg) {
  const mid = (seg.startT + seg.endT) / 2;
  let best = null;
  let bestD = Infinity;
  for (const f of rawFrames) {
    if (f.tMs < seg.startT || f.tMs > seg.endT) continue;
    const d = Math.abs(f.tMs - mid);
    if (d < bestD) {
      bestD = d;
      best = f;
    }
  }
  if (!best) {
    for (const f of rawFrames) {
      const d = Math.abs(f.tMs - mid);
      if (d < bestD) {
        bestD = d;
        best = f;
      }
    }
  }
  return best;
}
function shotsIn(seg) {
  return rightShots.filter((s) => s.t >= seg.startT && s.t < seg.endT);
}

const chosen = completeClips.map((c) => {
  const frames = new Map();
  for (const seg of c.segs) {
    const f = pickFrame(seg);
    frames.set(seg.frame, {
      raw: f,
      seg,
      dtMs: f.tMs - t0,
      shots: shotsIn(seg),
    });
  }
  const start = c.segs[0].startT;
  const end = c.segs[c.segs.length - 1].endT;
  return { start, end, frames, segs: c.segs };
});

async function drawCrop(ctx, raw, x, y, scale) {
  const img = await rawImage(raw.i);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(
    img,
    CROP.x,
    CROP.y,
    CROP.size,
    CROP.size,
    x,
    y,
    CROP.size * scale,
    CROP.size * scale,
  );
}

// ---------- Contact sheet: 4 complete clips, all 10 frames each ----------
async function buildContactSheet() {
  const SCALE = 3;
  const TILE = CROP.size * SCALE; // 192
  const MX = 16;
  const ROW_LABEL_W = 126;
  const COL_GAP = 8;
  const ROW_GAP = 10;
  const LABEL_H = 30;
  const HEADER_H = 62;
  const COL_HEADER_H = 28;
  const W = MX + ROW_LABEL_W + 10 * TILE + 9 * COL_GAP + MX;
  const rowH = TILE + LABEL_H + ROW_GAP;
  const H = HEADER_H + COL_HEADER_H + 4 * rowH + MX;

  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#1b1916";
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = "#f2ead8";
  ctx.font = 'bold 22px Pixelify Sans';
  ctx.fillText(
    "LIVE CAPTURE — wall L8 (Scatter Bolts) — Rallying Cry active — right sentry west fire",
    MX,
    28,
  );
  ctx.fillStyle = "#b9b1a0";
  ctx.font = '14px Pixelify Sans';
  ctx.fillText(
    `Running game, CDP screencast ${meta.fps} fps. Shots every ~580 ms (cooldown 700 ms × 1.25 from Rallying Cry); each fire clip plays all frames 0–9 at 12 fps before restarting at frame 0. Crop 64×64 page px, 3× nearest.`,
    MX,
    51,
  );

  ctx.font = 'bold 14px Pixelify Sans';
  ctx.textAlign = "center";
  for (let f = 0; f < 10; f++) {
    const x = MX + ROW_LABEL_W + f * (TILE + COL_GAP) + TILE / 2;
    ctx.fillStyle = "#d8cfbc";
    ctx.fillText(`Frame ${f}`, x, HEADER_H + 18);
  }
  ctx.textAlign = "left";

  for (let ci = 0; ci < 4; ci++) {
    const cp = chosen[ci];
    const y0 = HEADER_H + COL_HEADER_H + ci * rowH;
    ctx.fillStyle = "#f0c66a";
    ctx.font = 'bold 18px Pixelify Sans';
    ctx.fillText(`Clip ${ci + 1}`, MX, y0 + 26);
    ctx.fillStyle = "#b9b1a0";
    ctx.font = '13px Pixelify Sans';
    ctx.fillText(
      `+${((cp.start - t0) / 1000).toFixed(2)}–${((cp.end - t0) / 1000).toFixed(2)} s`,
      MX,
      y0 + 50,
    );
    ctx.fillText(
      `${Math.round(cp.end - cp.start)} ms`,
      MX,
      y0 + 68,
    );
    for (let f = 0; f < 10; f++) {
      const tile = cp.frames.get(f);
      const x = MX + ROW_LABEL_W + f * (TILE + COL_GAP);
      const y = y0;
      ctx.fillStyle = "#2a251f";
      ctx.fillRect(x - 2, y - 2, TILE + 4, TILE + 4);
      await drawCrop(ctx, tile.raw, x, y, SCALE);
      const hasShot = tile.shots.length > 0;
      ctx.strokeStyle = hasShot ? "#ffb347" : "#3a342c";
      ctx.lineWidth = hasShot ? 3 : 2;
      ctx.strokeRect(x - 1.5, y - 1.5, TILE + 3, TILE + 3);
      ctx.fillStyle = "#1b1916";
      ctx.fillRect(x, y + TILE, TILE, LABEL_H);
      ctx.fillStyle = hasShot ? "#ffcf7a" : "#d8cfbc";
      ctx.font = 'bold 12px Pixelify Sans';
      ctx.fillText(
        `f${f} · +${(tile.dtMs / 1000).toFixed(2)} s${hasShot ? " · SHOT QUEUED" : ""}`,
        x + 4,
        y + TILE + 19,
      );
    }
  }
  const out = path.join(HERE, "rapid-l8-rally-contact.png");
  fs.writeFileSync(out, canvas.toBuffer("image/png"));
  return { file: out, width: W, height: H };
}

// ---------- Boundary sheet: last 3 frames of a clip + first 2 of the next ----------
async function buildBoundarySheet() {
  const SCALE = 4;
  const TILE = CROP.size * SCALE; // 256
  const MX = 16;
  const GAP = 8;
  const BOUNDARY_GAP = 24;
  const LABEL_H = 32;
  const ROW_LABEL_H = 26;
  const ROW_GAP = 12;
  const HEADER_H = 62;
  const COL_HEADER_H = 34;
  const W = MX + 5 * TILE + 3 * GAP + BOUNDARY_GAP + MX;
  const rowH = ROW_LABEL_H + TILE + LABEL_H + ROW_GAP;
  const H = HEADER_H + COL_HEADER_H + 3 * rowH + MX;

  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#1b1916";
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#f2ead8";
  ctx.font = 'bold 22px Pixelify Sans';
  ctx.fillText(
    "LIVE CAPTURE — clip boundary — frame 9 finishes the recoil before frame 0 of the next clip",
    MX,
    28,
  );
  ctx.fillStyle = "#b9b1a0";
  ctx.font = '14px Pixelify Sans';
  ctx.fillText(
    "L8 Scatter Bolts + Rallying Cry (cooldown ×1.25). Shots arrive every ~580 ms while a clip is playing; the next clip starts only after the last frame (9) has played.",
    MX,
    51,
  );

  const cols = [
    { clipOffset: 0, frame: 7, label: "prev clip · frame 7" },
    { clipOffset: 0, frame: 8, label: "frame 8" },
    { clipOffset: 0, frame: 9, label: "frame 9 · last" },
    { clipOffset: 1, frame: 0, label: "next clip · frame 0" },
    { clipOffset: 1, frame: 1, label: "frame 1" },
  ];
  const colX = [];
  let cx = MX;
  for (let i = 0; i < cols.length; i++) {
    if (i === 3) cx += BOUNDARY_GAP;
    colX.push(cx);
    cx += TILE + GAP;
  }
  ctx.font = 'bold 14px Pixelify Sans';
  ctx.textAlign = "center";
  for (let i = 0; i < cols.length; i++) {
    ctx.fillStyle = i >= 3 ? "#ffcf7a" : "#d8cfbc";
    ctx.fillText(cols[i].label, colX[i] + TILE / 2, HEADER_H + 18);
  }
  ctx.textAlign = "left";

  for (let b = 0; b < 3; b++) {
    const rowTop = HEADER_H + COL_HEADER_H + b * rowH;
    const y0 = rowTop + ROW_LABEL_H;
    const prev = chosen[b];
    const next = chosen[b + 1];
    const prevEnd = prev.frames.get(9);
    const nextStart = next.frames.get(0);
    const leftShot = rightShots.filter(
      (s) => s.t >= prev.start && s.t < prev.end,
    );
    ctx.fillStyle = "#f0c66a";
    ctx.font = 'bold 15px Pixelify Sans';
    ctx.fillText(
      `Clips ${b + 1} to ${b + 2}   (clip ${b + 1} ends +${((prev.end - t0) / 1000).toFixed(2)} s; clip ${b + 2} starts +${((next.start - t0) / 1000).toFixed(2)} s)`,
      MX,
      rowTop + 18,
    );
    for (let i = 0; i < cols.length; i++) {
      const isNext = cols[i].clipOffset === 1;
      const cp = isNext ? next : prev;
      const tile = cp.frames.get(cols[i].frame);
      const x = colX[i];
      const y = y0;
      ctx.fillStyle = "#2a251f";
      ctx.fillRect(x - 2, y - 2, TILE + 4, TILE + 4);
      await drawCrop(ctx, tile.raw, x, y, SCALE);
      ctx.strokeStyle = isNext ? "#ffb347" : "#3a342c";
      ctx.lineWidth = 2;
      ctx.strokeRect(x - 1, y - 1, TILE + 2, TILE + 2);
      ctx.fillStyle = "#1b1916";
      ctx.fillRect(x, y + TILE, TILE, LABEL_H);
      ctx.fillStyle = isNext ? "#ffcf7a" : "#d8cfbc";
      ctx.font = 'bold 13px Pixelify Sans';
      const extra =
        cols[i].frame === 9
          ? ` · hold ${Math.round(tile.seg.endT - tile.seg.startT)} ms`
          : "";
      ctx.fillText(
        `t +${(tile.dtMs / 1000).toFixed(2)} s${extra}`,
        x + 6,
        y + TILE + 21,
      );
    }
  }
  const out = path.join(HERE, "rapid-l8-rally-boundaries.png");
  fs.writeFileSync(out, canvas.toBuffer("image/png"));
  return { file: out, width: W, height: H };
}

// ---------- Full-page still at clip 2 frame 4 ----------
async function buildLivePage() {
  const tile = chosen[1].frames.get(4);
  const img = await rawImage(tile.raw.i);
  const canvas = createCanvas(img.width, img.height);
  const ctx = canvas.getContext("2d");
  ctx.drawImage(img, 0, 0);
  const out = path.join(HERE, "rapid-l8-rally-live-page.png");
  fs.writeFileSync(out, canvas.toBuffer("image/png"));
  return {
    file: out,
    width: img.width,
    height: img.height,
    rawFrame: tile.raw.i,
    tMs: Math.round(tile.dtMs),
  };
}

// ---------- Quantized live GIF (crop scaled 4x, ~25 fps real timing) ----------
function buildPalette(pixelArrays, k) {
  // Weighted histogram on 5 bits per channel.
  const hist = new Map();
  for (const rgba of pixelArrays) {
    for (let i = 0; i < rgba.length; i += 4) {
      const key =
        ((rgba[i] >> 3) << 10) | ((rgba[i + 1] >> 3) << 5) | (rgba[i + 2] >> 3);
      let h = hist.get(key);
      if (!h) {
        h = [0, 0, 0, 0, 0]; // count, sumR, sumG, sumB, unused
        hist.set(key, h);
      }
      h[0]++;
      h[1] += rgba[i];
      h[2] += rgba[i + 1];
      h[3] += rgba[i + 2];
    }
  }
  const pts = [...hist.values()].map((h) => ({
    r: Math.round(h[1] / h[0]),
    g: Math.round(h[2] / h[0]),
    b: Math.round(h[3] / h[0]),
    w: h[0],
  }));
  const makeBox = (arr) => {
    const range = [0, 0, 0];
    let ch = 0;
    for (let c = 0; c < 3; c++) {
      let lo = 255;
      let hi = 0;
      for (const p of arr) {
        const v = c === 0 ? p.r : c === 1 ? p.g : p.b;
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
      range[c] = hi - lo;
      if (range[c] > range[ch]) ch = c;
    }
    return { pts: arr, range, ch };
  };
  let boxes = [makeBox(pts.slice())];
  while (boxes.length < k) {
    let bi = -1;
    let best = 0;
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      if (b.pts.length < 2 || b.range[b.ch] === 0) continue;
      const total = b.pts.reduce((s, p) => s + p.w, 0);
      const score = b.range[b.ch] * Math.sqrt(total);
      if (score > best) {
        best = score;
        bi = i;
      }
    }
    if (bi < 0) break;
    const b = boxes[bi];
    const ch = b.ch;
    const sorted = b.pts
      .slice()
      .sort((p, q) => (ch === 0 ? p.r - q.r : ch === 1 ? p.g - q.g : p.b - q.b));
    let total = 0;
    for (const p of sorted) total += p.w;
    let acc = 0;
    let mid = 1;
    for (let i = 0; i < sorted.length - 1; i++) {
      acc += sorted[i].w;
      if (acc >= total / 2) {
        mid = i + 1;
        break;
      }
    }
    boxes.splice(bi, 1, makeBox(sorted.slice(0, mid)), makeBox(sorted.slice(mid)));
  }
  let pal = boxes.map((b) => {
    let w = 0;
    const sum = [0, 0, 0];
    for (const p of b.pts) {
      w += p.w;
      sum[0] += p.r * p.w;
      sum[1] += p.g * p.w;
      sum[2] += p.b * p.w;
    }
    return [
      Math.round(sum[0] / w),
      Math.round(sum[1] / w),
      Math.round(sum[2] / w),
    ];
  });
  // Weighted k-means refinement.
  for (let it = 0; it < 8; it++) {
    const sums = pal.map(() => [0, 0, 0, 0]);
    for (const p of pts) {
      let bi = 0;
      let bd = Infinity;
      for (let j = 0; j < pal.length; j++) {
        const c = pal[j];
        const d =
          (c[0] - p.r) ** 2 + (c[1] - p.g) ** 2 + (c[2] - p.b) ** 2;
        if (d < bd) {
          bd = d;
          bi = j;
        }
      }
      sums[bi][0] += p.r * p.w;
      sums[bi][1] += p.g * p.w;
      sums[bi][2] += p.b * p.w;
      sums[bi][3] += p.w;
    }
    let moved = false;
    for (let j = 0; j < pal.length; j++) {
      if (!sums[j][3]) continue;
      const c = [
        Math.round(sums[j][0] / sums[j][3]),
        Math.round(sums[j][1] / sums[j][3]),
        Math.round(sums[j][2] / sums[j][3]),
      ];
      if (c[0] !== pal[j][0] || c[1] !== pal[j][1] || c[2] !== pal[j][2]) {
        moved = true;
        pal[j] = c;
      }
    }
    if (!moved) break;
  }
  const seen = new Set();
  const unique = [];
  for (const c of pal) {
    const key = (c[0] << 16) | (c[1] << 8) | c[2];
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(c);
    }
  }
  if (unique.length > 255) unique.length = 255;
  return unique;
}

async function buildGif() {
  const SCALE = 4;
  const TILE = CROP.size * SCALE; // 256
  const startT = chosen[0].start - 80;
  const endT = chosen[3].end + 80;
  const sampled = [];
  let nextT = startT;
  for (const f of rawFrames) {
    if (f.tMs < startT) continue;
    if (f.tMs > endT) break;
    if (f.tMs >= nextT) {
      sampled.push(f);
      nextT = f.tMs + 40; // ~25 fps
    }
  }
  const delaysCs = sampled.map((f, i) => {
    const next = sampled[i + 1]?.tMs ?? endT;
    return Math.max(2, Math.round((next - f.tMs) / 10));
  });

  // Render each sampled frame at 4x nearest into RGBA buffers.
  const rgbaFrames = [];
  for (const f of sampled) {
    const img = await rawImage(f.i);
    const canvas = createCanvas(TILE, TILE);
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(
      img,
      CROP.x,
      CROP.y,
      CROP.size,
      CROP.size,
      0,
      0,
      TILE,
      TILE,
    );
    rgbaFrames.push(ctx.getImageData(0, 0, TILE, TILE).data);
  }

  // Build the palette from the unscaled crop pixels (all sampled frames).
  const palettePixels = [];
  for (const f of sampled) {
    const img = await rawImage(f.i);
    const canvas = createCanvas(CROP.size, CROP.size);
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(
      img,
      CROP.x,
      CROP.y,
      CROP.size,
      CROP.size,
      0,
      0,
      CROP.size,
      CROP.size,
    );
    palettePixels.push(ctx.getImageData(0, 0, CROP.size, CROP.size).data);
  }
  const palette = buildPalette(palettePixels, 255);
  const colorToIndex = new Map();
  const cache = new Map();
  function indexFor(r, g, b) {
    const key = (r << 16) | (g << 8) | b;
    let idx = cache.get(key);
    if (idx !== undefined) return idx;
    let bd = Infinity;
    idx = 0;
    for (let j = 0; j < palette.length; j++) {
      const c = palette[j];
      const d = (c[0] - r) ** 2 + (c[1] - g) ** 2 + (c[2] - b) ** 2;
      if (d < bd) {
        bd = d;
        idx = j;
      }
    }
    cache.set(key, idx);
    return idx;
  }

  const frames = rgbaFrames.map((rgba) => {
    const idx = new Uint8Array(TILE * TILE);
    for (let p = 0, i = 0; p < idx.length; p++, i += 4) {
      idx[p] = indexFor(rgba[i], rgba[i + 1], rgba[i + 2]);
    }
    return idx;
  });

  const buf = encodeGif({ frames, palette, delaysCs });
  const out = path.join(HERE, "rapid-l8-rally-live.gif");
  fs.writeFileSync(out, buf);
  return {
    file: out,
    width: TILE,
    height: TILE,
    frames: frames.length,
    paletteColors: palette.length,
    totalMs: delaysCs.reduce((a, b) => a + b, 0) * 10,
    bytes: buf.length,
    firstSampleMs: Math.round(sampled[0].tMs - t0),
    lastSampleMs: Math.round(sampled[sampled.length - 1].tMs - t0),
  };
}

const contact = await buildContactSheet();
const boundaries = await buildBoundarySheet();
const livePage = await buildLivePage();
const gif = await buildGif();

const report = {
  t0,
  fps: meta.fps,
  rightShots: rightShots.map((s) => ({
    ms: s.t - t0,
    beforeClip: s.before.clip,
    beforeFrame: s.before.frame,
    queued: s.before.clip === "fire",
    rally: s.rally,
  })),
  completeClips: chosen.map((cp, i) => ({
    clip: i + 1,
    startMs: cp.start - t0,
    endMs: cp.end - t0,
    durationMs: cp.end - cp.start,
    frames: cp.segs.map((s) => ({
      frame: s.frame,
      startMs: s.startT - t0,
      holdMs: s.endT - s.startT,
      shotDuring: shotsIn(s).length > 0,
    })),
  })),
  artifacts: { contact, boundaries, livePage, gif },
};
fs.writeFileSync(path.join(HERE, "analysis.json"), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report.artifacts, null, 2));
console.log(
  JSON.stringify(
    report.completeClips.map((c) => ({
      clip: c.clip,
      startMs: c.startMs,
      endMs: c.endMs,
      durationMs: Math.round(c.durationMs),
      frames: c.frames.map((f) => f.frame).join(""),
      shotFrames: c.frames
        .filter((f) => f.shotDuring)
        .map((f) => f.frame),
    })),
    null,
    2,
  ),
);
