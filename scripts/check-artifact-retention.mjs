#!/usr/bin/env node
/**
 * Fail when an Actions upload breaks the artifact storage policy:
 *  - every upload step declares `retention-days` as a literal number;
 *  - the artifact name is in ARTIFACT_POLICY and stays within that type's
 *    retention ceiling;
 *  - one workflow file does not use the same artifact name or `${{ ... }}`
 *    template twice, because a name is unique in a run and
 *    `upload-artifact@v4` and later refuse the second upload with 409 Conflict
 *    (the `perf-boot-ab` parity images were never stored that way);
 *  - every name kept 3 days is on `cleanup-artifacts.yml`'s PRUNE list, and
 *    every PRUNE entry matches an upload that keeps 3 days (no stale entry).
 *
 * A `${{ ... }}` name needs an explicit allowlist row with the run-time
 * `pattern`; PRUNE must use that pattern body as an entry. Run in `verify`:
 * `npm run check:artifacts`.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const WORKFLOW_DIR = path.join(ROOT, ".github/workflows");
const CLEANUP_FILE = ".github/workflows/cleanup-artifacts.yml";
// The PRUNE line only: a name mentioned in the header comment does not count.
const PRUNE_SOURCE =
  /^\s*PRUNE='([^']+)'/m.exec(
    readFileSync(path.join(WORKFLOW_DIR, "cleanup-artifacts.yml"), "utf8"),
  )?.[1] ?? null;
const UPLOAD_ACTION = /uses:\s*actions\/upload-(?:artifact|pages-artifact)@/;
const PRUNED_DAYS = 3;

const FIGHT_TASKS = "sweep|refit|regimes|report|perturb|arms|enemy-power";

// Explicit allowlist of artifact types: name (literal or the exact `${{ ... }}`
// template), retention ceiling in days, and for a dynamic template the pattern
// of names it can produce. Add a row here before a new artifact is uploaded.
const ARTIFACT_POLICY = [
  { name: "github-pages", ceiling: 1 },
  {
    name: `scene-snapshots-shard-\${{ matrix.shard_index }}`,
    pattern: /^scene-snapshots-shard-[0-9]+$/,
    ceiling: 3,
  },
  { name: "vitest-coverage", ceiling: 3 },
  {
    name: `vitest-blob-\${{ matrix.shard_index }}`,
    pattern: /^vitest-blob-[0-9]+$/,
    ceiling: 1,
  },
  {
    name: `\${{ steps.report.outputs.name }}`,
    pattern: /^playwright-report-shard-[0-9]+$/,
    ceiling: 3,
  },
  {
    name: `playwright-timing-shard-\${{ strategy.job-index }}`,
    pattern: /^playwright-timing-shard-[0-9]+$/,
    ceiling: 7,
  },
  { name: "economy-sim", ceiling: 7 },
  { name: "economy-sim-report", ceiling: 7 },
  { name: "e2e-adapter-coverage", ceiling: 7 },
  { name: "mutation-report", ceiling: 7 },
  { name: "menu-performance", ceiling: 7 },
  { name: "menu-performance-trend", ceiling: 7 },
  { name: "perf-boot-ab", ceiling: 7 },
  { name: "perf-boot-ab-parity", ceiling: 7 },
  { name: "perf-ui-parts-ab", ceiling: 7 },
  { name: "perf-live-origin", ceiling: 7 },
  { name: "mobilerpg-spell-pngs", ceiling: 7 },
  { name: "artifact-storage-trend", ceiling: 7 },
  {
    name: `fight-model-\${{ inputs.task }}\${{ inputs.task == 'enemy-power' && format('-part-{0}', matrix.part) || '' }}`,
    pattern: new RegExp(`^fight-model-(${FIGHT_TASKS})(-part-[1-5])?$`),
    ceiling: 90,
  },
  {
    name: `fight-model-\${{ inputs.task }}\${{ inputs.task == 'enemy-power' && format('-part-{0}', matrix.part) || '' }}-results`,
    pattern: new RegExp(`^fight-model-(${FIGHT_TASKS})(-part-[1-5])?-results$`),
    ceiling: 7,
  },
];
const POLICY_BY_NAME = new Map(
  ARTIFACT_POLICY.map((entry) => [entry.name, entry]),
);

/** Split the top-level `|` branches of a PRUNE group body. */
function splitAlternatives(body) {
  const parts = [];
  let depth = 0;
  let inClass = false;
  let escaped = false;
  let start = 0;
  for (let i = 0; i < body.length; i++) {
    const char = body[i];
    if (escaped) {
      escaped = false;
    } else if (char === "\\") {
      escaped = true;
    } else if (inClass) {
      if (char === "]") inClass = false;
    } else if (char === "[") {
      inClass = true;
    } else if (char === "(") {
      depth += 1;
    } else if (char === ")") {
      depth -= 1;
    } else if (char === "|" && depth === 0) {
      parts.push(body.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(body.slice(start));
  return parts;
}

const errors = [];

// PRUNE must be a simple `^(alt|alt)$` so each entry can be checked.
let pruneAlts = null;
if (!PRUNE_SOURCE) {
  errors.push(`${CLEANUP_FILE}: no PRUNE='...' line`);
} else {
  const group = /^\^\((.*)\)\$$/.exec(PRUNE_SOURCE);
  if (!group) {
    errors.push(
      `${CLEANUP_FILE}: PRUNE must look like \`^(name|name)$\` so its entries can be checked; got \`${PRUNE_SOURCE}\``,
    );
  } else {
    try {
      new RegExp(PRUNE_SOURCE);
      pruneAlts = splitAlternatives(group[1]);
    } catch (error) {
      errors.push(
        `${CLEANUP_FILE}: PRUNE is not a valid regular expression: ${error.message}`,
      );
    }
  }
}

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
let uploads = 0;
// Every PRUNE alternative an upload kept 3 days needs.
const requiredPruned = new Set();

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

    let days = null;
    if (!retention) {
      errors.push(`${at}: no \`retention-days\` (the repo default is 90 days)`);
    } else if (!/^\d+$/.test(retention)) {
      errors.push(
        `${at}: \`retention-days: ${retention}\` must be a literal number to check its ceiling`,
      );
    } else {
      days = Number(retention);
      if (days < 1) {
        errors.push(`${at}: \`retention-days: ${days}\` must be at least 1`);
      }
    }
    if (!name) {
      errors.push(`${at}: no \`name\` (the default name collides)`);
      continue;
    }

    const isDynamic = name.includes("${");
    if (seen.has(name)) {
      errors.push(
        `${at}: name \`${name}\` is already used at line ${seen.get(name)} here; a second upload fails with 409 Conflict`,
      );
    } else {
      seen.set(name, index + 1);
    }

    const policy = POLICY_BY_NAME.get(name);
    if (!policy) {
      errors.push(
        `${at}: ${isDynamic ? "dynamic name" : "name"} \`${name}\` is not in the allowlist in \`scripts/check-artifact-retention.mjs\` (add its retention ceiling${isDynamic ? " and run-time pattern" : ""})`,
      );
    } else if (isDynamic && !(policy.pattern instanceof RegExp)) {
      errors.push(
        `${at}: allowlist entry for dynamic name \`${name}\` has no run-time \`pattern\``,
      );
    }

    if (days !== null && days >= 1 && policy && days > policy.ceiling) {
      errors.push(
        `${at}: \`${name}\` keeps ${days} days, past the ${policy.ceiling}-day ceiling for this artifact type`,
      );
    }

    if (days === PRUNED_DAYS && policy) {
      let alt = name;
      if (isDynamic) {
        const source = policy.pattern?.source ?? "";
        if (!source.startsWith("^") || !source.endsWith("$")) {
          errors.push(
            `${at}: allowlist pattern for \`${name}\` must be anchored with \`^\` and \`$\` so its PRUNE entry can be derived`,
          );
          alt = null;
        } else {
          alt = source.slice(1, -1);
        }
      }
      if (alt) {
        requiredPruned.add(alt);
        if (pruneAlts && !pruneAlts.includes(alt)) {
          errors.push(
            `${at}: \`${name}\` keeps ${PRUNED_DAYS} days but \`cleanup-artifacts.yml\`'s PRUNE list does not include \`${alt}\``,
          );
        }
      }
    }
  }
}

if (pruneAlts) {
  for (const alt of pruneAlts) {
    if (!requiredPruned.has(alt)) {
      errors.push(
        `${CLEANUP_FILE}: PRUNE entry \`${alt}\` matches no upload step that keeps ${PRUNED_DAYS} days (stale entry)`,
      );
    }
  }
}

if (errors.length > 0) {
  for (const message of errors) console.error(`error: ${message}`);
  process.exit(1);
}

console.log(
  `artifact policy: ${uploads} upload step(s) in ${files.length} workflow(s) use allowlisted names, stay within their retention ceilings, keep names unique per workflow, and match PRUNE.`,
);
