import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import config from "../../vitest.config";

/**
 * `docs/TESTING.md` explains the coverage floors, and `vitest.config.ts`
 * enforces them. Two hand-maintained copies drifted (the doc still listed the
 * pre-December floors), so the table in the doc is now generated from the
 * config and checked here. Change a floor and this test fails until the doc
 * block below the markers is updated in the same pull request.
 */
type Metric = "lines" | "statements" | "functions" | "branches";
type Floors = Partial<Record<Metric, number>>;
type Thresholds = Record<string, Floors>;

const METRICS: Metric[] = ["lines", "statements", "functions", "branches"];
const START = "<!-- coverage-floors:start -->";
const END = "<!-- coverage-floors:end -->";

const thresholds = (
  config.test?.coverage as { thresholds?: Thresholds } | undefined
)?.thresholds;

function cell(floors: Floors, metric: Metric): string {
  const value = floors[metric];
  return value === undefined ? "-" : `${value}%`;
}

function floorTable(all: Thresholds): string {
  const paths = Object.keys(all)
    .filter((key) => key.startsWith("src/"))
    .sort();
  const rows = [
    "| Scope | Lines | Statements | Functions | Branches |",
    "|:--|---:|---:|---:|---:|",
    `| all \`src/**\` | ${METRICS.map((m) => cell(all, m)).join(" | ")} |`,
    ...paths.map(
      (scope) =>
        `| \`${scope}\` | ${METRICS.map((m) => cell(all[scope]!, m)).join(" | ")} |`,
    ),
  ];
  return rows.join("\n");
}

function documentedTable(): string | undefined {
  const file = path.join(process.cwd(), "docs/TESTING.md");
  const doc = fs.readFileSync(file, "utf8");
  const start = doc.indexOf(START);
  const end = doc.indexOf(END);
  if (start === -1 || end === -1 || end < start) return undefined;
  return doc.slice(start + START.length, end).trim();
}

describe("coverage floors in docs/TESTING.md", () => {
  it("has the thresholds object", () => {
    expect(
      thresholds,
      "vitest.config.ts has no coverage thresholds",
    ).toBeDefined();
  });

  it("lists the same floors as vitest.config.ts", () => {
    const expected = floorTable(thresholds!);
    expect(
      documentedTable(),
      "docs/TESTING.md floor table is out of date; copy the table below into the markers",
    ).toBe(expected);
  });

  it("keeps every floor a valid percentage", () => {
    for (const [scope, floors] of Object.entries(thresholds ?? {})) {
      if (!scope.startsWith("src/")) continue;
      for (const metric of METRICS) {
        const value = floors[metric];
        if (value === undefined) continue;
        expect(value, `${scope} ${metric}`).toBeGreaterThanOrEqual(0);
        expect(value, `${scope} ${metric}`).toBeLessThanOrEqual(100);
      }
    }
  });
});
