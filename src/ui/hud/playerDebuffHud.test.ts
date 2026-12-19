import { describe, expect, it } from "vitest";
import { PlayerStatusMap } from "../../combat/rules/playerDebuffs";
import { buffDurationText } from "./talentBuffBar";
import { PLAYER_DEBUFF_TOOLTIP_VALUE_COLOR } from "../../combat/rules/playerDebuffTooltipCopy";
import {
  playerDebuffBuffEntries,
  playerDebuffDetailText,
} from "./playerDebuffHud";

describe("playerDebuffBuffEntries", () => {
  it("returns one entry per active debuff", () => {
    const status = new PlayerStatusMap();
    status.applyDebuffs([
      { kind: "grievous", ms: 5000, healReceivedPct: 50 },
      { kind: "chilled", ms: 4000, slowPct: 30 },
      { kind: "dazed", ms: 3000, slowPct: 20 },
      { kind: "weakened", ms: 2000, damageDealtPct: 25 },
      { kind: "silence", ms: 1500 },
    ]);
    const entries = playerDebuffBuffEntries(status);
    const ids = entries.map((e) => e.id);
    expect(ids).toEqual([
      "debuff_grievous",
      "debuff_chilled",
      "debuff_dazed",
      "debuff_weakened",
      "debuff_silence",
    ]);
    for (const entry of entries) {
      expect(entry.icon?.sheet).toBe("talent");
      expect(entry.category).toBe("debuff");
      expect(entry.priority).toBe(30);
    }
    expect(entries[4]?.label).toBe("Silenced");
  });

  it("returns nothing when clean", () => {
    expect(playerDebuffBuffEntries(new PlayerStatusMap())).toEqual([]);
  });

  it("writes tooltip detail with live potencies like talent buffs", () => {
    const status = new PlayerStatusMap();
    status.applyDebuffs([
      { kind: "grievous", ms: 5000, healReceivedPct: 50 },
      { kind: "weakened", ms: 4000, damageDealtPct: 25 },
    ]);
    expect(playerDebuffDetailText("grievous", status)).toContain("50%");
    expect(playerDebuffDetailText("weakened", status)).toContain("25%");
    expect(playerDebuffDetailText("silence", status)).toMatch(/Cannot start/);
    const grievous = playerDebuffBuffEntries(status).find(
      (e) => e.id === "debuff_grievous",
    );
    expect(grievous?.detail).toContain("50%");
    expect(
      grievous?.detailSegments?.some((s) => s.value && s.text === "50%"),
    ).toBe(true);
    expect(grievous?.detailValueColor).toBe(PLAYER_DEBUFF_TOOLTIP_VALUE_COLOR);
  });

  it("buckets remaining time to whole seconds for the buff strip", () => {
    const status = new PlayerStatusMap();
    status.applyDebuffs([{ kind: "silence", ms: 2500 }]);
    const entry = playerDebuffBuffEntries(status)[0]!;
    expect(entry.remainingMs).toBe(3000);
    expect(buffDurationText(entry)).toBe("3");
  });
});
