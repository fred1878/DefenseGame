#!/usr/bin/env node
/**
 * Focused mutation test run.
 *
 * Coverage says a line ran. It does not say the test would fail if the line
 * were wrong. This runner changes one operator at a time in a small set of
 * high-value modules, runs that module's tests, and checks that they fail.
 *
 *   node scripts/mutation-test.mjs                       # all targets
 *   node scripts/mutation-test.mjs --target economy-policy --max-mutants 10
 *   node scripts/mutation-test.mjs --list
 *   node scripts/mutation-test.mjs --plan                # sampled keys, no run
 *
 * It is deliberately not part of `npm test` or `verify`: a mutant run is slow
 * (one Vitest start per mutant), so `.github/workflows/quality.yml` runs it on
 * a schedule and by hand. No new dependency: the TypeScript compiler that the
 * repo already ships finds the mutation points.
 */
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const VITEST = path.join(ROOT, "node_modules", ".bin", "vitest");

/**
 * One entry per module. `tests` is the smallest set that should notice a
 * behaviour change; a mutant that survives them is a real gap in that set.
 *
 * `equivalent` pins mutants that cannot change behaviour for every value the
 * types allow, so no test can kill them. Each key is the exact `mutationPoints`
 * key with a reason; stale keys fail the run instead of silently excluding a
 * moved line. Equivalent points are removed after sampling, so the sample stays
 * the same set of hash slots as before.
 */
const TARGETS = [
  {
    id: "save-migrations",
    source: "src/core/save/migrations.ts",
    tests: ["src/core/save/migrations.test.ts"],
    floor: 100,
  },
  {
    id: "save-autosave",
    source: "src/core/save/autoSave.ts",
    tests: ["src/core/save/autoSave.test.ts"],
    // 4 points: the sample covers the whole file, so it can hold 100%.
    floor: 100,
  },
  {
    id: "save-slots",
    source: "src/core/save/saveSlots.ts",
    tests: ["src/core/save/saveSlots.test.ts"],
    equivalent: [
      {
        key: 'operator|return "newerVersion" in slot && slot.newerVersion === true;#0',
        why: "Only NewerVersionSaveSlotView carries newerVersion, and it is always true there, so && and || agree.",
      },
    ],
    floor: 100,
  },
  {
    id: "economy-policy",
    source: "src/core/economyPolicy.ts",
    tests: ["src/core/economyPolicy.test.ts"],
    // 6 points: the sample covers the whole file. Two survivors are equivalent
    // (a zero cost falls through to a check that is still true / balance - 0).
    equivalent: [
      {
        key: "operator|if (cost <= 0) return true;#0",
        why: "A zero cost falls through to save.gold >= 0, which is true for every normalized save.",
      },
      {
        key: "operator|if (cost <= 0 || policy?.infiniteGold) return balance;#1",
        why: "A zero cost falls through to balance - 0, the same balance.",
      },
    ],
    floor: 100,
  },
  {
    id: "night-end-rules",
    source: "src/systems/nightEndRules.ts",
    tests: ["src/systems/nightEndRules.test.ts"],
    // All 13 points are killed, so any sample reads 100%.
    floor: 100,
  },
  {
    id: "damage-system",
    source: "src/combat/rules/DamageSystem.ts",
    tests: [
      "src/combat/rules/DamageSystem.test.ts",
      "src/combat/rules/DamageSystem.talentRiders.test.ts",
      "src/combat/rules/DamageSystem.structure.test.ts",
    ],
    // 154 points is the most of any target; 10 of them was too thin a measure.
    maxMutants: 40,
    // Five sampled mutants cannot change the outcome: the enemy-crit roll is
    // only read for player targets, a 0% crit chance always misses, both sides
    // of the scaled < 1 floor return 1 at exactly 1, and a zero rider share or
    // zero-width conversion slice lands a 0-damage hit that applyDamage drops.
    equivalent: [
      {
        key: 'boolean|if (target.team !== "player") return false;#0',
        why: "rollEnemyCrit's result is only read inside the target.team === player branch.",
      },
      {
        key: "operator|if (!attackerCrit || attackerCrit.critChancePct <= 0) return false;#1",
        why: "At 0% the mutated guard falls through to gameplayRandom() * 100 >= 0, which is always true.",
      },
      {
        key: "operator|return dealt > 0 && scaled < 1 ? 1 : scaled;#2",
        why: "At scaled === 1 both sides of the conditional return 1.",
      },
      {
        key: "operator|if (pct <= 0 || dealt <= 0 || !target.alive) return;#0",
        why: "The zero-share guard then lands a 0-damage hit that applyDamage drops.",
      },
      {
        key: "operator|if (slice <= 0) continue;#0",
        why: "A zero-width conversion slice lands a 0-damage hit that applyDamage drops.",
      },
    ],
    floor: 100,
  },
  {
    id: "loot-tables",
    source: "src/gear/loot.ts",
    tests: ["src/gear/loot.test.ts"],
    // 8 points: the sample covers the whole file, so it can hold 100%.
    floor: 100,
  },
  {
    id: "gear-runtime",
    source: "src/gear/gearRuntime.ts",
    tests: [
      "src/gear/gearRuntime.test.ts",
      "src/gear/talentArmourConditions.test.ts",
    ],
    equivalent: [
      {
        key: "operator|if (chancePct <= 0 || rng() * 100 >= chancePct) return null;#1",
        why: "A zero chance falls through to rng() * 100 >= 0, which is always true because rng() is non-negative.",
      },
    ],
    floor: 100,
  },
  {
    id: "gear-mechanics",
    source: "src/gear/gearMechanics.ts",
    tests: [
      "src/gear/gearMechanics.test.ts",
      "src/gear/gearMechanicsCoverage.test.ts",
    ],
    equivalent: [
      {
        key: "boolean|private nearWall = false;#0",
        why: "configure resets nearWall before any mechanic can read it, so the initializer value is never observable.",
      },
    ],
    floor: 100,
  },
];

