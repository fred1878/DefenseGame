import fs from "node:fs";
import path from "node:path";
import { decodePng, encodePng } from "../wall-sentry-fix/png-lib.mjs";

// Build the distinct tier 2/3 Pitch Spouts and Wall Scorpion runtime strips
// from the raw frames generated under outputs/wall-defense-art-tiers/.
// Base stills come from the ArtGenerationPipeline CLI (create-image-pixen);
// clips come from PixelLab animate-with-text-v3. See README.md.
//
// Run from the repo root:
//   node tools/wall-defense-art/tier-art/build.mjs

const RAW_ROOT = "outputs/wall-defense-art-tiers";
const MANIFEST = "tools/wall-defense-art/tier-art/manifest.json";
const PREVIEW = "outputs/wall-defense-art-tiers/preview";
const SIZE = 32;
const MAX_COLORS = 12;
const MAX_SILHOUETTE = 24;
const ALPHA_THRESHOLD = 128;

const DEFENSES = {
  "pitch-spouts": {
    spriteRoot: "pitch_spouts",
    clips: { idle: { frames: 4, fps: 4, loop: true }, spray: { frames: 6, fps: 12, loop: false } },
    tiers: {
      tier2: {
        name: "Burning Spray",
        palette: ["#0c0907", "#14100c", "#2a1a12", "#4a483d", "#777365", "#a39c86", "#8a8f96", "#a83e20", "#cb6030", "#ff8a3d", "#ffd08a", "#542820"],
        action: "spray",
        idleRawCount: 4,
        actionRawCount: 5,
      },
      tier3: {
        name: "Boiling Pitch",
        palette: ["#0c0907", "#14100c", "#2a1a12", "#4a483d", "#777365", "#a39c86", "#8a8f96", "#3a7296", "#5c9cbe", "#7fd4f0", "#b7f2ff", "#e8fbff"],
        action: "spray",
        idleRawCount: 4,
        actionRawCount: 5,
      },
    },
  },
  "wall-scorpion": {
    spriteRoot: "wall_scorpion",
    clips: { idle: { frames: 6, fps: 6, loop: true }, fire: { frames: 5, fps: 12, loop: false } },
    tiers: {
      tier2: {
        name: "Stake Bolt",
        palette: ["#0c0907", "#14100c", "#2a1a12", "#4a483d", "#777365", "#a39c86", "#8a8f96", "#4e7042", "#80ba66", "#8fe36b", "#c8f5a8", "#e8ffdd"],
        action: "fire",
        idleRawCount: 6,
        actionRawCount: 4,
      },
      tier3: {
        name: "Shatter Bolt",
        palette: ["#0c0907", "#14100c", "#2a1a12", "#4a483d", "#777365", "#a39c86", "#8a8f96", "#96382c", "#c94c3a", "#ff6b5a", "#ff9a7a", "#ffe0c8"],
        action: "fire",
        idleRawCount: 6,
        actionRawCount: 4,
      },
    },
  },
};

const hexToRgb = (hex) => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
const rgbKey = (r, g, b) => `${r},${g},${b}`;

function loadRaw(file) {
  const png = decodePng(fs.readFileSync(file));
  if (png.w !== SIZE || png.h !== SIZE) throw new Error(`${file}: expected ${SIZE}x${SIZE}, got ${png.w}x${png.h}`);
  return png.data;
}

function harden(data) {
  const out = new Uint8ClampedArray(SIZE * SIZE * 4);
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < ALPHA_THRESHOLD) continue;
    out[i] = data[i];
    out[i + 1] = data[i + 1];
    out[i + 2] = data[i + 2];
    out[i + 3] = 255;
  }
  return out;
}

function pixelDiff(a, b) {
  let n = 0;
  for (let i = 0; i < a.length; i += 4) {
    const aa = a[i + 3] === 255;
    const ba = b[i + 3] === 255;
    if (!aa && !ba) continue;
    if (aa !== ba) {
      n++;
      continue;
    }
    if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 24) n++;
  }
  return n;
}

function shiftFrame(data, dx, dy) {
  if (dx === 0 && dy === 0) return new Uint8ClampedArray(data);
  const out = new Uint8ClampedArray(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= SIZE || ny >= SIZE) continue;
      const p = (y * SIZE + x) * 4;
      if (data[p + 3] !== 255) continue;
      const q = (ny * SIZE + nx) * 4;
      out[q] = data[p];
      out[q + 1] = data[p + 1];
      out[q + 2] = data[p + 2];
      out[q + 3] = 255;
    }
  }
  return out;
}

function alignToBase(data, base) {
  let best = { diff: Infinity, dx: 0, dy: 0 };
  for (let dy = -3; dy <= 3; dy++) {
    for (let dx = -3; dx <= 3; dx++) {
      const d = pixelDiff(shiftFrame(data, dx, dy), base);
      if (d < best.diff) best = { diff: d, dx, dy };
    }
  }
  return { data: shiftFrame(data, best.dx, best.dy), dx: best.dx, dy: best.dy, diff: best.diff };
}

