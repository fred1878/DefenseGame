#!/usr/bin/env node
/**
 * Keep the config-derived doc claims in step with `public/data`.
 *
 * `src/core/data/docParity.test.ts` fails a PR when shipped JSON and the docs
 * disagree. This rewrites the mechanical side of that parity so a config edit
 * only needs a human pass over the prose afterwards:
 *
 *   - docs/WAVES.md: one table row per night, with its `rewardGold`
 *   - README.md: the `nights **1–N**` campaign bound
 *   - docs/STRUCTURES.md: the Prices table rows for every structure type
 *   - docs/TALENTS.md: one `### <tree> — …` heading per tree in talents.json
 *   - docs/ITEMS.md: every rarity label from items.json
 *
 * New content gets a placeholder the docs still need a sentence for; a removed
 * night or structure loses its row. A removed talent tree is different: its
 * section is hand-written prose, so the script only prints which section to
 * delete by hand and leaves the file alone. Nothing is written when the docs
 * already match, so running it on a clean tree is a no-op.
 *
 * Run: node scripts/sync-config-docs.mjs   (npm run docs:sync)
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const read = (relPath) => readFileSync(path.join(ROOT, relPath), "utf8");
const readJson = (relPath) => JSON.parse(read(relPath));

const notes = [];
let writes = 0;

/** Save `next` when it differs from `previous`; keeps the file's line endings. */
function save(relPath, previous, next) {
  if (next === previous) return;
  writeFileSync(path.join(ROOT, relPath), next);
  writes += 1;
}

/** Split a file into lines without losing whether it used CRLF. */
function splitLines(text) {
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  return { eol, lines: text.split(/\r?\n/) };
}

/**
 * Replace the body rows of the `| … |` table under `header` with `buildRows`,
 * keeping the header, separator and everything around the table as written.
 */
function rewriteTable(file, header, buildRows) {
  const text = read(file);
  const { eol, lines } = splitLines(text);
  const start = lines.findIndex((line) => line.startsWith(header));
  if (start < 0) throw new Error(`${file}: no "${header}" table`);
  let end = start;
  while (end < lines.length && lines[end].startsWith("|")) end += 1;
  save(
    file,
    text,
    [
      ...lines.slice(0, start),
      ...lines.slice(start, start + 2),
      ...buildRows(lines.slice(start + 2, end)),
      ...lines.slice(end),
    ].join(eol),
  );
}

function syncWaves() {
  const file = "docs/WAVES.md";
  const waves = readJson("public/data/waves.json");
  const nights = Object.keys(waves)
    .map(Number)
    .sort((a, b) => a - b);

  rewriteTable(file, "| Night |", (rows) => {
    const authored = new Map();
    const leftovers = [];
    for (const row of rows) {
      const night = /^\|\s*(\d+)\s*\|/.exec(row)?.[1];
      if (night === undefined) leftovers.push(row);
      else authored.set(Number(night), row);
    }

    const body = nights.map((night) => {
      const gold = waves[String(night)].rewardGold;
      const row = authored.get(night);
      if (!row) {
        notes.push(
          `${file}: added a row for night ${night} (fill in the Summary)`,
        );
        return `| ${night} | ${gold} | |`;
      }
      const fixed = row.replace(
        /^(\|\s*\d+\s*\|\s*)-?\d+(?:\.\d+)?(\s*\|)/,
        `$1${gold}$2`,
      );
      if (fixed !== row)
        notes.push(`${file}: night ${night} rewardGold ${gold}`);
      return fixed;
    });
    for (const night of authored.keys()) {
      if (!nights.includes(night))
        notes.push(`${file}: dropped night ${night}`);
    }
    return [...body, ...leftovers];
  });

  const readme = "README.md";
  const readmeText = read(readme);
  const lastNight = nights[nights.length - 1];
  const readmeNext = readmeText.replace(
    /(nights \*\*1–)\d+(\*\*)/,
    (_whole, before, after) => `${before}${lastNight}${after}`,
  );
  if (readmeNext !== readmeText) {
    notes.push(`${readme}: campaign bound is now 1–${lastNight}`);
  }
  save(readme, readmeText, readmeNext);
}