/** Operator swaps that keep the expression well typed in almost every case. */
const OPERATOR_SWAPS = new Map([
  [ts.SyntaxKind.EqualsEqualsEqualsToken, "!=="],
  [ts.SyntaxKind.ExclamationEqualsEqualsToken, "==="],
  [ts.SyntaxKind.LessThanToken, "<="],
  [ts.SyntaxKind.LessThanEqualsToken, "<"],
  [ts.SyntaxKind.GreaterThanToken, ">="],
  [ts.SyntaxKind.GreaterThanEqualsToken, ">"],
  [ts.SyntaxKind.AmpersandAmpersandToken, "||"],
  [ts.SyntaxKind.BarBarToken, "&&"],
]);

function option(name, fallback) {
  const args = process.argv.slice(2);
  const at = args.indexOf(`--${name}`);
  if (at === -1) return fallback;
  const value = args[at + 1];
  return value === undefined || value.startsWith("--") ? fallback : value;
}

function options(name) {
  const args = process.argv.slice(2);
  const out = [];
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] !== `--${name}`) continue;
    const value = args[i + 1];
    if (value !== undefined && !value.startsWith("--")) out.push(value);
  }
  return out;
}

const DEFAULT_MAX_MUTANTS = 10;
const maxMutantsArg = option("max-mutants", null);
const maxMutants = maxMutantsArg === null ? null : Number(maxMutantsArg);
/** A target may ask for a bigger sample than the default; the flag still wins. */
function sampleSize(target) {
  return maxMutants ?? target.maxMutants ?? DEFAULT_MAX_MUTANTS;
}
const thresholdArg = option("threshold", null);
const thresholdOverride = thresholdArg === null ? null : Number(thresholdArg);
const outPath = path.resolve(ROOT, option("out", "mutation-report.json"));
const only = new Set(options("target"));
/** Hash slots are fixed fractions of this space; see `pickPoints`. */
const HASH_SPACE = 2 ** 32;

if (process.argv.includes("--list")) {
  for (const target of TARGETS) {
    process.stdout.write(
      `${target.id}\t${target.source}\t${target.tests.join(",")}\n`,
    );
  }
  process.exit(0);
}

if (maxMutants !== null && (!Number.isFinite(maxMutants) || maxMutants < 1)) {
  console.error("mutation-test: --max-mutants must be a positive number");
  process.exit(2);
}
if (
  thresholdOverride !== null &&
  (!Number.isFinite(thresholdOverride) ||
    thresholdOverride < 0 ||
    thresholdOverride > 100)
) {
  console.error("mutation-test: --threshold must be between 0 and 100");
  process.exit(2);
}

if (process.argv.includes("--plan")) {
  for (const target of TARGETS) {
    if (only.size > 0 && !only.has(target.id)) continue;
    const planFile = path.join(ROOT, target.source);
    const source = ts.createSourceFile(
      target.source,
      readFileSync(planFile, "utf8"),
      ts.ScriptTarget.ES2022,
      true,
      ts.ScriptKind.TS,
    );
    const points = mutationPoints(source);
    const equivalent = equivalentPoints(target, points);
    const limit = sampleSize(target);
    const sampled = pickPoints(points, limit);
    const runnable = sampled.filter((point) => !equivalent.has(point.key));
    const skipped = sampled.length - runnable.length;
    process.stdout.write(
      `\n${target.id}: ${points.length} points, ${sampled.length} sampled` +
        `${skipped > 0 ? ` (${runnable.length} runnable, ${skipped} equivalent skipped)` : ""}\n`,
    );
    for (const point of runnable) {
      process.stdout.write(`  L${point.line}\t${point.key}\n`);
    }
  }
  process.exit(0);
}

