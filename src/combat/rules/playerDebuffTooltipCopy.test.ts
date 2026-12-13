import { describe, expect, it } from "vitest";
import { PlayerStatusMap } from "./playerDebuffs";
import {
  PLAYER_DEBUFF_TOOLTIP_VALUE_COLOR,
  debuffTooltipDetailPlain,
  playerDebuffTooltipDetail,
} from "./playerDebuffTooltipCopy";

function statusWith(debuffs: Parameters<PlayerStatusMap["applyDebuffs"]>[0]) {
  const status = new PlayerStatusMap();
  status.applyDebuffs(debuffs);
  return status;
}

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

  it("formats chilled and dazed slow with one decimal when needed", () => {
    const status = statusWith([
      { kind: "chilled", ms: 4000, slowPct: 28.75 },
      { kind: "dazed", ms: 3000, slowPct: 19.25 },
    ]);
    expect(
      playerDebuffTooltipDetail("chilled", status).segments.find((s) => s.value)
        ?.text,
    ).toBe("28.8%");
    expect(
      playerDebuffTooltipDetail("dazed", status).segments.find((s) => s.value)
        ?.text,
    ).toBe("19.3%");
  });

  it("joins segment text for plain detail", () => {
    const line = playerDebuffTooltipDetail(
      "grievous",
      statusWith([{ kind: "grievous", ms: 1000, healReceivedPct: 10 }]),
    );
    expect(debuffTooltipDetailPlain(line)).toBe(
      line.segments.map((s) => s.text).join(""),
    );
  });
});
