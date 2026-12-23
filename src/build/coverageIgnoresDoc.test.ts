import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { findCoverageIgnores } from "../../scripts/coverage-ignores-lib.mjs";

/**
 * `scripts/check-coverage-ignores.mjs` and `docs/TESTING.md` both describe
 * every inline `v8 ignore` pragma. The allowlist is the source of truth; the
 * doc table is generated from it so review reasons stay next to the CI gate.
 */
const ALLOWLIST = "scripts/data/coverage-ignores.json";
const DOC = "docs/TESTING.md";
const START = "<!-- coverage-ignores:start -->";
const END = "<!-- coverage-ignores:end -->";

type Exemptions = Record<string, string>;

function readJson(): { exemptions: Exemptions } {
  return JSON.parse(
    fs.readFileSync(path.join(process.cwd(), ALLOWLIST), "utf8"),
  ) as { exemptions: Exemptions };
}

function ignoreTable(exemptions: Exemptions): string {
  const keys = Object.keys(exemptions).sort();
  const rows = [
    "| Location | Reason |",
    "|:--|:--|",
    ...keys.map((key) => `| \`${key}\` | ${exemptions[key]} |`),
  ];
  return rows.join("\n");
}

function documentedTable(): string | undefined {
  const doc = fs.readFileSync(path.join(process.cwd(), DOC), "utf8");
  const start = doc.indexOf(START);
  const end = doc.indexOf(END);
  if (start === -1 || end === -1 || end < start) return undefined;
  return doc.slice(start + START.length, end).trim();
}

describe("coverage ignores", () => {
  it("lists the same pragmas as the repo scan", () => {
    const root = process.cwd();
    const scanned = findCoverageIgnores(root).map((hit) => hit.key);
    const listed = Object.keys(readJson().exemptions).sort();
    expect(
      listed,
      "scripts/data/coverage-ignores.json drifted from src; run the scan and refresh exemptions",
    ).toEqual(scanned);
  });

  it("documents every exemption in docs/TESTING.md", () => {
    const exemptions = readJson().exemptions;
    const expected = ignoreTable(exemptions);
    expect(
      documentedTable(),
      `${DOC} coverage-ignore table is out of date; copy the table below the markers`,
    ).toBe(expected);
  });

  it("keeps every exemption reason non-empty", () => {
    for (const [key, reason] of Object.entries(readJson().exemptions)) {
      expect(String(reason).trim(), key).not.toBe("");
    }
  });
});
