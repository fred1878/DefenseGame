#!/usr/bin/env node
/**
 * Config data gate: `public/data` through the Config Studio validator.
 *
 * tools/config-editor/public/validate.js is what the editor refuses to commit
 * with: boot parity for enemies/structures/buildings, plus the references
 * between files (waves -> enemies, shops -> consumables, town -> shops and
 * buildings, pacts -> talents, the talent chains and station gates) and the
 * shop-level/building-cost drift that
 * only shows up across two documents. A hand-edited PR never goes through the
 * editor, so this runs the same rules over the checked-in JSON and fails with
 * the file, path and message the editor would have shown.
 *
 * Run: node scripts/check-config-data.mjs
 */
import { readFileSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DATA_DIR = path.join(ROOT, "public", "data");
const VALIDATOR = path.join(
  ROOT,
  "tools",
  "config-editor",
  "public",
  "validate.js",
);

/** The validator is a browser script; run it in a `window`-shaped context. */
function loadValidator() {
  const context = vm.createContext({ window: {} });
  vm.runInContext(readFileSync(VALIDATOR, "utf8"), context, {
    filename: VALIDATOR,
  });
  const validator = context.window.CONFIG_VALIDATE;
  if (!validator) {
    throw new Error(`${VALIDATOR} did not define window.CONFIG_VALIDATE`);
  }
  return validator;
}

async function loadDocs() {
  const files = (await readdir(DATA_DIR))
    .filter((name) => name.endsWith(".json"))
    .sort();
  const docs = {};
  const unparseable = [];
  for (const file of files) {
    const text = await readFile(path.join(DATA_DIR, file), "utf8");
    try {
      docs[file] = JSON.parse(text);
    } catch (err) {
      unparseable.push(`${file}: ${err.message}`);
    }
  }
  return { files, docs, unparseable };
}

/** Same vocabulary the editor builds from the loaded enemies (its enums). */
function vocab(docs) {
  const enemies = Object.values(docs["enemies.json"] ?? {});
  const unique = (key) => [
    ...new Set(enemies.map((enemy) => enemy?.[key]).filter(Boolean)),
  ];
  return { behaviors: unique("behavior"), damageTypes: unique("damageType") };
}

const { files, docs, unparseable } = await loadDocs();

// A file that will not parse cannot be validated, and skipping it would turn
// every reference into it into a false "unknown id".
if (unparseable.length > 0) {
  console.error(`config data: ${unparseable.length} file(s) are not JSON`);
  for (const problem of unparseable) console.error(`  - ${problem}`);
  process.exit(1);
}

const issues = loadValidator().validateAll(docs, vocab(docs));

if (issues.length > 0) {
  console.error(`config data: ${issues.length} issue(s)`);
  console.error("the editor would refuse to commit these:");
  let lastFile = "";
  for (const issue of issues) {
    if (issue.file !== lastFile) {
      console.error(`  ${issue.file}`);
      lastFile = issue.file;
    }
    console.error(`    ${issue.path || "(root)"} ${issue.message}`);
  }
  process.exit(1);
}

console.log(`config data: ${files.length} files, no issues`);
