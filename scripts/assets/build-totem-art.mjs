#!/usr/bin/env node
/**
 * Element totem sprites from one CC0 source.
 *
 * Source: "Totem" by nicubunu (OpenGameArt, CC0 1.0). The committed source is
 * the 128 px PNG preview of their SVG (`scripts/assets/totem/`). It is cut to
 * its opaque silhouette and mapped onto a five-tone ramp, so every element
 * totem shares the silhouette and differs only in palette — no new art is
 * needed for a future Fire / Frost / Lightning / Shadow / Arcane totem, just a
 * new ramp below.
 *
 * Usage:
 *   node scripts/assets/build-totem-art.mjs                 # water (the shipped one)
 *   node scripts/assets/build-totem-art.mjs --all           # every ramp, for review
 *   node scripts/assets/build-totem-art.mjs --elements fire,water --out tmp/totems
 *
 * Output: `<element>-totem-nicubunu-48.png` (48 px cell, bottom-centred).
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ImageData, createCanvas, loadImage } from "@napi-rs/canvas";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../..");
const SOURCE = join(ROOT, "scripts/assets/totem/totem-source-128.png");
const DEFAULT_OUT = join(ROOT, "public/assets/spells/fx");

/** Output cell size in source pixels (48 px art, drawn 1:1 on the field). */
const SIZE = 48;
/** Source alpha below this is the source's soft drop shadow, not the totem. */
const ALPHA_FLOOR = 0.75;

/** Five-tone ramps, darkest (outline) first. */
const ELEMENT_RAMPS = {
  water: ["#06141b", "#0f4d63", "#2f9cb4", "#8ee9f2", "#dcfcff"],
  fire: ["#1b0a06", "#6d1d0f", "#c7481a", "#f7a02a", "#ffe9a8"],
  frost: ["#08141d", "#255a78", "#63aacb", "#c3ecf8", "#ffffff"],
  lightning: ["#161027", "#3f3480", "#7d6fd0", "#e6dd6b", "#fffbe0"],
  shadow: ["#08080f", "#241a33", "#4f3a6b", "#8f70b6", "#dccbee"],
  arcane: ["#071714", "#1c5a50", "#45b9a2", "#9df0d8", "#e9fffb"],
};

function parseHex(hex) {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rampFor(element) {
  const hexes = ELEMENT_RAMPS[element];
  if (!hexes) {
    throw new Error(
      `unknown element "${element}" (have ${Object.keys(ELEMENT_RAMPS).join(", ")})`,
    );
  }
  const tones = hexes.map(parseHex);
  // Thresholds follow the source's own tone buckets (dark bird body, brown
  // pole, tan wings, bright beak), so the silhouette keeps its detail after
  // it is flattened onto five tones.
  return (lum) => {
    if (lum < 0.08) return tones[0];
    if (lum < 0.22) return tones[1];
    if (lum < 0.45) return tones[2];
    if (lum < 0.62) return tones[3];
    return tones[4];
  };
}

function opaqueBounds(data, w, h) {
  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] / 255 < ALPHA_FLOOR) continue;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }
  if (maxX < 0) throw new Error("totem source: no opaque pixels");
  return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

function lum(r, g, b) {
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

/** Fit the cropped source into a square cell, preserving aspect and centring. */
function scaleToCell(image, box) {
  const cell = createCanvas(SIZE, SIZE);
  const ctx = cell.getContext("2d");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  const scale = Math.min(SIZE / box.w, SIZE / box.h);
  const dw = box.w * scale;
  const dh = box.h * scale;
  ctx.drawImage(
    image,
    box.x,
    box.y,
    box.w,
    box.h,
    (SIZE - dw) / 2,
    SIZE - dh,
    dw,
    dh,
  );
  return cell;
}

async function buildElement(element, outDir) {
  const image = await loadImage(readFileSync(SOURCE));
  const probe = createCanvas(image.width, image.height);
  const probeCtx = probe.getContext("2d");
  probeCtx.drawImage(image, 0, 0);
  const src = probeCtx.getImageData(0, 0, image.width, image.height);
  const box = opaqueBounds(src.data, image.width, image.height);
  const cell = scaleToCell(image, box);
  const ctx = cell.getContext("2d");
  const { data } = ctx.getImageData(0, 0, SIZE, SIZE);
  const tone = rampFor(element);
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] / 255 < ALPHA_FLOOR) {
      data[i + 3] = 0;
      continue;
    }
    const [r, g, b] = tone(lum(data[i], data[i + 1], data[i + 2]));
    data[i] = r;
    data[i + 1] = g;
    data[i + 2] = b;
    data[i + 3] = 255;
  }
  ctx.putImageData(new ImageData(data, SIZE, SIZE), 0, 0);
  mkdirSync(outDir, { recursive: true });
  const file = join(outDir, `${element}-totem-nicubunu-${SIZE}.png`);
  writeFileSync(file, cell.toBuffer("image/png"));
  console.log(`wrote ${file} (cut ${box.w}x${box.h} at ${box.x},${box.y})`);
}

function arg(name, fallback) {
  const at = process.argv.indexOf(`--${name}`);
  return at < 0 ? fallback : process.argv[at + 1];
}

const outDir = resolve(ROOT, arg("out", "") || DEFAULT_OUT);
const elements = process.argv.includes("--all")
  ? Object.keys(ELEMENT_RAMPS)
  : (arg("elements", "water") || "water").split(",");

for (const element of elements) {
  await buildElement(element.trim(), outDir);
}
