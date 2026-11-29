import { describe, expect, it } from "vitest";
import {
  CONDITION_UPTIME,
  conditionKey,
  conditionUptime,
  matchesCondition,
} from "./affixConditions";
import type { AffixCondition } from "./gearTypes";

describe("matchesCondition", () => {
  it("is inclusive at the boundary of a player-HP condition", () => {
    const below: AffixCondition = { kind: "belowHpPct", pct: 30 };
    expect(matchesCondition(below, { playerHpPct: 30 })).toBe(true);
    expect(matchesCondition(below, { playerHpPct: 29.9 })).toBe(true);
    expect(matchesCondition(below, { playerHpPct: 30.1 })).toBe(false);
    // No resolvable player: the row never pays out.
    expect(matchesCondition(below, {})).toBe(false);
  });

  it("reads the other side for an above-HP condition", () => {
    const above: AffixCondition = { kind: "aboveHpPct", pct: 80 };
    expect(matchesCondition(above, { playerHpPct: 80 })).toBe(true);
    expect(matchesCondition(above, { playerHpPct: 79.9 })).toBe(false);
    expect(matchesCondition(above, { playerHpPct: 100 })).toBe(true);
  });

  it("reads the target's HP, not the player's, for targetBelowHpPct", () => {
    const c: AffixCondition = { kind: "targetBelowHpPct", pct: 40 };
    expect(matchesCondition(c, { targetHpPct: 40, playerHpPct: 100 })).toBe(
      true,
    );
    expect(matchesCondition(c, { targetHpPct: 40.1 })).toBe(false);
    expect(matchesCondition(c, { playerHpPct: 10 })).toBe(false);
  });

  it("needs a known side of the wall for the wall conditions", () => {
    expect(matchesCondition({ kind: "nearWall" }, {})).toBe(false);
    expect(matchesCondition({ kind: "awayFromWall" }, {})).toBe(false);
    expect(matchesCondition({ kind: "nearWall" }, { nearWall: true })).toBe(
      true,
    );
    expect(matchesCondition({ kind: "nearWall" }, { nearWall: false })).toBe(
      false,
    );
    expect(
      matchesCondition({ kind: "awayFromWall" }, { nearWall: false }),
    ).toBe(true);
    expect(matchesCondition({ kind: "awayFromWall" }, { nearWall: true })).toBe(
      false,
    );
  });
});

describe("conditionKey", () => {
  it("folds identical conditions and separates different thresholds", () => {
    expect(conditionKey({ kind: "belowHpPct", pct: 30 })).toBe(
      conditionKey({ kind: "belowHpPct", pct: 30 }),
    );
    expect(conditionKey({ kind: "belowHpPct", pct: 30 })).not.toBe(
      conditionKey({ kind: "belowHpPct", pct: 40 }),
    );
    expect(conditionKey({ kind: "nearWall" })).toBe("nearWall");
    expect(conditionKey({ kind: "nearWall" })).not.toBe(
      conditionKey({ kind: "awayFromWall" }),
    );
  });
});

describe("condition uptime", () => {
  it("gives every condition a discount below 1", () => {
    for (const kind of Object.keys(
      CONDITION_UPTIME,
    ) as (keyof typeof CONDITION_UPTIME)[]) {
      expect(conditionUptime({ kind } as AffixCondition)).toBe(
        CONDITION_UPTIME[kind],
      );
      expect(CONDITION_UPTIME[kind]).toBeGreaterThan(0);
      expect(CONDITION_UPTIME[kind]).toBeLessThanOrEqual(1);
    }
  });

  it("discounts the hard-to-hold conditions hardest", () => {
    expect(CONDITION_UPTIME.belowHpPct).toBeLessThan(
      CONDITION_UPTIME.aboveHpPct,
    );
    expect(CONDITION_UPTIME.targetBelowHpPct).toBeLessThan(
      CONDITION_UPTIME.awayFromWall,
    );
  });
});
