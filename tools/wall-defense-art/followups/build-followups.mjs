import fs from "node:fs";
import path from "node:path";
import { decodePng, encodePng } from "../wall-sentry-fix/png-lib.mjs";

// Wall-defense follow-up art:
//   - Pitch Spouts and Wall Scorpion tier sets (tier1 = shipped strips,
//     tier2/tier3 derived by accent recolouring plus a small new detail).
//   - Broken strips (1 static frame, desaturated and darkened idle frame 0)
//     for every defense that can stand on a fallen wall.
//   - Rallying Cry spent strip (1 static frame, muted red banner).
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
    palettes: {
      tier2: {
        name: "Burning Spray",
        accent: "#ff8a3d",
        map: {
          "217,134,46": [255, 138, 61],
          "251,226,147": [255, 208, 138],
          "141,74,31": [168, 62, 32],
          "181,118,56": [203, 96, 48],
        },
      },
      tier3: {
        name: "Boiling Pitch",
        accent: "#b7f2ff",
        map: {
          "217,134,46": [127, 212, 240],
          "251,226,147": [183, 242, 255],
          "141,74,31": [58, 114, 150],
          "181,118,56": [92, 156, 190],
        },
      },
    },
  },
  wall_scorpion: {
    clips: ["idle", "fire"],
    palettes: {
      tier2: {
        name: "Stake Bolt",
        accent: "#8fe36b",
        map: {
          "207,106,63": [128, 186, 102],
          "224,107,61": [143, 227, 107],
          "242,194,122": [216, 255, 196],
          "141,67,38": [78, 112, 66],
        },
      },
      tier3: {
        name: "Shatter Bolt",
        accent: "#ff6b5a",
        map: {
          "207,106,63": [255, 128, 104],
          "224,107,61": [255, 107, 90],
          "242,194,122": [255, 220, 200],
          "141,67,38": [150, 56, 44],
        },
      },
    },
  },
};

/** Extra tier detail pixels. Every coordinate must be transparent in all
 *  frames of that direction and clip, and stay inside the 24x24 silhouette. */
const DETAIL = {
  pitch_spouts: {
    tier2: {
      // Falling embers in the centre gap under the two spout holes.
      south: (f) => [
        { x: 15, y: 23 + (f % 3), color: "accent" },
        { x: 16, y: 25 - (f % 2), color: "pale" },
      ],
      north: (f) => [
        { x: 16, y: 25, color: "accent" },
        { x: 15 + (f % 2), y: 26, color: "pale" },
      ],
    },
    tier3: {
      // Cold steam: a flickering spark above the mount and a falling drop.
      south: (f) => [
        { x: f % 2 === 0 ? 6 : 25, y: 5, color: "accent" },
        { x: 15 + (f % 2), y: 24, color: "pale" },
      ],
      north: (f) => [
        { x: f % 2 === 0 ? 6 : 25, y: 4, color: "accent" },
        { x: 15 + (f % 2), y: 25, color: "pale" },
      ],
    },
  },
};

/** Coordinates for the scorpion muzzle glow, transparent in every frame. */
const SCORPION_GLOW_POS = {
  south: {
    idle: [
      [23, 7],
      [24, 8],
      [24, 9],
    ],
    fire: [
      [24, 4],
      [25, 5],
      [25, 7],
    ],
  },
  north: {
    idle: [
      [21, 4],
      [22, 4],
      [24, 5],
    ],
    fire: [
      [20, 5],
      [21, 5],
      [26, 5],
    ],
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

function rgba(c) {
  return [c[0], c[1], c[2], 255];
}

function mapColors(png, map) {
  const data = new Uint8Array(png.data);
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 0) continue;
    const key = `${data[i]},${data[i + 1]},${data[i + 2]}`;
    const to = map[key];
    if (!to) continue;
    data[i] = to[0];
    data[i + 1] = to[1];
    data[i + 2] = to[2];
  }
  return { w: png.w, h: png.h, data };
}

function hexToRgb(hex) {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
}

function applyDetail(png, pointsForFrame, colors) {
  const data = new Uint8Array(png.data);
  const frames = png.w / SIZE;
  for (let f = 0; f < frames; f++) {
    for (const point of pointsForFrame(f)) {
      const i = pixelOffset(png, f, point.x, point.y);
      if (data[i + 3] !== 0) {
        throw new Error(
          `detail pixel ${point.x},${point.y} is occupied in frame ${f}`,
        );
      }
      const c = rgba(colors[point.color]);
      data[i] = c[0];
      data[i + 1] = c[1];
      data[i + 2] = c[2];
      data[i + 3] = 255;
    }
  }
  return { w: png.w, h: png.h, data };
}

