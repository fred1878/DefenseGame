import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Figures that a script holds and a doc copies by hand. The coverage floor
 * table and the new-module floor both drifted this way, so the numbers that
 * already have a single source of truth are checked here instead of in prose:
 *
 * - the mutation floors in `scripts/mutation-test.mjs`,
 * - the E2E adapter coverage floors in `scripts/data/e2e-adapter-coverage.json`,
 * - the cognitive-complexity caps in `biome.json` and
 *   `scripts/check-complexity.mjs`.
 *
 * Each is a ratchet: a floor goes up when the tests get stronger, and the
 * script is updated in the same pull request. Without this test the doc keeps
 * the old figure and nobody notices.
 */
const TESTING = "docs/TESTING.md";
const AGENTS = "docs/AGENTS.md";
const MUTATION = "scripts/mutation-test.mjs";
const ADAPTER_FLOORS = "scripts/data/e2e-adapter-coverage.json";
const COMPLEXITY = "scripts/check-complexity.mjs";
const BIOME = "biome.json";

function read(relative: string): string {
  return fs.readFileSync(path.join(process.cwd(), relative), "utf8");
}

/** The body of one doc section: from its heading to the next `##` or `###`. */
function section(doc: string, heading: string): string {
  const start = doc.indexOf(heading);
  if (start < 0) return "";
  const body = doc.slice(start + heading.length);
  const end = body.search(/\n#{2,3} /);
  return end < 0 ? body : body.slice(0, end);
}

/** One mutation target: the module it mutates and the floor it must reach. */
type Target = { source: string; floor: number };

/** `source: "…",` then `floor: <n>,` in the same `TARGETS` entry. */
function scriptTargets(): Target[] {
  return [
    ...read(MUTATION).matchAll(/\bsource: "([^"]+)",[\s\S]*?\bfloor: (\d+),/g),
  ].map((match) => ({ source: match[1]!, floor: Number(match[2]) }));
}

/** `| \`src/path.ts\` | why | 85% |` rows in the mutation table. */
function docTargets(): Target[] {
  const body = section(read(TESTING), "### Mutation tests");
  return [...body.matchAll(/^\| `([^`]+)` \| [^|]+ \| (\d+)% \|$/gm)].map(
    (match) => ({ source: match[1]!, floor: Number(match[2]) }),
  );
}

describe("mutation floors in docs/TESTING.md", () => {
  it("reads at least one target from the runner", () => {
    expect(
      scriptTargets().length,
      `${MUTATION} has no \`source\`/\`floor\` pair in \`TARGETS\``,
    ).toBeGreaterThan(0);
  });

  it("states the same modules and floors as the runner", () => {
    const script = scriptTargets();
    const doc = docTargets();
    const problems: string[] = [];
    if (doc.length !== script.length) {
      problems.push(
        `${TESTING} lists ${doc.length} mutation targets, ${MUTATION} has ${script.length}`,
      );
    }
    for (const target of script) {
      const row = doc.find((entry) => entry.source === target.source);
      if (!row) {
        problems.push(`${TESTING} has no mutation row for ${target.source}`);
      } else if (row.floor !== target.floor) {
        problems.push(
          `${TESTING} gives ${target.source} a floor of ${row.floor}%, ${MUTATION} uses ${target.floor}% — update the doc`,
        );
      }
    }
    for (const row of doc) {
      if (!script.some((target) => target.source === row.source)) {
        problems.push(`${TESTING} lists ${row.source}, not a mutation target`);
      }
    }
    expect(problems).toEqual([]);
  });
});

/** The four metrics, in the column order the adapter table uses. */
const METRICS = ["lines", "statements", "functions", "branches"] as const;

type Floors = Record<(typeof METRICS)[number], number>;

function adapterFloors(): Map<string, Floors> {
  const data = JSON.parse(read(ADAPTER_FLOORS)) as {
    files: Record<string, Floors>;
  };
  return new Map(Object.entries(data.files));
}

