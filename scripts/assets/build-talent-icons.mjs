#!/usr/bin/env node
/**
 * Build the talent tree icon strip from game-icons.net art. The source list
 * (`scripts/data/talent-icons.json`, order = frame order) names each icon's
 * slug and author; the white-on-transparent 512 px PNGs are downloaded from
 * game-icons.net, scaled into a 44 px cell centred in 48 px (a little air, so
 * the orbs read like they did with the old line icons) and packed into one
 * horizontal strip. Re-run after editing the list:
 *
 *   node scripts/assets/build-talent-icons.mjs
 *
 * To add a new talent icon, name any slug from
 * `scripts/data/game-icons-catalogue.json` (the site's silhouettes, harvested
 * once so nothing has to be re-scraped) and this appends it as the next frame:
 *
 *   node scripts/assets/build-talent-icons.mjs --add lotus-flower
 *
 * Needs network for art that is not cached yet; downloads are cached in
 * `node_modules/.cache/talent-icons/`. The icons are CC BY 3.0, credited in
 * `public/assets/talent/README.md`.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createCanvas, loadImage } from "@napi-rs/canvas";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");
const listFile = path.join(root, "scripts/data/talent-icons.json");
const icons = JSON.parse(fs.readFileSync(listFile, "utf8"));
const outDir = path.join(root, "public/assets/talent");
const cacheDir = path.join(root, "node_modules/.cache/talent-icons");
fs.mkdirSync(outDir, { recursive: true });
fs.mkdirSync(cacheDir, { recursive: true });

const CELL = 48;
/** Art box inside a cell: 2 px of air on every side. */
const ART = CELL - 4;

/** game-icons.net answers 403 to non-browser agents, so ask like one. */
const UA =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36";

function addSlugsFromArgv(argv) {
  const slugs = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--add") {
      const slug = argv[i + 1];
      if (!slug || slug.startsWith("--")) {
        throw new Error("--add needs an icon slug, e.g. --add lotus-flower");
      }
      slugs.push(slug);
      i++;
    } else {
      throw new Error(`unexpected argument "${arg}"; usage: [--add <slug>]…`);
    }
  }
  return slugs;
}

/** Catalogue slugs sharing a word with `slug`, to fix a typo instead of guess. */
function nearMatches(slug, catalogue) {
  const words = new Set(slug.split("-").filter((w) => w.length > 2));
  return [...catalogue.keys()]
    .map((name) => ({
      name,
      hits: name.split("-").filter((w) => words.has(w)).length,
    }))
    .filter((c) => c.hits > 0)
    .sort((a, b) => b.hits - a.hits || a.name.localeCompare(b.name))
    .slice(0, 8)
    .map((c) => `  ${c.name}`);
}

/** Append each `--add` slug after looking up its author in the catalogue. */
function addRequested(known) {
  const slugs = addSlugsFromArgv(process.argv.slice(2));
  if (slugs.length === 0) return;
  const catalogue = new Map(
    JSON.parse(
      fs.readFileSync(
        path.join(root, "scripts/data/game-icons-catalogue.json"),
        "utf8",
      ),
    ).icons.map((icon) => [icon.slug, icon.author]),
  );
  let added = 0;
  for (const slug of slugs) {
    const at = known.findIndex((icon) => icon.slug === slug);
    if (at >= 0) {
      console.log(`${slug} is already frame ${at}; nothing to add`);
      continue;
    }
    const author = catalogue.get(slug);
    if (!author) {
      const near = nearMatches(slug, catalogue);
      throw new Error(
        `"${slug}" is not in scripts/data/game-icons-catalogue.json` +
          (near.length
            ? `. Did you mean:\n${near.join("\n")}`
            : ` (${catalogue.size} slugs)`),
      );
    }
    known.push({ slug, author });
    added++;
    console.log(
      `added ${slug} (${author}) as frame ${known.length - 1} — ` +
        "point a talent at it in public/data/talents.json",
    );
  }
  if (added > 0) {
    fs.writeFileSync(listFile, `${JSON.stringify(known, null, 2)}\n`);
  }
  console.log("");
}

async function iconPng({ slug, author }) {
  const file = path.join(cacheDir, `${author}__${slug}.png`);
  if (fs.existsSync(file)) return fs.readFileSync(file);
  const url = `https://game-icons.net/icons/ffffff/transparent/1x1/${author}/${slug}.png`;
  const res = await fetch(url, { headers: { "User-Agent": UA } });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(file, buf);
  return buf;
}

addRequested(icons);

const strip = createCanvas(CELL * icons.length, CELL);
const g = strip.getContext("2d");
g.imageSmoothingEnabled = true;
g.imageSmoothingQuality = "high";
for (let i = 0; i < icons.length; i++) {
  const img = await loadImage(await iconPng(icons[i]));
  g.drawImage(img, i * CELL + 2, 2, ART, ART);
}
const file = path.join(outDir, "talent-icons-48.png");
fs.writeFileSync(file, strip.toBuffer("image/png"));
console.log(
  `wrote ${path.relative(root, file)} (${icons.length} icons, ${strip.width}×${strip.height})`,
);