const selected = TARGETS.filter(
  (target) => only.size === 0 || only.has(target.id),
);
if (selected.length === 0) {
  console.error(
    `mutation-test: no target named ${[...only].join(", ")} (use --list)`,
  );
  process.exit(2);
}

/**
 * One place in the source that can be replaced, with its line for the log.
 * Operators and booleans only; a boolean inside a type is skipped because it
 * cannot change behaviour.
 *
 * Each point also gets a `key` built from the line of code that holds it, so
 * the same mutant keeps the same name after lines move above it. Identical
 * lines are told apart by their count in source order.
 */
function mutationPoints(sourceFile) {
  const points = new Map();
  const full = sourceFile.getFullText();
  const lineStarts = sourceFile.getLineStarts();
  const add = (start, end, text, kind) => {
    const key = `${start}:${end}`;
    if (points.has(key)) return;
    const line = sourceFile.getLineAndCharacterOfPosition(start).line;
    const from = lineStarts[line] ?? 0;
    const to = lineStarts[line + 1] ?? full.length;
    points.set(key, {
      start,
      end,
      text,
      kind,
      line: line + 1,
      source: full.slice(from, to).trim(),
    });
  };
  const visit = (node, inType) => {
    if (ts.isBinaryExpression(node)) {
      const swap = OPERATOR_SWAPS.get(node.operatorToken.kind);
      if (swap) {
        add(
          node.operatorToken.getStart(sourceFile),
          node.operatorToken.getEnd(),
          swap,
          "operator",
        );
      }
    }
    // A `true` in a type (`empty: false`) is not code: swapping it changes no
    // behaviour, so no test could ever kill that mutant.
    if (!inType && node.kind === ts.SyntaxKind.TrueKeyword) {
      add(node.getStart(sourceFile), node.getEnd(), "false", "boolean");
    } else if (!inType && node.kind === ts.SyntaxKind.FalseKeyword) {
      add(node.getStart(sourceFile), node.getEnd(), "true", "boolean");
    }
    ts.forEachChild(node, (child) =>
      visit(child, inType || ts.isTypeNode(child)),
    );
  };
  visit(sourceFile, false);
  const seen = new Map();
  for (const point of points.values()) {
    const base = `${point.kind}|${point.source}`;
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    point.key = `${base}#${count}`;
  }
  return [...points.values()].sort((a, b) => a.start - b.start);
}

/** FNV-1a: a stable 32-bit hash, so a key ranks the same in every run. */
function hashKey(key) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < key.length; i += 1) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * Exact keys a target declares equivalent, after checking each still exists
 * in the source and carries a reason. A stale or vague entry fails the run so
 * a renamed line cannot silently leave a real mutant excluded.
 */
function equivalentPoints(target, allPoints) {
  const keys = new Set();
  for (const entry of target.equivalent ?? []) {
    if (!entry.why?.trim()) {
      console.error(
        `mutation-test: ${target.id} equivalent mutant ${entry.key} has no reason`,
      );
      process.exit(2);
    }
    if (!allPoints.some((point) => point.key === entry.key)) {
      console.error(
        `mutation-test: ${target.id} equivalent key not found in ${target.source}: ${entry.key}`,
      );
      process.exit(2);
    }
    keys.add(entry.key);
  }
  return keys;
}

/**
 * Pick `max` mutants, spread over the hash space. Each slot takes the unused
 * point whose key hash sits nearest a fixed fraction of that space. The slots
 * do not depend on how many points there are or where they sit, so a line
 * added anywhere moves line numbers but not this choice: the same code is
 * sampled on every run, which makes a floor a stable ratchet.
 */
function pickPoints(points, max) {
  if (points.length <= max) {
    return [...points].sort((a, b) => a.start - b.start);
  }
  const ranked = points.map((point) => ({ point, rank: hashKey(point.key) }));
  const picked = new Map();
  for (let slot = 0; slot < max; slot += 1) {
    const target = (slot * HASH_SPACE) / max;
    let best = null;
    let bestDistance = Infinity;
    for (const { point, rank } of ranked) {
      if (picked.has(point.key)) continue;
      const distance = Math.abs(rank - target);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = point;
      }
    }
    if (best) picked.set(best.key, best);
  }
  return [...picked.values()].sort((a, b) => a.start - b.start);
}

function isClean(source) {
  const status = spawnSync("git", ["status", "--porcelain", "--", source], {
    cwd: ROOT,
    encoding: "utf8",
  });
  return status.status === 0 && status.stdout.trim() === "";
}

