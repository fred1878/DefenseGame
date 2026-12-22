import fs from "node:fs";
import path from "node:path";
import { decodePng, encodePng } from "./png-lib.mjs";

// Wall Sentry tier accents (L4 Hamstring Bolts, L8 Scatter Bolts).
//
// Both upgraded tiers share the horned tier2plus PixelLab strips. This script
// derives two runtime sets from them by recolouring the near-white highlight
// (and the bolt-flash pixels in the fire clip) to a per-tier accent:
//   tier2 (L4-L7, Hamstring Bolts): cold blue glint #9fe0ff
//   tier3 (L8+, Scatter Bolts): amber glint #ffd36b
// The idle and fire strips keep their shapes, alpha and every other colour.
// tier2plus stays in the repo as the shared source set and is not loaded at
// runtime.
//
// Run from the repo root:
//   node tools/wall-defense-art/wall-sentry-fix/derive-sentry-tiers.mjs
// Add --preview to write scaled comparison strips under outputs/.

const ROOT = "public/assets/sprites/wall_sentry";
const SOURCE = "tier2plus";
const ACCENTS = {
  tier2: [0x9f, 0xe0, 0xff],
  tier3: [0xff, 0xd3, 0x6b],
};
const HIGHLIGHT = [0xfc, 0xfd, 0xfc];
const CLIPS = ["idle", "fire"];
const DIRECTIONS = [
  "south",
  "south-east",
  "east",
  "north-east",
  "north",
  "north-west",
  "west",
  "south-west",
];

function isHighlight(r, g, b, a) {
  return a > 0 && r === HIGHLIGHT[0] && g === HIGHLIGHT[1] && b === HIGHLIGHT[2];
}

function recolour(file, accent) {
  const png = decodePng(fs.readFileSync(file));
  const out = new Uint8Array(png.data);
  let recoloured = 0;
  for (let i = 0; i < out.length; i += 4) {
    if (!isHighlight(out[i], out[i + 1], out[i + 2], out[i + 3])) continue;
    out[i] = accent[0];
    out[i + 1] = accent[1];
    out[i + 2] = accent[2];
    recoloured += 1;
  }
  return { w: png.w, h: png.h, data: out, recoloured };
}

function main() {
  const summary = {};
  for (const [tier, accent] of Object.entries(ACCENTS)) {
    const dir = path.join(ROOT, tier);
    fs.mkdirSync(dir, { recursive: true });
    summary[tier] = {};
    for (const direction of DIRECTIONS) {
      for (const clip of CLIPS) {
        const name = `${direction}_${clip}.png`;
        const result = recolour(path.join(ROOT, SOURCE, name), accent);
        fs.writeFileSync(
          path.join(dir, name),
          encodePng(result.w, result.h, result.data),
        );
        summary[tier][`${direction}_${clip}`] = result.recoloured;
      }
    }
  }
  fs.writeFileSync(
    "tools/wall-defense-art/wall-sentry-fix/tier-accents-manifest.json",
    `${JSON.stringify(
      {
        generatedBy:
          "tools/wall-defense-art/wall-sentry-fix/derive-sentry-tiers.mjs",
        source: SOURCE,
        highlight: "#fcfdfc",
        accents: {
          tier2: { level: "L4-L7", name: "Hamstring Bolts", color: "#9fe0ff" },
          tier3: { level: "L8+", name: "Scatter Bolts", color: "#ffd36b" },
        },
        recolouredHighlightsPerStrip: summary,
      },
      null,
      2,
    )}\n`,
  );
  console.log("wrote tier2 and tier3 strips");
  if (process.argv.includes("--preview")) {
    const outDir = "outputs/wall-sentry-tiers-preview";
    fs.mkdirSync(outDir, { recursive: true });
    const scale = 6;
    for (const direction of ["south", "east"]) {
      const clips = ["fire"];
      const rows = ["tier1", "tier2", "tier3"];
      const srcs = rows.map((tier) =>
        decodePng(
          fs.readFileSync(path.join(ROOT, tier, `${direction}_${clips[0]}.png`)),
        ),
      );
      const cellW = Math.max(...srcs.map((s) => s.w));
      const cellH = Math.max(...srcs.map((s) => s.h));
      const w = cellW * scale;
      const h = cellH * rows.length * scale;
      const rgba = new Uint8Array(w * h * 4);
      for (let i = 3; i < rgba.length; i += 4) rgba[i] = 255;
      srcs.forEach((src, row) => {
        for (let y = 0; y < src.h; y++) {
          for (let x = 0; x < src.w; x++) {
            const i = (y * src.w + x) * 4;
            const a = src.data[i + 3];
            if (a === 0) continue;
            for (let dy = 0; dy < scale; dy++) {
              for (let dx = 0; dx < scale; dx++) {
                const dst = ((row * cellH + y) * scale + dy) * w * 4 + (x * scale + dx) * 4;
                rgba[dst] = src.data[i];
                rgba[dst + 1] = src.data[i + 1];
                rgba[dst + 2] = src.data[i + 2];
                rgba[dst + 3] = 255;
              }
            }
          }
        }
      });
      fs.writeFileSync(
        path.join(outDir, `${direction}_fire_tiers.png`),
        encodePng(w, h, rgba),
      );
    }
    console.log(`wrote ${outDir}/*.png`);
  }
}

main();
