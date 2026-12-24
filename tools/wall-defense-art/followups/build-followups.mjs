import fs from "node:fs";
import path from "node:path";
import { decodePng, encodePng } from "../wall-sentry-fix/png-lib.mjs";

// Wall-defense follow-up art:
//   - Broken strips (1 static frame, desaturated and darkened idle frame 0)
//     for every defense that can stand on a fallen wall, including the
//     generated Pitch Spouts / Wall Scorpion tier 2 and tier 3 strips.
//   - Rallying Cry spent strip (1 static frame, muted red banner).
//   - Validation of the existing tiered strips. Tier 2/3 Pitch Spouts and
//     Wall Scorpion shapes are generated art built by
//     tools/wall-defense-art/tier-art/build.mjs; this script never recolours
//     or overwrites them.
//
// Run from the repo root:
//   node tools/wall-defense-art/followups/build-followups.mjs
// Add --preview to write an enlarged review sheet under
// outputs/wall-followups-preview/.

const SPRITES = "public/assets/sprites";
const MANIFEST = "tools/wall-defense-art/followups/manifest.json";
const PREVIEW = "outputs/wall-followups-preview/followups.png";
const SIZE = 32;
const MAX_COLORS = 12;
const MAX_SIDE = 24;

const DIRS = ["south", "north"];

/** Tiered defenses: runtime folders are <root>/<tier>/<direction>_<clip>.png. */
const TIERED = {
  pitch_spouts: {
    clips: ["idle", "spray"],
    tiers: { tier2: "Burning Spray", tier3: "Boiling Pitch" },
  },
  wall_scorpion: {
    clips: ["idle", "fire"],
    tiers: { tier2: "Stake Bolt", tier3: "Shatter Bolt" },
  },
};

/** Flat (one-tier) defenses that get a broken strip, plus Rallying Cry spent. */
const FLAT_BROKEN = [
  ["ward_stones", ["idle", "proc"]],
  ["witchfire_braziers", ["idle", "burst"]],
  ["rallying_cry", ["idle", "rally"]],
  ["beacon_flare", ["idle", "flare", "cooldown"]],
];
const SPENT = ["rallying_cry"];

function readPng(file) {
  return decodePng(fs.readFileSync(file));
}

function writePng(file, png) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, encodePng(png.w, png.h, png.data));
}

function pixelOffset(png, frame, x, y) {
  return (y * png.w + frame * SIZE + x) * 4;
}

/** 1-frame strip from frame 0 of a strip, transformed per opaque pixel. */
function singleFrame(png, transform) {
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const s = pixelOffset(png, 0, x, y);
      if (png.data[s + 3] === 0) continue;
      const c = transform(png.data[s], png.data[s + 1], png.data[s + 2]);
      const d = (y * SIZE + x) * 4;
      data[d] = c[0];
      data[d + 1] = c[1];
      data[d + 2] = c[2];
      data[d + 3] = 255;
    }
  }
  return { w: SIZE, h: SIZE, data };
}

/** Broken: fully desaturated grey, darkened, with the faint cool tint the
 *  Wall Sentry broken strips use. */
function brokenPixel(r, g, b) {
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  const v = Math.max(8, Math.round(lum * 0.45));
  return [v, v, Math.min(255, v + 6)];
}

/** Spent: muted red, still readable as the rally banner but drained. */
function spentPixel(r, g, b) {
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  const mix = 0.55;
  const dim = 0.72;
  const out = (c) =>
    Math.max(0, Math.round((mix * c + (1 - mix) * lum) * dim));
  return [out(r), out(g), out(b)];
}

function frameStats(png, frame) {
  const colors = new Set();
  let minX = SIZE;
  let minY = SIZE;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const i = pixelOffset(png, frame, x, y);
      if (png.data[i + 3] === 0) continue;
      colors.add(`${png.data[i]},${png.data[i + 1]},${png.data[i + 2]}`);
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }
  }
  const width = maxX >= 0 ? maxX - minX + 1 : 0;
  const height = maxY >= 0 ? maxY - minY + 1 : 0;
  return {
    colors: colors.size,
    bbox: { minX, minY, maxX, maxY, width, height },
  };
}

function validateStrip(label, png) {
  if (png.h !== SIZE) throw new Error(`${label}: height ${png.h}`);
  if (png.w % SIZE !== 0) throw new Error(`${label}: width ${png.w}`);
  const frames = png.w / SIZE;
  const out = [];
  for (let f = 0; f < frames; f++) {
    const s = frameStats(png, f);
    if (s.colors > MAX_COLORS) {
      throw new Error(`${label} frame ${f}: ${s.colors} colours`);
    }
    if (s.bbox.width > MAX_SIDE || s.bbox.height > MAX_SIDE) {
      throw new Error(
        `${label} frame ${f}: silhouette ${s.bbox.width}x${s.bbox.height}`,
      );
    }
    if (s.colors === 0) throw new Error(`${label} frame ${f}: empty`);
    out.push(s);
  }
  return { width: png.w, height: png.h, frames: out };
}

function buildTiered(group) {
  const root = path.join(SPRITES, group);
  const strips = {};
  for (const tier of ["tier1", "tier2", "tier3"]) {
    for (const dir of DIRS) {
      for (const clip of TIERED[group].clips) {
        const file = path.join(root, tier, `${dir}_${clip}.png`);
        const png = readPng(file);
        strips[`${tier}/${dir}_${clip}`] = validateStrip(
          `${group}/${tier}/${dir}_${clip}`,
          png,
        );
      }
      const idle = readPng(path.join(root, tier, `${dir}_idle.png`));
      const broken = singleFrame(idle, brokenPixel);
      writePng(path.join(root, tier, `${dir}_broken.png`), broken);
      strips[`${tier}/${dir}_broken`] = validateStrip(
        `${group}/${tier}/${dir}_broken`,
        broken,
      );
    }
  }
  return strips;
}

