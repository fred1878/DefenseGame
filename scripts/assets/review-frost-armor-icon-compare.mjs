#!/usr/bin/env node
/** Side-by-side frost_armor vs frost_nova for spell-bar review. */
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const icons = join(root, "public/assets/spells/icons");
const outDir = "/opt/cursor/artifacts/review";
const outName = "frost-armor-icon-64x8-2026-12-09-v1.png";
const outPath = join(outDir, outName);

const pad = 8;
const labelH = 14;
const w = 64 * 2 + pad * 3;
const h = 64 + pad * 2 + labelH;
const canvas = createCanvas(w, h);
const ctx = canvas.getContext("2d");
ctx.fillStyle = "#0f0c19";
ctx.fillRect(0, 0, w, h);

const armor = await loadImage(join(icons, "frost_armor.png"));
const nova = await loadImage(join(icons, "frost_nova.png"));
const y = pad + labelH;
ctx.imageSmoothingEnabled = false;
ctx.drawImage(armor, pad, y);
ctx.drawImage(nova, pad * 2 + 64, y);
ctx.fillStyle = "#c8bcaa";
ctx.font = "10px monospace";
ctx.fillText("frost_armor", pad, pad + 10);
ctx.fillText("frost_nova", pad * 2 + 64, pad + 10);

mkdirSync(outDir, { recursive: true });
const buf = canvas.toBuffer("image/png");
writeFileSync(outPath, buf);
const md5 = createHash("md5").update(buf).digest("hex");
console.log(`${outPath}\nmd5=${md5}`);
