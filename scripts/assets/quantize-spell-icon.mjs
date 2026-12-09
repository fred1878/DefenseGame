/**
 * Quantize a spell hotbar icon to at most N opaque RGB colors (alpha not counted).
 *
 *   node scripts/assets/quantize-spell-icon.mjs <in.png> <out.png> [--max-colors 8]
 *   node scripts/assets/quantize-spell-icon.mjs --verify <icon.png> [--max-colors 8]
 *
 * Optional palette JSON: array of [r,g,b]. Fewer than N entries are grown via
 * median-cut from opaque pixels.
 */
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { medianCutPalette } from "./quantize-median-cut.mjs";

export { medianCutPalette };

const DEFAULT_MAX = 8;

export function rgbKey(r, g, b) {
  return `${r},${g},${b}`;
}

export function countOpaqueColors(imageData) {
  const { data, width, height } = imageData;
  const colors = new Set();
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4;
      if (data[i + 3] < 128) continue;
      colors.add(rgbKey(data[i], data[i + 1], data[i + 2]));
    }
  }
  return colors;
}

function colorDist2(a, b) {
  const dr = a[0] - b[0];
  const dg = a[1] - b[1];
  const db = a[2] - b[2];
  return dr * dr + dg * dg + db * db;
}

export function nearestPaletteColor(r, g, b, palette) {
  let best = palette[0];
  let bestD = colorDist2([r, g, b], best);
  for (let i = 1; i < palette.length; i += 1) {
    const d = colorDist2([r, g, b], palette[i]);
    if (d < bestD) {
      bestD = d;
      best = palette[i];
    }
  }
  return best;
}

export function quantizeImageData(
  imageData,
  palette,
  { opaqueBackground = null } = {},
) {
  const { data, width, height } = imageData;
  const out = new Uint8ClampedArray(data);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4;
      const a = data[i + 3];
      if (a < 128) {
        if (opaqueBackground) {
          out[i] = opaqueBackground[0];
          out[i + 1] = opaqueBackground[1];
          out[i + 2] = opaqueBackground[2];
          out[i + 3] = 255;
        } else {
          out[i + 3] = 0;
        }
        continue;
      }
      const [r, g, b] = nearestPaletteColor(
        data[i],
        data[i + 1],
        data[i + 2],
        palette,
      );
      out[i] = r;
      out[i + 1] = g;
      out[i + 2] = b;
      out[i + 3] = 255;
    }
  }
  return out;
}

export async function loadImageData(path) {
  const im = await loadImage(path);
  const canvas = createCanvas(im.width, im.height);
  const ctx = canvas.getContext("2d");
  ctx.drawImage(im, 0, 0);
  return ctx.getImageData(0, 0, im.width, im.height);
}

export function applyQuantizedToCanvas(canvas, imageData, quantized) {
  const ctx = canvas.getContext("2d");
  const out = ctx.createImageData(imageData.width, imageData.height);
  out.data.set(quantized);
  ctx.putImageData(out, 0, 0);
}

export async function quantizePngFile(
  inPath,
  outPath,
  {
    maxColors = DEFAULT_MAX,
    palette = null,
    opaqueBackground = [15, 12, 25],
  } = {},
) {
  const imageData = await loadImageData(inPath);
  let pal = palette;
  if (!pal) {
    pal = medianCutPalette(imageData, maxColors);
  } else if (pal.length > maxColors) {
    throw new Error(`palette has ${pal.length} colors (max ${maxColors})`);
  } else if (pal.length < maxColors) {
    pal = medianCutPalette(imageData, maxColors, pal);
  }
  const outData = quantizeImageData(imageData, pal, { opaqueBackground });
  const canvas = createCanvas(imageData.width, imageData.height);
  applyQuantizedToCanvas(canvas, imageData, outData);
  writeFileSync(outPath, canvas.toBuffer("image/png"));
  const id = canvas
    .getContext("2d")
    .getImageData(0, 0, imageData.width, imageData.height);
  return { palette: pal, colors: countOpaqueColors(id).size };
}

function parseArgs(argv) {
  const args = { verify: false, maxColors: DEFAULT_MAX, palettePath: null };
  const paths = [];
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--verify") args.verify = true;
    else if (a === "--max-colors") {
      args.maxColors = Number(argv[++i]);
    } else if (a === "--palette") {
      args.palettePath = argv[++i];
    } else if (!a.startsWith("--")) paths.push(a);
  }
  args.paths = paths;
  return args;
}

const __dirname = dirname(fileURLToPath(import.meta.url));
const isMain =
  process.argv[1] &&
  resolve(process.argv[1]) === resolve(__dirname, "quantize-spell-icon.mjs");

if (isMain) {
  const args = parseArgs(process.argv.slice(2));
  if (args.verify) {
    const iconPath = args.paths[0];
    if (!iconPath) {
      console.error("Usage: quantize-spell-icon.mjs --verify <icon.png>");
      process.exit(1);
    }
    const im = await loadImageData(iconPath);
    const n = countOpaqueColors(im).size;
    if (im.width !== 64 || im.height !== 64) {
      console.error(`size ${im.width}×${im.height} (expected 64×64)`);
      process.exit(1);
    }
    if (n > args.maxColors) {
      console.error(
        `${iconPath}: ${n} opaque RGB colors (max ${args.maxColors})`,
      );
      process.exit(1);
    }
    console.log(`${iconPath}: OK — 64×64, ${n} opaque RGB colors`);
  } else {
    const [inPath, outPath] = args.paths;
    if (!inPath || !outPath) {
      console.error(
        "Usage: quantize-spell-icon.mjs <in.png> <out.png> [--max-colors 8] [--palette pal.json]",
      );
      process.exit(1);
    }
    let palette = null;
    if (args.palettePath) {
      palette = JSON.parse(readFileSync(args.palettePath, "utf8"));
    }
    const result = await quantizePngFile(inPath, outPath, {
      maxColors: args.maxColors,
      palette,
    });
    console.log(`wrote ${outPath} (${result.colors} opaque RGB colors)`);
  }
}