function buildFlat() {
  const summary = {};
  for (const [group, clips] of FLAT_BROKEN) {
    const root = path.join(SPRITES, group);
    summary[group] = {};
    for (const dir of DIRS) {
      for (const clip of clips) {
        const png = readPng(path.join(root, `${dir}_${clip}.png`));
        summary[group][`${dir}_${clip}`] = validateStrip(
          `${group}/${dir}_${clip}`,
          png,
        );
      }
      const idle = readPng(path.join(root, `${dir}_idle.png`));
      const broken = singleFrame(idle, brokenPixel);
      writePng(path.join(root, `${dir}_broken.png`), broken);
      summary[group][`${dir}_broken`] = validateStrip(
        `${group}/${dir}_broken`,
        broken,
      );
      if (SPENT.includes(group)) {
        const spent = singleFrame(idle, spentPixel);
        writePng(path.join(root, `${dir}_spent.png`), spent);
        summary[group][`${dir}_spent`] = validateStrip(
          `${group}/${dir}_spent`,
          spent,
        );
      }
    }
  }
  return summary;
}

function previewSheet() {
  const rows = [];
  for (const group of ["pitch_spouts", "wall_scorpion"]) {
    const spec = TIERED[group];
    for (const tier of ["tier1", "tier2", "tier3"]) {
      for (const dir of ["south", "north"]) {
        const clips = [...spec.clips, "broken"];
        const cells = clips.map((clip) => ({
          clip,
          png: readPng(
            path.join(SPRITES, group, tier, `${dir}_${clip}.png`),
          ),
        }));
        rows.push({ label: `${group}/${tier}/${dir}`, cells });
      }
    }
  }
  for (const [group, clips] of FLAT_BROKEN) {
    for (const dir of ["south", "north"]) {
      const names = [
        ...clips,
        "broken",
        ...(SPENT.includes(group) ? ["spent"] : []),
      ];
      rows.push({
        label: `${group}/${dir}`,
        cells: names.map((clip) => ({
          clip,
          png: readPng(path.join(SPRITES, group, `${dir}_${clip}.png`)),
        })),
      });
    }
  }
  const scale = 5;
  const cols = Math.max(
    ...rows.map((r) =>
      r.cells.reduce((n, c) => n + c.png.w / SIZE, 0),
    ),
  );
  const cellW = SIZE * scale;
  const w = cols * cellW;
  const h = rows.length * cellW;
  const rgba = new Uint8Array(w * h * 4);
  for (let i = 3; i < rgba.length; i += 4) rgba[i] = 255;
  rows.forEach((row, rowIndex) => {
    let col = 0;
    for (const { png } of row.cells) {
      const frames = png.w / SIZE;
      for (let f = 0; f < frames; f++) {
        for (let y = 0; y < SIZE; y++) {
          for (let x = 0; x < SIZE; x++) {
            const i = pixelOffset(png, f, x, y);
            if (png.data[i + 3] === 0) continue;
            for (let dy = 0; dy < scale; dy++) {
              for (let dx = 0; dx < scale; dx++) {
                const px = (col + f) * cellW + x * scale + dx;
                const py = rowIndex * cellW + y * scale + dy;
                const d = (py * w + px) * 4;
                rgba[d] = png.data[i];
                rgba[d + 1] = png.data[i + 1];
                rgba[d + 2] = png.data[i + 2];
              }
            }
          }
        }
      }
      col += frames;
    }
  });
  fs.mkdirSync(path.dirname(PREVIEW), { recursive: true });
  fs.writeFileSync(PREVIEW, encodePng(w, h, rgba));
}

function main() {
  // Tier1 must hold the shipped base strips; tier2/3 hold the generated art.
  for (const group of Object.keys(TIERED)) {
    for (const dir of DIRS) {
      for (const clip of TIERED[group].clips) {
        for (const tier of ["tier1", "tier2", "tier3"]) {
          const strip = path.join(
            SPRITES,
            group,
            tier,
            `${dir}_${clip}.png`,
          );
          if (!fs.existsSync(strip)) throw new Error(`missing ${strip}`);
        }
      }
    }
  }
  const manifest = {
    generatedBy: "tools/wall-defense-art/followups/build-followups.mjs",
    method:
      "validates existing tier strips and rebuilds broken = greyscale x0.45 (+6 blue) of idle frame 0; spent = 55% grey mix x0.72 of idle frame 0. Tier 2/3 Pitch Spouts and Wall Scorpion shapes come from tools/wall-defense-art/tier-art/build.mjs",
    size: SIZE,
    maxColors: MAX_COLORS,
    maxSilhouette: MAX_SIDE,
    tiers: {},
    broken: {
      source: "idle frame 0",
      formula:
        "lum=(0.299r+0.587g+0.114b); v=max(8,round(lum*0.45)); rgb=(v,v,min(255,v+6))",
    },
    spent: {
      source: "idle frame 0",
      formula:
        "lum=(0.299r+0.587g+0.114b); out=round((0.55*c+0.45*lum)*0.72)",
    },
    strips: {},
  };
  for (const group of Object.keys(TIERED)) {
    manifest.tiers[group] = { ...TIERED[group].tiers };
    manifest.strips[group] = buildTiered(group);
  }
  manifest.strips = { ...manifest.strips, ...buildFlat() };
  fs.writeFileSync(MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`);
  if (process.argv.includes("--preview")) previewSheet();
  console.log("wrote wall-defense follow-up art");
}

main();
