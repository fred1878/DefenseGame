#!/usr/bin/env node
/**
 * Fail when an Actions upload breaks the artifact storage policy:
 *  - every upload step declares `retention-days`;
 *  - one workflow file does not use the same artifact name twice, because a
 *    name is unique in a run and `upload-artifact@v4` and later refuse the
 *    second upload with 409 Conflict (the `perf-boot-ab` parity images were
 *    never stored that way);
 *  - every name kept 3 days is on `cleanup-artifacts.yml`'s PRUNE list, so the
 *    daily cleanup knows it.
 *
 * A `${{ ... }}` name is skipped by the last two checks. Run in `verify`:
 * `npm run check:artifacts`.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const WORKFLOW_DIR = path.join(ROOT, ".github/workflows");
// The PRUNE line only: a name mentioned in the header comment does not count.
const PRUNE = /PRUNE='([^']+)'/.exec(
  readFileSync(path.join(WORKFLOW_DIR, "cleanup-artifacts.yml"), "utf8"),
)?.[1];
const UPLOAD_ACTION = /uses:\s*actions\/upload-(?:artifact|pages-artifact)@/;
const PRUNED_DAYS = 3;

const indentOf = (line) => line.length - line.trimStart().length;

/** Line of the step's `with:` block, or -1 when it has none. */
function withStart(lines, usesIndex) {
  const base = indentOf(lines[usesIndex]);
  for (let i = usesIndex + 1; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim() === "") continue;
    if (/^\s*with:\s*$/.test(line)) return i;
    // A sibling key or the next step: this upload has no `with:` block.
    if (indentOf(line) < base) return -1;
  }
  return -1;
}

/** `{ name, retention }` from the `with:` block only, so the step's display
 * name (`- name: Upload ...`) is never mistaken for the artifact. */
function readWith(lines, withIndex) {
  const base = indentOf(lines[withIndex]);
  let name = null;
  let retention = null;
  for (let i = withIndex + 1; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim() === "") continue;
    if (indentOf(line) <= base) break;
    const pair = /^\s*(name|retention-days):\s*(.*)$/.exec(line);
    if (!pair) continue;
    const value = pair[2]
      .replace(/\s+#.*$/, "")
      .trim()
      .replace(/^["']|["']$/g, "");
    if (pair[1] === "name") name ??= value;
    else retention ??= value;
  }
  return { name, retention };
}

const files = readdirSync(WORKFLOW_DIR)
  .filter((file) => file.endsWith(".yml") || file.endsWith(".yaml"))
  .sort();
const errors = [];
let uploads = 0;

for (const file of files) {
  const lines = readFileSync(path.join(WORKFLOW_DIR, file), "utf8").split("\n");
  const seen = new Map();
  for (const [index, line] of lines.entries()) {
    if (!UPLOAD_ACTION.test(line)) continue;
    uploads += 1;
    const at = `.github/workflows/${file}:${index + 1}`;
    const withIndex = withStart(lines, index);
    if (withIndex === -1) {
      errors.push(`${at}: upload step has no \`with:\` block`);
      continue;
    }
    const { name: declared, retention } = readWith(lines, withIndex);
    // `upload-pages-artifact` owns its name: `deploy-pages` looks for it.
    const name =
      declared ?? (/upload-pages-artifact@/.test(line) ? "github-pages" : null);

    if (!retention) {
      errors.push(`${at}: no \`retention-days\` (the repo default is 90 days)`);
    }
    if (!name) {
      errors.push(`${at}: no \`name\` (the default name collides)`);
      continue;
    }
    if (name.includes("${{")) continue;
    if (seen.has(name)) {
      errors.push(
        `${at}: name \`${name}\` is already used at line ${seen.get(name)} here; a second upload fails with 409 Conflict`,
      );
    } else {
      seen.set(name, index + 1);
    }
    if (
      retention &&
      /^\d+$/.test(retention) &&
      Number(retention) === PRUNED_DAYS &&
      !PRUNE?.includes(name)
    ) {
      errors.push(
        `${at}: \`${name}\` keeps ${PRUNED_DAYS} days but is not on \`cleanup-artifacts.yml\`'s PRUNE list`,
      );
    }
  }
}

if (errors.length > 0) {
  for (const message of errors) console.error(`error: ${message}`);
  process.exit(1);
}

console.log(
  `artifact policy: ${uploads} upload step(s) in ${files.length} workflow(s) declare a unique name and a retention.`,
);
