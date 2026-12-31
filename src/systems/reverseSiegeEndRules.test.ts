import { describe, expect, it } from "vitest";
import { createNewSave } from "../core/save/GameState";
import { resolveReverseSiegeEndSave } from "./reverseSiegeEndRules";

describe("resolveReverseSiegeEndSave", () => {
  it("clears activeRun and pays rewards on a win", () => {
    let save = createNewSave();
    save = {
      ...save,
      night: 6,
      gold: 10,
      day: {
        segment: "evening",
        spent: ["morning", "afternoon"],
        activeRun: { activityId: "reverse_siege" },
      },
    };
    const resolved = resolveReverseSiegeEndSave({
      save,
      activityId: "reverse_siege",
      won: true,
      playerHp: 40,
    });
    expect(resolved.save.day?.activeRun).toBeUndefined();
    expect(resolved.save.gold).toBeGreaterThan(10);
    expect(resolved.headline).toContain("repelled");
  });

  it("carries HP when the save has no calendar day", () => {
    const save = createNewSave();
    const resolved = resolveReverseSiegeEndSave({
      save,
      activityId: "reverse_siege",
      won: false,
      playerHp: 18,
    });
    expect(resolved.save.day).toBeUndefined();
    expect(resolved.save.player.hp).toBe(18);
  });

  it("clears activeRun without gold on a loss", () => {
    const save = createNewSave();
    save.day = {
      segment: "evening",
      spent: ["afternoon"],
      activeRun: { activityId: "reverse_siege" },
    };
    const resolved = resolveReverseSiegeEndSave({
      save,
      activityId: "reverse_siege",
      won: false,
      playerHp: 0,
    });
    expect(resolved.save.day?.activeRun).toBeUndefined();
    expect(resolved.save.gold).toBe(0);
  });

  it("sets the completion flag on a win", () => {
    const save = createNewSave();
    save.day = {
      segment: "evening",
      spent: ["afternoon"],
      activeRun: { activityId: "reverse_siege" },
    };
    const resolved = resolveReverseSiegeEndSave({
      save,
      activityId: "reverse_siege",
      won: true,
      playerHp: 30,
      cfg: {
        activities: [
          {
            id: "reverse_siege",
            kind: "defense",
            label: "Reverse siege (L)",
            segments: ["afternoon"],
            exclusive: true,
            durationSegments: 2,
            nightMin: 5,
            mapSize: "medium",
            defenseMapId: "town-market-street",
            defenseEncounterId: "reverse_siege_raid",
            setsFlagOnComplete: "held_the_street",
            rewards: [],
          },
        ],
      },
    });
    expect(resolved.save.flags).toContain("held_the_street");
  });

  it("uses the player-fall headline and keeps quit as a no-payout leave", () => {
    const save = createNewSave();
    save.day = {
      segment: "evening",
      spent: ["afternoon"],
      activeRun: { activityId: "reverse_siege" },
    };
    const fallen = resolveReverseSiegeEndSave({
      save,
      activityId: "reverse_siege",
      won: false,
      playerHp: 0,
      lossReason: "player",
    });
    expect(fallen.headline).toContain("fell");
    const left = resolveReverseSiegeEndSave({
      save,
      activityId: "reverse_siege",
      won: false,
      playerHp: 20,
      quit: true,
    });
    expect(left.headline).toBe("Left the street.");
    expect(left.save.gold).toBe(0);
  });

  it("names lantern lane on a street press result", () => {
    const save = createNewSave();
    save.day = {
      segment: "evening",
      spent: ["afternoon"],
      activeRun: { activityId: "reverse_siege_press" },
    };
    const won = resolveReverseSiegeEndSave({
      save,
      activityId: "reverse_siege_press",
      won: true,
      playerHp: 40,
    });
    expect(won.headline).toBe("Raid repelled — the lantern lane holds.");
    const fallen = resolveReverseSiegeEndSave({
      save,
      activityId: "reverse_siege_press",
      won: false,
      playerHp: 0,
      lossReason: "player",
    });
    expect(fallen.headline).toBe("You fell on the lantern lane.");
  });
});
