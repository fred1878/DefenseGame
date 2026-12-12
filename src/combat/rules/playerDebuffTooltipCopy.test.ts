import { describe, expect, it } from "vitest";
import { PlayerStatusMap } from "./playerDebuffs";
import {
  PLAYER_DEBUFF_TOOLTIP_VALUE_COLOR,
  debuffTooltipDetailPlain,
  playerDebuffTooltipDetail,
} from "./playerDebuffTooltipCopy";

describe("playerDebuffTooltipDetail", () => {
  it("marks live potency segments for highlight ink", () => {
    const status = new PlayerStatusMap();
    status.applyDebuffs([
      { kind: "grievous", ms: 5000, healReceivedPct: 50 },
      { kind: "weakened", ms: 4000, damageDealtPct: 25 },
    ]);
    const grievous = playerDebuffTooltipDetail("grievous", status);
    expect(debuffTooltipDetailPlain(grievous)).toContain("50%");
    expect(grievous.valueColor).toBe(PLAYER_DEBUFF_TOOLTIP_VALUE_COLOR);
    expect(grievous.segments.some((s) => s.value && s.text === "50%")).toBe(
      true,
    );

    const weakened = playerDebuffTooltipDetail("weakened", status);
    expect(weakened.segments.find((s) => s.value)?.text).toBe("25%");
  });

  it("keeps silence as prose only", () => {
    const status = new PlayerStatusMap();
    status.applyDebuffs([{ kind: "silence", ms: 2000 }]);
    const line = playerDebuffTooltipDetail("silence", status);
    expect(line.segments.some((s) => s.value)).toBe(false);
    expect(debuffTooltipDetailPlain(line)).toMatch(/Cannot start/);
  });
});
