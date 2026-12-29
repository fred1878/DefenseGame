import { describe, expect, it, vi } from "vitest";
import { createNewSave } from "../core/save/GameState";
import { playAdventurerDay } from "./adventurerDay";
import * as dayRules from "./dayRules";

describe("playAdventurerDay", () => {
  it("leaves a save with no calendar day unchanged", () => {
    const save = createNewSave();
    expect(playAdventurerDay(save)).toBe(save);
  });

  it("commits ready town activities and spends the morning", () => {
    const save = {
      ...createNewSave(),
      night: 6,
      day: { segment: "morning" as const, spent: [] },
    };
    const next = playAdventurerDay(save);
    expect(next.day?.spent).toContain("morning");
    expect(next.permanents ?? []).toContain("well_blessing_both");
    expect(next.flags).toContain("scout_intel");
  });

  it("skips activities that are not ready in the evening", () => {
    const save = {
      ...createNewSave(),
      night: 6,
      flags: ["night_lost"],
      day: { segment: "evening" as const, spent: [] },
    };
    const next = playAdventurerDay(save);
    expect(
      next.nightBuffs?.some((buff) => buff.buffId === "morale_break"),
    ).toBe(true);
  });

  it("keeps the save when a ready commit is refused", () => {
    const save = {
      ...createNewSave(),
      night: 6,
      day: { segment: "morning" as const, spent: [] },
    };
    const spy = vi.spyOn(dayRules, "commitActivity").mockReturnValue({
      ok: false,
      reason: "unknown",
      message: "no",
    });
    expect(playAdventurerDay(save).gold).toBe(save.gold);
    spy.mockRestore();
  });
});
