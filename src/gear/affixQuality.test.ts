import { describe, expect, it } from "vitest";
import {
  AFFIX_ROLL_COLORS,
  affixRollBand,
  affixRollColor,
  affixRollPercent,
  isPerfectAffixRoll,
  roundAffixRoll,
} from "./affixQuality";

describe("affix roll quality", () => {
  it("splits a tier into the five rarity-coloured bands", () => {
    const band = (value: number) => affixRollBand(value, 0, 100);
    expect(band(0)).toBe("common");
    expect(band(19)).toBe("common");
    expect(band(20)).toBe("magic");
    expect(band(39)).toBe("magic");
    expect(band(40)).toBe("rare");
    expect(band(60)).toBe("epic");
    expect(band(79)).toBe("epic");
    expect(band(80)).toBe("legendary");
    expect(band(100)).toBe("legendary");
  });

  it("clamps values outside the tier range", () => {
    expect(affixRollPercent(-5, 0, 10)).toBe(0);
    expect(affixRollPercent(50, 0, 10)).toBe(100);
    // A tier with one possible value is always its own maximum.
    expect(affixRollPercent(7, 7, 7)).toBe(100);
  });

  it("flags the perfect top 5%", () => {
    expect(isPerfectAffixRoll(94, 0, 100)).toBe(false);
    expect(isPerfectAffixRoll(95, 0, 100)).toBe(true);
    expect(isPerfectAffixRoll(7, 7, 7)).toBe(true);
  });

  it("rounds top-5% rolls up to the tier maximum only", () => {
    expect(roundAffixRoll(94, 0, 100)).toBe(94);
    expect(roundAffixRoll(95, 0, 100)).toBe(100);
    expect(roundAffixRoll(28, 2, 29)).toBe(29);
    expect(roundAffixRoll(2, 1, 3)).toBe(2);
    expect(roundAffixRoll(3, 1, 3)).toBe(3);
  });

  it("colours each band from common grey to legendary orange", () => {
    expect(affixRollColor(0, 0, 100)).toBe(AFFIX_ROLL_COLORS.common);
    expect(affixRollColor(50, 0, 100)).toBe(AFFIX_ROLL_COLORS.rare);
    expect(affixRollColor(100, 0, 100)).toBe(AFFIX_ROLL_COLORS.legendary);
    expect(new Set(Object.values(AFFIX_ROLL_COLORS)).size).toBe(5);
  });
});