/** `| \`DefenseSceneE2EHud.ts\` | 96% | 96% | 99% | 56% |` rows. */
function docAdapterRows(): Map<string, Floors> {
  const body = section(read(TESTING), "### E2E adapter coverage");
  const rows = new Map<string, Floors>();
  for (const match of body.matchAll(
    /^\| `([^`]+)` \| (\d+)% \| (\d+)% \| (\d+)% \| (\d+)% \|$/gm,
  )) {
    const [, file, ...cells] = match;
    rows.set(
      file!,
      Object.fromEntries(
        METRICS.map((metric, index) => [metric, Number(cells[index])]),
      ) as Floors,
    );
  }
  return rows;
}

describe("E2E adapter coverage floors in docs/TESTING.md", () => {
  it("reads the recorded floors", () => {
    expect(
      adapterFloors().size,
      `${ADAPTER_FLOORS} records no files`,
    ).toBeGreaterThan(0);
  });

  it("states the same floors as the recorded ones", () => {
    const floors = adapterFloors();
    const doc = docAdapterRows();
    const problems: string[] = [];
    for (const [file, values] of floors) {
      const name = path.basename(file);
      const row = doc.get(name);
      if (!row) {
        problems.push(`${TESTING} has no coverage row for ${name}`);
        continue;
      }
      for (const metric of METRICS) {
        if (row[metric] !== values[metric]) {
          problems.push(
            `${TESTING} says ${name} ${metric} is ${row[metric]}%, ${ADAPTER_FLOORS} records ${values[metric]}% — update the doc`,
          );
        }
      }
    }
    for (const name of doc.keys()) {
      if (![...floors.keys()].some((file) => path.basename(file) === name)) {
        problems.push(`${TESTING} lists ${name}, which has no recorded floor`);
      }
    }
    expect(problems).toEqual([]);
  });
});

/** The hard per-function cap Biome enforces. */
function biomeCap(): number | undefined {
  return Number(read(BIOME).match(/"maxAllowedComplexity":\s*(\d+)/)?.[1]);
}

/** The band the ratchet records: every function at or above this number. */
function ratchetBudget(): number | undefined {
  return Number(read(COMPLEXITY).match(/const BUDGET = (\d+);/)?.[1]);
}

describe("complexity caps in the docs", () => {
  it("reads both limits from the code", () => {
    expect(
      biomeCap(),
      `${BIOME} has no \`maxAllowedComplexity\``,
    ).toBeGreaterThan(0);
    expect(
      ratchetBudget(),
      `${COMPLEXITY} has no \`const BUDGET = <n>;\``,
    ).toBeGreaterThan(0);
  });

  it("states the Biome cap the linter enforces", () => {
    const cap = biomeCap();
    const doc = read(TESTING);
    const figures = [
      ...doc.matchAll(/cap of\s*\*\*(\d+)\*\*/g),
      ...doc.matchAll(/grows past (\d+)/g),
    ].map((match) => Number(match[1]));
    expect(
      figures.length,
      `${TESTING} states no cognitive-complexity cap`,
    ).toBeGreaterThan(0);
    for (const figure of figures) {
      expect(
        figure,
        `${TESTING} says the cap is ${figure}, ${BIOME} sets ${cap} — update the doc`,
      ).toBe(cap);
    }
  });

  it("states the ratchet budget the check records", () => {
    const budget = ratchetBudget();
    const figures = [
      ...[...read(TESTING).matchAll(/at or above \*\*(\d+)\*\*/g)].map(
        (match) => Number(match[1]),
      ),
      ...[...read(AGENTS).matchAll(/at\/above (\d+)/g)].map((match) =>
        Number(match[1]),
      ),
    ];
    expect(figures.length, "no ratchet figure in the docs").toBeGreaterThan(0);
    for (const figure of figures) {
      expect(
        figure,
        `docs say the ratchet records functions at or above ${figure}, ${COMPLEXITY} uses ${budget} — update the docs`,
      ).toBe(budget);
    }
  });
});