function bboxOf(data) {
  let minX = SIZE;
  let maxX = -1;
  let minY = SIZE;
  let maxY = -1;
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      if (data[(y * SIZE + x) * 4 + 3] === 255) {
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
      }
    }
  }
  if (maxX < 0) throw new Error("empty frame");
  return { minX, maxX, minY, maxY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

function resampleCoverage(src, x0, y0, w, h, tw, th) {
  const out = new Uint8ClampedArray(tw * th * 4);
  for (let ty = 0; ty < th; ty++) {
    for (let tx = 0; tx < tw; tx++) {
      const fx0 = (tx * w) / tw;
      const fx1 = ((tx + 1) * w) / tw;
      const fy0 = (ty * h) / th;
      const fy1 = ((ty + 1) * h) / th;
      let covered = 0;
      let bestOverlap = 0;
      let best = null;
      for (let sy = Math.floor(fy0); sy < Math.ceil(fy1); sy++) {
        if (sy < 0 || sy >= h) continue;
        const oy = Math.min(fy1, sy + 1) - Math.max(fy0, sy);
        if (oy <= 0) continue;
        for (let sx = Math.floor(fx0); sx < Math.ceil(fx1); sx++) {
          if (sx < 0 || sx >= w) continue;
          const ox = Math.min(fx1, sx + 1) - Math.max(fx0, sx);
          if (ox <= 0) continue;
          const p = ((y0 + sy) * SIZE + (x0 + sx)) * 4;
          if (src[p + 3] !== 255) continue;
          const area = ox * oy;
          covered += area;
          if (area > bestOverlap) {
            bestOverlap = area;
            best = [src[p], src[p + 1], src[p + 2]];
          }
        }
      }
      const total = (fx1 - fx0) * (fy1 - fy0);
      if (best && covered / total >= 0.5) {
        const q = (ty * tw + tx) * 4;
        out[q] = best[0];
        out[q + 1] = best[1];
        out[q + 2] = best[2];
        out[q + 3] = 255;
      }
    }
  }
  return out;
}

function transformFrame(data, union, tw, th, scale) {
  const src = scale === 1
    ? (() => {
        const cropped = new Uint8ClampedArray(union.w * union.h * 4);
        for (let y = 0; y < union.h; y++) {
          for (let x = 0; x < union.w; x++) {
            const p = ((union.minY + y) * SIZE + (union.minX + x)) * 4;
            if (data[p + 3] !== 255) continue;
            const q = (y * union.w + x) * 4;
            cropped[q] = data[p];
            cropped[q + 1] = data[p + 1];
            cropped[q + 2] = data[p + 2];
            cropped[q + 3] = 255;
          }
        }
        return cropped;
      })()
    : resampleCoverage(data, union.minX, union.minY, union.w, union.h, tw, th);
  const out = new Uint8ClampedArray(SIZE * SIZE * 4);
  const ox = Math.floor((SIZE - tw) / 2);
  const oy = Math.floor((SIZE - th) / 2);
  for (let y = 0; y < th; y++) {
    for (let x = 0; x < tw; x++) {
      const p = (y * tw + x) * 4;
      if (src[p + 3] !== 255) continue;
      const q = ((oy + y) * SIZE + (ox + x)) * 4;
      out[q] = src[p];
      out[q + 1] = src[p + 1];
      out[q + 2] = src[p + 2];
      out[q + 3] = 255;
    }
  }
  return out;
}

function quantize(data, palette) {
  const out = new Uint8ClampedArray(data.length);
  const used = new Set();
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] !== 255) continue;
    let best = palette[0];
    let bd = Infinity;
    for (const c of palette) {
      const d = (c[0] - data[i]) ** 2 + (c[1] - data[i + 1]) ** 2 + (c[2] - data[i + 2]) ** 2;
      if (d < bd) {
        bd = d;
        best = c;
      }
    }
    used.add(rgbKey(best[0], best[1], best[2]));
    out[i] = best[0];
    out[i + 1] = best[1];
    out[i + 2] = best[2];
    out[i + 3] = 255;
  }
  return { data: out, colors: used.size };
}

function brokenFrame(data) {
  const out = new Uint8ClampedArray(data.length);
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] !== 255) continue;
    const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    const v = Math.max(8, Math.round(lum * 0.45));
    out[i] = v;
    out[i + 1] = v;
    out[i + 2] = Math.min(255, v + 6);
    out[i + 3] = 255;
  }
  return out;
}

