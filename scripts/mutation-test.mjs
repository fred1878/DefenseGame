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
 *
 * Every survivor must be listed with a reason in
 * `scripts/data/mutation-survivors.json`. A new survivor fails the run, even
 * when the score stays above the floor.
 */
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const VITEST = path.join(ROOT, "node_modules", ".bin", "vitest");
const SURVIVOR_BASELINE = path.join(
  ROOT,
  "scripts/data/mutation-survivors.json",
);

/**
 * One entry per module. `tests` is the smallest set that should notice a
 * behaviour change; a mutant that survives them is re-run against the full
 * suite, so a test outside the list still kills it and a stale list shows up.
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
    // One known equivalent survivor is excluded from the score.
    floor: 95,
  },
  {
    id: "economy-policy",
    source: "src/core/economyPolicy.ts",
    tests: ["src/core/economyPolicy.test.ts"],
    // 9 points: the sample covers the whole file. Two known equivalent operator
    // survivors are excluded from the score.
    floor: 95,
  },
  {
    id: "night-end-rules",
    source: "src/systems/nightEndRules.ts",
    tests: ["src/systems/nightEndRules.test.ts"],
    // Every sampled point is killed, so it reads 100%.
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
    // 224 points is the most of any target; 10 of them was too thin a measure.
    maxMutants: 40,
    floor: 95,
  },
  {
    id: "loot-tables",
    source: "src/gear/loot.ts",
    tests: ["src/gear/loot.test.ts"],
    // 34 points: one known equivalent survivor is excluded from the score.
    floor: 100,
  },
  {
    id: "gear-runtime",
    source: "src/gear/gearRuntime.ts",
    tests: [
      "src/gear/gearRuntime.test.ts",
      "src/gear/talentArmourConditions.test.ts",
    ],
    // Every sampled point is killed, so it reads 100%.
    floor: 95,
  },
  {
    id: "gear-mechanics",
    source: "src/gear/gearMechanics.ts",
    tests: [
      "src/gear/gearMechanics.test.ts",
      "src/gear/gearMechanicsCoverage.test.ts",
    ],
    // One known equivalent survivor is excluded from the score.
    floor: 95,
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
  [ts.SyntaxKind.QuestionQuestionToken, "||"],
  [ts.SyntaxKind.PlusToken, "-"],
  [ts.SyntaxKind.MinusToken, "+"],
  [ts.SyntaxKind.AsteriskToken, "/"],
  [ts.SyntaxKind.SlashToken, "*"],
]);

/** Small step for an integer literal: 0 -> 1, 1 -> 2, 100 -> 101. */
function numberSwap(text) {
  if (!/^\d+$/.test(text)) return null;
  const value = Number(text);
  if (!Number.isSafeInteger(value)) return null;
  return String(value + 1);
}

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
    const limit = sampleSize(target);
    process.stdout.write(
      `\n${target.id}: ${points.length} points, ${Math.min(points.length, limit)} sampled\n`,
    );
    for (const point of pickPoints(points, limit)) {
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
 * Known survivors, per target, keyed by mutant key, each with the reason no
 * test can kill it. A survivor not listed here fails the run, even when the
 * score stays above the floor: one new gap cannot hide behind one new kill.
 */
function loadSurvivorBaseline() {
  const label = path.relative(ROOT, SURVIVOR_BASELINE);
  let data;
  try {
    data = JSON.parse(readFileSync(SURVIVOR_BASELINE, "utf8"));
  } catch (error) {
    console.error(`mutation-test: cannot read ${label}: ${error.message}`);
    process.exit(2);
  }
  const targets = data?.targets;
  if (!targets || typeof targets !== "object" || Array.isArray(targets)) {
    console.error(`mutation-test: ${label} needs a \`targets\` object`);
    process.exit(2);
  }
  const knownIds = new Set(TARGETS.map((target) => target.id));
  for (const [id, entries] of Object.entries(targets)) {
    if (!knownIds.has(id)) {
      console.error(`mutation-test: ${label} names unknown target "${id}"`);
      process.exit(2);
    }
    if (!entries || typeof entries !== "object" || Array.isArray(entries)) {
      console.error(
        `mutation-test: ${label} target "${id}" needs an object of key to reason`,
      );
      process.exit(2);
    }
    for (const [key, reason] of Object.entries(entries)) {
      if (typeof reason !== "string" || reason.trim() === "") {
        console.error(
          `mutation-test: ${label} survivor ${id} "${key}" needs a reason`,
        );
        process.exit(2);
      }
    }
  }
  return targets;
}

const survivorBaseline = loadSurvivorBaseline();

/**
 * One place in the source that can be replaced, with its line for the log.
 * Operators, small number steps and booleans only; a literal inside a type is
 * skipped because it cannot change behaviour.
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
    if (!inType && ts.isNumericLiteral(node)) {
      const swap = numberSwap(node.text);
      if (swap !== null) {
        add(node.getStart(sourceFile), node.getEnd(), swap, "number");
      }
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

const LISTED_TEST_TIMEOUT_MS = 120_000;
const FULL_SUITE_TIMEOUT_MS = 600_000;

const OUTCOME_LABEL = {
  error: "error",
  survived: "SURVIVED",
  "survived-timeout": "SURVIVED (full suite timed out)",
  "survived-baseline": "SURVIVED (full suite baseline is red)",
  killed: "killed",
  "killed-by-full-suite": "killed by full suite (tests list is stale)",
};

/** An empty `tests` list runs the whole suite, as `npm test` does. */
function runTests(tests, timeout = LISTED_TEST_TIMEOUT_MS) {
  const result = spawnSync(
    VITEST,
    ["run", ...tests, "--reporter=dot", "--silent=passed-only"],
    {
      cwd: ROOT,
      encoding: "utf8",
      timeout,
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

let fullSuiteBaseline = "unknown";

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
  const points = pickPoints(allPoints, sampleSize(target));
  const counts = { killed: 0, killedByFullSuite: 0, survived: 0, errored: 0 };
  const survivors = [];
  const fullSuiteKills = [];
  const newSurvivors = [];
  const knownSurvivors = survivorBaseline[target.id] ?? {};

  for (const [index, point] of points.entries()) {
    const mutated =
      original.slice(0, point.start) + point.text + original.slice(point.end);
    if (mutated === original) continue;
    active = { path: absolute, original };
    writeFileSync(absolute, mutated);
    let outcome;
    const status = runTests(target.tests);
    if (status === null) {
      outcome = "error";
    } else if (status !== 0) {
      outcome = "killed";
    } else if (fullSuiteBaseline === "red") {
      outcome = "survived-baseline";
    } else {
      // The listed tests passed. Check the full suite before this counts as a
      // survivor: a test outside the list still kills it, and a kill here
      // means the target's `tests` list needs that file.
      const fullStatus = runTests([], FULL_SUITE_TIMEOUT_MS);
      if (fullStatus === null) {
        outcome = "survived-timeout";
      } else if (fullStatus === 0) {
        outcome = "survived";
      } else {
        // A failure only shows a kill if the clean tree passes the suite.
        // Check that once; if the clean tree already fails, give no credit.
        restoreActive();
        if (fullSuiteBaseline === "unknown") {
          fullSuiteBaseline =
            runTests([], FULL_SUITE_TIMEOUT_MS) === 0 ? "green" : "red";
          if (fullSuiteBaseline === "red") {
            process.stdout.write(
              "  warning: the clean tree fails the full suite, so its failures cannot show a kill; survivors use the target's tests only\n",
            );
          }
        }
        outcome =
          fullSuiteBaseline === "green"
            ? "killed-by-full-suite"
            : "survived-baseline";
      }
    }
    restoreActive();

    const entry = {
      key: point.key,
      line: point.line,
      from: original.slice(point.start, point.end),
      to: point.text,
    };
    const knownReason = outcome.startsWith("survived")
      ? knownSurvivors[point.key]
      : undefined;
    if (outcome === "error") {
      counts.errored += 1;
    } else if (outcome === "killed") {
      counts.killed += 1;
    } else if (outcome === "killed-by-full-suite") {
      counts.killed += 1;
      counts.killedByFullSuite += 1;
      fullSuiteKills.push(entry);
    } else {
      counts.survived += 1;
      const note =
        outcome === "survived-timeout"
          ? "timeout"
          : outcome === "survived-baseline"
            ? "baseline-red"
            : null;
      const survivorEntry = note ? { ...entry, fullSuite: note } : entry;
      if (typeof knownReason === "string") {
        survivors.push({ ...survivorEntry, known: true, reason: knownReason });
      } else {
        survivors.push({ ...survivorEntry, known: false });
        newSurvivors.push(entry);
      }
    }
    const survivorLabel =
      typeof knownReason === "string" ? "known survivor" : "NEW SURVIVOR";
    const label = outcome.startsWith("survived")
      ? `${survivorLabel}${
          outcome === "survived"
            ? ""
            : outcome === "survived-timeout"
              ? " (full suite timed out)"
              : " (full suite baseline is red)"
        }`
      : OUTCOME_LABEL[outcome];
    process.stdout.write(
      `  ${target.id} ${index + 1}/${points.length}: ${label} L${point.line}\n`,
    );
  }

  // A known equivalent survivor cannot change a result, so it does not lower
  // the score. A new survivor does, and it also fails the baseline check.
  const scored = counts.killed + newSurvivors.length;
  const score =
    scored === 0 ? 100 : Math.round((counts.killed / scored) * 1000) / 10;
  const floor = thresholdOverride ?? target.floor;
  const passed = score >= floor && newSurvivors.length === 0;
  report.targets.push({
    id: target.id,
    source: target.source,
    tests: target.tests,
    points: allPoints.length,
    mutants: points.length,
    ...counts,
    score,
    floor,
    passed,
    survivors,
    newSurvivors,
    fullSuiteKills,
  });
  const fullSuiteNote =
    counts.killedByFullSuite > 0
      ? `, ${counts.killedByFullSuite} by the full suite`
      : "";
  const newNote =
    newSurvivors.length > 0
      ? `, ${newSurvivors.length} new survivor(s) not in the baseline`
      : "";
  process.stdout.write(
    `  ${target.id}: ${score}% (${counts.killed} killed${fullSuiteNote}, ${counts.survived} survived, ${counts.errored} errors)${newNote}, floor ${floor}%\n\n`,
  );
}

report.fullSuiteBaseline =
  fullSuiteBaseline === "unknown" ? "not-checked" : fullSuiteBaseline;
const failed = report.targets.filter((target) => target.passed === false);
writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`);

const lines = [
  "| Target | Mutants | Killed | Full-suite kills | Survived | New survivors | Errors | Score | Floor |",
  "|:--|---:|---:|---:|---:|---:|---:|---:|---:|",
  ...report.targets.map((target) => {
    if (target.skipped) {
      return `| ${target.id} | - | - | - | - | - | - | skipped | - |`;
    }
    return `| ${target.id} | ${target.mutants} | ${target.killed} | ${target.killedByFullSuite} | ${target.survived} | ${target.newSurvivors.length} | ${target.errored} | ${target.score}% | ${target.floor}% |`;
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
  const belowFloor = report.targets.filter(
    (target) => target.score < target.floor,
  );
  if (belowFloor.length > 0) {
    process.stdout.write(
      `\nBelow the floor: ${belowFloor.map((target) => target.id).join(", ")}\n`,
    );
  }
  const withNew = report.targets.filter(
    (target) => (target.newSurvivors?.length ?? 0) > 0,
  );
  if (withNew.length > 0) {
    process.stdout.write(
      `\nNew survivors not in ${path.relative(ROOT, SURVIVOR_BASELINE)}:\n`,
    );
    for (const target of withNew) {
      for (const survivor of target.newSurvivors) {
        process.stdout.write(
          `  ${target.id} L${survivor.line}: ${survivor.key}\n`,
        );
      }
    }
    process.stdout.write(
      "Add a test that kills each new survivor, or add it to the baseline with a reason if it cannot change a result.\n",
    );
  }
  process.exit(1);
}
