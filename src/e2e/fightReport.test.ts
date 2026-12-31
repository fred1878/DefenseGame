import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  combatTally,
  recordCombatDamage,
  resetCombatTally,
} from "./combatTally";

/**
 * `npm run sim:fights` reports weapon DPS by reading the fight tally. The tally
 * is keyed by damage **type** (`impact` for weapons), so the report must read
 * `impact`; reading the old `physical` flavour silently produced zero weapon
 * damage. Both halves are pinned here: the producer's key and the report's.
 */
describe("fight report damage tally", () => {
  it("keys the tally by damage type, defaulting to impact", () => {
    resetCombatTally();
    recordCombatDamage(undefined, 10);
    recordCombatDamage("fire", 5);
    const tally = combatTally();
    expect(tally.impact?.damage).toBe(10);
    expect(tally.fire?.damage).toBe(5);
    expect(tally.physical).toBeUndefined();
    resetCombatTally();
  });

  it("reads the tally by damage type, never by a damage flavour", () => {
    const source = readFileSync(
      path.resolve(process.cwd(), "scripts/sim-fights.mjs"),
      "utf8",
    );
    expect(source).toContain("t.impact");
    expect(source).toContain('k !== "impact"');
    expect(source).not.toMatch(/\bphysical\b/);
  });

  it("carries the fight repeat and pairs enemy-grid variants by save and repeat", () => {
    const source = readFileSync(
      path.resolve(process.cwd(), "scripts/sim-fights.mjs"),
      "utf8",
    );
    expect(source).toMatch(/\brep:\s*r\.rep\b/);
    expect(source).toContain("fights.baselineWinsByFight(rows)");
    expect(source).toContain("fights.variantPairs(rows, name, baseline)");
    expect(source).toContain("fights.variantWinsByFight(rows)");
    expect(source).not.toContain("function baselineWins");
    expect(source).not.toContain("function variantPairs");
    expect(source).not.toContain("function winsBySource");
  });
});