function assertFrame(data, label) {
  const colors = new Set();
  let minX = SIZE, maxX = -1, minY = SIZE, maxY = -1;
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const p = (y * SIZE + x) * 4;
      const a = data[p + 3];
      if (a === 0) continue;
      if (a !== 255) throw new Error(`${label}: soft alpha`);
      colors.add(rgbKey(data[p], data[p + 1], data[p + 2]));
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
  }
  if (colors.size === 0) throw new Error(`${label}: empty frame`);
  if (colors.size > MAX_COLORS) throw new Error(`${label}: ${colors.size} colors > ${MAX_COLORS}`);
  const w = maxX - minX + 1;
  const h = maxY - minY + 1;
  if (w > MAX_SILHOUETTE || h > MAX_SILHOUETTE) throw new Error(`${label}: bbox ${w}x${h} > ${MAX_SILHOUETTE}`);
  return { colors: colors.size, bbox: { w, h } };
}

function encodeStrip(frames) {
  const w = SIZE * frames.length;
  const data = new Uint8Array(w * SIZE * 4);
  frames.forEach((frame, f) => {
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const p = (y * SIZE + x) * 4;
        const q = (y * w + f * SIZE + x) * 4;
        data[q] = frame[p];
        data[q + 1] = frame[p + 1];
        data[q + 2] = frame[p + 2];
        data[q + 3] = frame[p + 3];
      }
    }
  });
  return encodePng(w, SIZE, data);
}

function writePreview(file, rows) {
  const scale = 3;
  const cell = SIZE * scale;
  const gap = 4;
  const cols = Math.max(...rows.map((r) => r.frames.length));
  const w = cols * (cell + gap) + gap;
  const h = rows.length * (cell + gap) + gap;
  const data = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const c = ((i % w) + Math.floor(i / w)) % 2 === 0 ? 0x2a2720 : 0x26231d;
    data[i * 4] = c;
    data[i * 4 + 1] = c;
    data[i * 4 + 2] = c;
    data[i * 4 + 3] = 255;
  }
  rows.forEach((row, r) => {
    row.frames.forEach((frame, f) => {
      for (let y = 0; y < cell; y++) {
        for (let x = 0; x < cell; x++) {
          const p = (Math.floor(y / scale) * SIZE + Math.floor(x / scale)) * 4;
          if (frame[p + 3] !== 255) continue;
          const q = ((gap + r * (cell + gap) + y) * w + (gap + f * (cell + gap) + x)) * 4;
          data[q] = frame[p];
          data[q + 1] = frame[p + 1];
          data[q + 2] = frame[p + 2];
          data[q + 3] = 255;
        }
      }
    });
  });
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, encodePng(w, h, data));
}

const readFrame = (dir, name) => harden(loadRaw(path.join(dir, name)));

const manifest = {
  generatedBy: "ArtGenerationPipeline CLI (create-image-pixen) + PixelLab animate-with-text-v3",
  processedBy: "tools/wall-defense-art/tier-art/build.mjs",
  frameSize: SIZE,
  maxOpaqueColors: MAX_COLORS,
  maxSilhouette: MAX_SILHOUETTE,
  defenses: {},
};

const previewRows = new Map();