function syncStructures() {
  const file = "docs/STRUCTURES.md";
  const types = Object.values(readJson("public/data/structures.json").types);
  const byLabel = new Map(
    types.map((type) => [type.label.toLowerCase(), type]),
  );

  rewriteTable(file, "| Structure |", (rows) => {
    const authored = new Map();
    const extra = [];
    for (const row of rows) {
      const name = /^\|\s*([^|]+?)\s*\|/.exec(row)?.[1];
      if (!name) continue;
      if (byLabel.has(name.toLowerCase())) {
        authored.set(name.toLowerCase(), row);
      } else if (name.startsWith("Gravewright")) {
        extra.push(row);
      } else {
        notes.push(
          `${file}: dropped Prices row "${name}" (not in structures.json)`,
        );
      }
    }

    const body = types.map((type) => {
      const costs = type.levels.slice(0, 3).map((level) => level.cost ?? 0);
      while (costs.length < 3) costs.push(0);
      const total = costs.reduce((sum, cost) => sum + cost, 0);
      const row = authored.get(type.label.toLowerCase());
      if (!row) {
        notes.push(`${file}: added a Prices row for ${type.label}`);
        return `| ${type.label} | ${costs.join(" | ")} | ${total} |`;
      }
      const cells = row.split("|");
      const was = /\((\d+)\)\s*$/.exec(cells[5] ?? "")?.[1];
      const next = [...cells];
      next[2] = ` ${costs[0]} `;
      next[3] = ` ${costs[1]} `;
      next[4] = ` ${costs[2]} `;
      next[5] = ` ${total}${was ? ` (${was})` : ""} `;
      const fixed = next.join("|");
      if (fixed !== row) notes.push(`${file}: ${type.label} prices`);
      return fixed;
    });
    return [...body, ...extra];
  });
}

function syncTalents() {
  const file = "docs/TALENTS.md";
  const text = read(file);
  const { eol, lines } = splitLines(text);
  const trees = readJson("public/data/talents.json").trees.map(
    (tree) => tree.name,
  );
  const nameOf = (line) => /^### (.+?) — /.exec(line)?.[1];

  // A tree section is hand-written prose, so a tree that no longer ships is
  // reported, never deleted: only `###` headings with a dash are tree
  // sections, and `### Pacts` and other subsections are left alone.
  for (let i = 0; i < lines.length; i += 1) {
    const name = nameOf(lines[i]);
    if (!name || trees.includes(name)) continue;
    let end = i + 1;
    while (end < lines.length && !/^#{2,3} /.test(lines[end])) end += 1;
    notes.push(
      `${file}: remove the "${name}" section by hand (line ${i + 1}, ${end - i} lines; the tree is no longer in talents.json)`,
    );
  }

  const missing = trees.filter(
    (tree) => !lines.some((line) => nameOf(line) === tree),
  );
  const pacts = lines.findIndex((line) => line.startsWith("### Pacts"));
  const insertAt = pacts < 0 ? lines.length : pacts;
  const stubs = [];
  for (const tree of missing) {
    notes.push(`${file}: added a "${tree}" section (write its kit)`);
    stubs.push(
      `### ${tree} — TODO: one-line summary of the tree`,
      "",
      "The tree is authored in `public/data/talents.json`; describe its nodes",
      "and attunement here.",
      "",
    );
  }
  if (stubs.length > 0) lines.splice(insertAt, 0, ...stubs);

  save(file, text, lines.join(eol));
}

function syncItems() {
  const file = "docs/ITEMS.md";
  const text = read(file);
  const { eol, lines } = splitLines(text);
  const labels = Object.values(readJson("public/data/items.json").rarities).map(
    (rarity) => rarity.label,
  );
  const generated = `Shipped rarities (\`items.json\`): ${labels
    .map((label) => `**${label}**`)
    .join(", ")}.`;
  const line = lines.findIndex((entry) =>
    entry.startsWith("Shipped rarities (`items.json`):"),
  );

  if (line < 0) {
    // Every rarity already appears in the prose: nothing to add.
    if (labels.every((label) => text.includes(label))) return;
    const heading = lines.findIndex((entry) =>
      entry.startsWith("## 2. Rarity"),
    );
    if (heading < 0) throw new Error(`${file}: no "## 2. Rarity" section`);
    lines.splice(heading + 1, 0, "", generated);
    notes.push(`${file}: listed the rarities from \`items.json\``);
  } else {
    if (lines[line] === generated) return;
    lines[line] = generated;
    notes.push(`${file}: refreshed the \`items.json\` rarity list`);
  }

  save(file, text, lines.join(eol));
}

syncWaves();
syncStructures();
syncTalents();
syncItems();

if (notes.length === 0) {
  console.log("docs: config-derived claims already match public/data");
} else {
  console.log(
    writes > 0
      ? "docs: updated config-derived claims"
      : "docs: no automatic changes; some sections need a hand edit",
  );
  for (const note of notes) console.log(`  - ${note}`);
  console.log(
    writes > 0
      ? "Read the diff and fill in any placeholder the config needs."
      : "Apply the hand edits above; they are not written automatically.",
  );
}
