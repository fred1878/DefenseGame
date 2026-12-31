import { describe, expect, it } from "vitest";
import { EnemySpellStatusMap } from "./enemySpellStatus";
import {
  debuffTooltipDetailPlain,
  PLAYER_DEBUFF_TOOLTIP_VALUE_COLOR,
} from "./playerDebuffTooltipCopy";
import { enemyAfflictionTooltipDetail } from "./enemySpellStatusTooltipCopy";

describe("enemyAfflictionTooltipDetail", () => {
  it("highlights live slow and curse potencies", () => {
    const status = new EnemySpellStatusMap();
    status.applySlow("e1", 0.35, 4000);
    status.applyCurse("e1", 25, 3000);
    const slow = enemyAfflictionTooltipDetail("slowed", "e1", status);
    expect(debuffTooltipDetailPlain(slow)).toContain("35%");
    expect(slow.valueColor).toBe(PLAYER_DEBUFF_TOOLTIP_VALUE_COLOR);
    expect(slow.segments.some((s) => s.value && s.text === "35%")).toBe(true);

    const curse = enemyAfflictionTooltipDetail("cursed", "e1", status);
    expect(curse.segments.find((s) => s.value)?.text).toBe("25%");
    status.applyBrittle("e1", 10, 2000);
    const brittle = enemyAfflictionTooltipDetail("brittled", "e1", status);
    expect(brittle.segments.find((s) => s.value)?.text).toBe("10%");
  });

  it("reports burn and bleed dps from the status map", () => {
    const status = new EnemySpellStatusMap();
    status.applyDot("e1", 12.5, 5000, "fire");
    status.applyBleed("e1", 8, 4000);
    const burn = enemyAfflictionTooltipDetail("burning", "e1", status);
    expect(burn.segments.find((s) => s.value)?.text).toBe("12.5");
    const bleed = enemyAfflictionTooltipDetail("bleeding", "e1", status);
    expect(bleed.segments.find((s) => s.value)?.text).toBe("8");
  });
});