let active = null;
function restoreActive() {
  if (!active) return;
  writeFileSync(active.path, active.original);
  active = null;
}
process.on("exit", restoreActive);
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    restoreActive();
    process.exit(1);
  });
}

function runTests(tests) {
  const result = spawnSync(
    VITEST,
    ["run", ...tests, "--reporter=dot", "--silent=passed-only"],
    {
      cwd: ROOT,
      encoding: "utf8",
      timeout: 120_000,
      env: { ...process.env, CI: "1", NO_COLOR: "1" },
    },
  );
  if (result.error?.code === "ETIMEDOUT" || result.signal) return null;
  return result.status;
}

const report = {
  generatedAt: new Date().toISOString(),
  threshold: thresholdOverride,
  maxMutants: maxMutants ?? "per target",
  targets: [],
};

process.stdout.write(
  `Mutation run: ${selected.length} target(s)` +
    `${thresholdOverride === null ? "" : `, floor ${thresholdOverride}%`}\n\n`,
);

for (const target of selected) {
  const absolute = path.join(ROOT, target.source);
  if (!isClean(target.source)) {
    process.stdout.write(
      `  ${target.id}: skipped (uncommitted changes; restore with git checkout -- ${target.source})\n`,
    );
    report.targets.push({
      id: target.id,
      source: target.source,
      skipped: "uncommitted changes",
    });
    continue;
  }

  const original = readFileSync(absolute, "utf8");
  const sourceFile = ts.createSourceFile(
    target.source,
    original,
    ts.ScriptTarget.ES2022,
    true,
    ts.ScriptKind.TS,
  );
  const allPoints = mutationPoints(sourceFile);
  const equivalent = equivalentPoints(target, allPoints);
  const sampled = pickPoints(allPoints, sampleSize(target));
  const points = sampled.filter((point) => !equivalent.has(point.key));
  const equivalentSkipped = sampled.length - points.length;
  const counts = { killed: 0, survived: 0, errored: 0 };
  const survivors = [];

  for (const [index, point] of points.entries()) {
    const mutated =
      original.slice(0, point.start) + point.text + original.slice(point.end);
    if (mutated === original) continue;
    active = { path: absolute, original };
    writeFileSync(absolute, mutated);
    const status = runTests(target.tests);
    restoreActive();

    if (status === null) {
      counts.errored += 1;
    } else if (status === 0) {
      counts.survived += 1;
      survivors.push({
        key: point.key,
        line: point.line,
        from: original.slice(point.start, point.end),
        to: point.text,
      });
    } else {
      counts.killed += 1;
    }
    process.stdout.write(
      `  ${target.id} ${index + 1}/${points.length}: ${
        status === null ? "error" : status === 0 ? "SURVIVED" : "killed"
      } L${point.line}\n`,
    );
  }

  const scored = counts.killed + counts.survived;
  const score =
    scored === 0 ? 100 : Math.round((counts.killed / scored) * 1000) / 10;
  const floor = thresholdOverride ?? target.floor;
  const passed = score >= floor;
  report.targets.push({
    id: target.id,
    source: target.source,
    tests: target.tests,
    points: allPoints.length,
    mutants: points.length,
    equivalentSkipped,
    ...counts,
    score,
    floor,
    passed,
    survivors,
  });
  process.stdout.write(
    `  ${target.id}: ${score}% (${counts.killed} killed, ${counts.survived} survived, ${counts.errored} errors), floor ${floor}%\n\n`,
  );
}

const failed = report.targets.filter((target) => target.passed === false);
writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`);

const lines = [
  "| Target | Mutants | Killed | Survived | Errors | Score | Floor |",
  "|:--|---:|---:|---:|---:|---:|---:|",
  ...report.targets.map((target) => {
    if (target.skipped) {
      return `| ${target.id} | - | - | - | - | skipped | - |`;
    }
    return `| ${target.id} | ${target.mutants} | ${target.killed} | ${target.survived} | ${target.errored} | ${target.score}% | ${target.floor}% |`;
  }),
];
const table = `${lines.join("\n")}\n`;
process.stdout.write(table);
if (process.env.GITHUB_STEP_SUMMARY) {
  const dest = process.env.GITHUB_STEP_SUMMARY;
  writeFileSync(
    dest,
    `${readFileSync(dest, "utf8")}\n### Mutation tests\n\n${table}`,
  );
}
process.stdout.write(`Report: ${path.relative(ROOT, outPath)}\n`);

if (failed.length > 0) {
  process.stdout.write(
    `\nBelow the floor: ${failed.map((target) => target.id).join(", ")}\n`,
  );
  process.exit(1);
}
