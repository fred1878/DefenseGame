import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * `scripts/check-coverage-baseline.mjs` enforces the new-module floor, and
 * `docs/TESTING.md` explains it in three places. A hand-maintained copy of a
 * number drifts — the coverage floor table did exactly that, which is why
 * `coverageFloorsDoc.test.ts` now checks it — so the floor is checked here the
 * same way: the script holds the number, and every figure the doc gives must
 * equal it. Raise the floor and this test fails until the doc is updated.
 */
const SCRIPT = "scripts/check-coverage-baseline.mjs";
const BASELINE = "scripts/data/coverage-baseline.json";
const DOC = "docs/TESTING.md";

function read(relative: string): string {
  return fs.readFileSync(path.join(process.cwd(), relative), "utf8");
}

/** The floor the check enforces: `100` from `const NEW_FILE_FLOOR = 100;`. */
function scriptFloor(): number | undefined {
  return (
    Number(read(SCRIPT).match(/const NEW_FILE_FLOOR = (\d+);/)?.[1]) ||
    undefined
  );
}

/** Each `<n>% lines` / `<n>% floor` figure the doc states, in order. */
function docFloors(): string[] {
  return [...read(DOC).matchAll(/(\d+)%\s*\*{0,2}\s*(?:lines|floor)/g)].map(
    (match) => match[1]!,
  );
}

describe("new-module floor in docs/TESTING.md", () => {
  it("reads one floor from the check", () => {
    const floor = scriptFloor();
    expect(
      floor,
      `${SCRIPT} has no \`const NEW_FILE_FLOOR = <n>;\``,
    ).toBeDefined();
    expect(floor).toBeGreaterThan(0);
    expect(floor).toBeLessThanOrEqual(100);
  });

  it("states the same figure as the check", () => {
    const floor = scriptFloor();
    const figures = docFloors();
    expect(
      figures.length,
      `${DOC} states no \`<n>% lines\` or \`<n>% floor\` figure for the new-module floor`,
    ).toBeGreaterThan(0);
    for (const figure of figures) {
      expect(
        Number(figure),
        `${DOC} says ${figure}% but ${SCRIPT} enforces ${floor}% — update the doc`,
      ).toBe(floor);
    }
  });

  it("keeps the baseline note on the same figure", () => {
    // `--update-baseline` writes the note from NEW_FILE_FLOOR, so a stale note
    // means the baseline was not refreshed after the floor moved.
    expect(read(BASELINE)).toContain(`must reach ${scriptFloor()}% lines`);
  });
});