function applyFixedGlow(png, positions, colors) {
  const data = new Uint8Array(png.data);
  const frames = png.w / SIZE;
  for (let f = 0; f < frames; f++) {
    positions.forEach(([x, y], index) => {
      const i = pixelOffset(png, f, x, y);
      if (data[i + 3] !== 0) {
        throw new Error(
          `glow pixel ${x},${y} is occupied in frame ${f}`,
        );
      }
      const c = rgba(colors[index % 2 === 0 ? "accent" : "pale"]);
      data[i] = c[0];
      data[i + 1] = c[1];
      data[i + 2] = c[2];
      data[i + 3] = 255;
    });
  }
  return { w: png.w, h: png.h, data };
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
  const out = (c) => Math.max(0, Math.round((mix * c + (1 - mix) * lum) * dim));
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

/** Resolve a tier's detail colours from its palette map: accent = the mapped
 *  hot pixel, pale = the mapped bright pixel. */
function detailColors(group, tier) {
  const pal = TIERED[group].palettes[tier];
  const accent = hexToRgb(pal.accent);
  const mapped = Object.values(pal.map);
  const pale = mapped.find(
    (c) => c[0] + c[1] + c[2] > accent[0] + accent[1] + accent[2],
  );
  return { accent, pale: pale ?? accent };
}

function buildTiered(group) {
  const spec = TIERED[group];
  const root = path.join(SPRITES, group);
  const strips = {};
  for (const tier of ["tier1", "tier2", "tier3"]) {
    for (const dir of DIRS) {
      for (const clip of spec.clips) {
        const file = path.join(root, tier, `${dir}_${clip}.png`);
        const source = path.join(root, "tier1", `${dir}_${clip}.png`);
        let png = readPng(source);
        if (tier !== "tier1") {
          const pal = spec.palettes[tier];
          png = mapColors(png, pal.map);
          const colors = detailColors(group, tier);
          if (group === "pitch_spouts") {
            png = applyDetail(
              png,
              DETAIL[group][tier][dir],
              colors,
            );
          } else {
            const positions = SCORPION_GLOW_POS[dir][clip];
            png = applyFixedGlow(png, positions, colors);
          }
        }
        writePng(file, png);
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

function hex(c) {
  return `#${c.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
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
      const names = [...clips, "broken", ...(SPENT.includes(group) ? ["spent"] : [])];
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
  const cols = Math.max(...rows.map((r) => r.cells.reduce((n, c) => n + c.png.w / SIZE, 0)));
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
  // Tier1 must hold the shipped base strips.
  for (const group of Object.keys(TIERED)) {
    for (const dir of DIRS) {
      for (const clip of TIERED[group].clips) {
        const tier1 = path.join(SPRITES, group, "tier1", `${dir}_${clip}.png`);
        if (!fs.existsSync(tier1)) {
          throw new Error(
            `missing ${tier1} (move the shipped flat strips into tier1/ first)`,
          );
        }
      }
    }
  }
  const manifest = {
    generatedBy: "tools/wall-defense-art/followups/build-followups.mjs",
    method:
      "derived locally from the shipped tier1 strips: palette-map accent recolouring plus fixed/ animated detail pixels; broken = greyscale x0.45 (+6 blue) of idle frame 0; spent = 55% grey mix x0.72 of idle frame 0",
    size: SIZE,
    maxColors: MAX_COLORS,
    maxSilhouette: MAX_SIDE,
    tiers: {},
    broken: {
      source: "idle frame 0",
      formula: "lum=(0.299r+0.587g+0.114b); v=max(8,round(lum*0.45)); rgb=(v,v,min(255,v+6))",
    },
    spent: {
      source: "idle frame 0",
      formula: "lum=(0.299r+0.587g+0.114b); out=round((0.55*c+0.45*lum)*0.72)",
    },
    strips: {},
  };
  for (const group of Object.keys(TIERED)) {
    manifest.tiers[group] = {};
    for (const [tier, pal] of Object.entries(TIERED[group].palettes)) {
      manifest.tiers[group][tier] = {
        name: pal.name,
        accent: pal.accent,
        recolourMap: Object.fromEntries(
          Object.entries(pal.map).map(([from, to]) => [from, hex(to)]),
        ),
        detail:
          group === "pitch_spouts"
            ? "floating ember/steam pixels in the centre gap or above the mount"
            : "three muzzle-glow pixels per clip", 
        detailPositions:
          group === "wall_scorpion" ? SCORPION_GLOW_POS : undefined,
      };
    }
    manifest.strips[group] = buildTiered(group);
  }
  manifest.strips = { ...manifest.strips, ...buildFlat() };
  fs.writeFileSync(MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`);
  if (process.argv.includes("--preview")) previewSheet();
  console.log("wrote wall-defense follow-up art");
}

main();