for (const [defId, def] of Object.entries(DEFENSES)) {
  const defenseManifest = {
    spriteRoot: `public/assets/sprites/${def.spriteRoot}`,
    clips: { ...def.clips, broken: { frames: 1, fps: 1, loop: false } },
    tiers: {},
  };
  previewRows.set(defId, []);
  for (const [tier, tierDef] of Object.entries(def.tiers)) {
    const palette = tierDef.palette.map(hexToRgb);
    if (palette.length > MAX_COLORS) throw new Error(`${tier} palette has ${palette.length} colors`);
    const tierManifest = { name: tierDef.name, palette: tierDef.palette, directions: {} };
    for (const dir of ["south", "north"]) {
      const baseDir = path.join(RAW_ROOT, defId, tier, dir);
      const baseRaw = harden(loadRaw(path.join(baseDir, "base.png")));
      const baseMeta = JSON.parse(fs.readFileSync(path.join(baseDir, "base.json"), "utf8"));
      const clipsMeta = {};
      const rawFrames = {};
      for (const clip of ["idle", tierDef.action]) {
        const clipDir = path.join(baseDir, clip);
        const done = JSON.parse(fs.readFileSync(path.join(clipDir, "done.json"), "utf8"));
        const files = fs.readdirSync(clipDir).filter((f) => f.endsWith(".png")).sort();
        const want = clip === "idle" ? tierDef.idleRawCount : tierDef.actionRawCount;
        if (files.length < want + 1) throw new Error(`${baseDir}/${clip}: expected ${want + 1} raw frames, got ${files.length}`);
        rawFrames[clip] = { files, done, want };
        clipsMeta[clip] = { jobId: done.jobId ?? null, rawFrameCount: files.length };
      }
      const picked = {};
      const shifts = {};
      for (const [clip, info] of Object.entries(rawFrames)) {
        const start = clip === "idle" ? 1 : tierDef.action === "spray" ? 1 : 2;
        const list = [];
        for (let i = 0; i < info.want; i++) {
          const name = info.files[start + i];
          if (!name) throw new Error(`${baseDir}/${clip}: missing raw frame ${start + i}`);
          const aligned = alignToBase(readFrame(path.join(baseDir, clip), name), baseRaw);
          list.push({ data: aligned.data, name });
          (shifts[clip] ??= []).push([aligned.dx, aligned.dy]);
        }
        if (clip !== "idle") {
          list.push({ data: baseRaw, name: "base.png" });
          (shifts[clip] ??= []).push([0, 0]);
        }
        picked[clip] = list;
      }
      const all = [baseRaw, ...picked.idle.map((f) => f.data), ...picked[tierDef.action].map((f) => f.data)];
      let union = null;
      for (const data of all) {
        const bb = bboxOf(data);
        if (!union) union = { minX: bb.minX, maxX: bb.maxX, minY: bb.minY, maxY: bb.maxY };
        else {
          union.minX = Math.min(union.minX, bb.minX);
          union.maxX = Math.max(union.maxX, bb.maxX);
          union.minY = Math.min(union.minY, bb.minY);
          union.maxY = Math.max(union.maxY, bb.maxY);
        }
      }
      union.w = union.maxX - union.minX + 1;
      union.h = union.maxY - union.minY + 1;
      const scale = Math.max(union.w, union.h) > MAX_SILHOUETTE ? MAX_SILHOUETTE / Math.max(union.w, union.h) : 1;
      const tw = Math.min(MAX_SILHOUETTE, Math.max(1, Math.round(union.w * scale)));
      const th = Math.min(MAX_SILHOUETTE, Math.max(1, Math.round(union.h * scale)));
      const prep = (data) => quantize(transformFrame(data, union, tw, th, scale), palette);
      const frames = {
        idle: picked.idle.map((f) => prep(f.data)),
        [tierDef.action]: picked[tierDef.action].map((f) => prep(f.data)),
      };
      frames.broken = [{ data: brokenFrame(frames.idle[0].data), colors: 0 }];
      let maxColors = 0;
      let maxSil = { w: 0, h: 0 };
      for (const clip of Object.keys(frames)) {
        for (let i = 0; i < frames[clip].length; i++) {
          const info = assertFrame(frames[clip][i].data, `${defId}/${tier}/${dir}/${clip}/${i}`);
          frames[clip][i].colors = info.colors;
          maxColors = Math.max(maxColors, info.colors);
          maxSil = { w: Math.max(maxSil.w, info.bbox.w), h: Math.max(maxSil.h, info.bbox.h) };
        }
      }
      const runtimeRoot = `public/assets/sprites/${def.spriteRoot}/${tier}`;
      const runtimeStrips = {};
      for (const clip of Object.keys(frames)) {
        const strip = path.join(runtimeRoot, `${dir}_${clip}.png`);
        fs.mkdirSync(path.dirname(strip), { recursive: true });
        fs.writeFileSync(strip, encodeStrip(frames[clip].map((f) => f.data)));
        runtimeStrips[clip] = strip;
        previewRows.get(defId).push({ frames: frames[clip].map((f) => f.data) });
      }
      tierManifest.directions[dir] = {
        baseSource: baseMeta.source ?? "base.png",
        jobIds: { ...clipsMeta, base: baseMeta.source ?? "base.png" },
        rawFrameCounts: {
          idle: rawFrames.idle.files.length,
          [tierDef.action]: rawFrames[tierDef.action].files.length,
        },
        idleSelection: picked.idle.map((f) => f.name),
        [`${tierDef.action}Selection`]: picked[tierDef.action].map((f) => f.name),
        alignmentShifts: shifts,
        unionBBox: { w: union.w, h: union.h },
        scale: Number(scale.toFixed(4)),
        placedSize: { w: tw, h: th },
        maxColors,
        maxSilhouette: maxSil,
        frameCounts: Object.fromEntries(Object.entries(frames).map(([clip, list]) => [clip, list.length])),
        runtimeStrips,
      };
      console.log(`${defId}/${tier}/${dir}: union ${union.w}x${union.h} scale=${scale.toFixed(3)} placed ${tw}x${th} | colors<=${maxColors} bbox<=${maxSil.w}x${maxSil.h}`);
    }
    defenseManifest.tiers[tier] = tierManifest;
  }
  manifest.defenses[defId] = defenseManifest;
  writePreview(path.join(PREVIEW, `${defId}_tiers.png`), previewRows.get(defId));
}

fs.mkdirSync(path.dirname(MANIFEST), { recursive: true });
fs.writeFileSync(MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`);
console.log("ALL DONE");
