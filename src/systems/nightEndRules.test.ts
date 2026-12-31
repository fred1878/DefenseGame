import { describe, expect, it } from "vitest";
import { normalizeQuests } from "../core/data/normalizeQuests";
import { createNewSave } from "../core/save/GameState";
import type { LootConfig } from "../gear/loot";
import { gearFixture } from "../test/gearFixture";
import {
  evaluateEndlessEnd,
  evaluateNightEnd,
  resolveCampaignNightEndSave,
  resolveRunExitSave,
  survivedPlayerHp,
} from "./nightEndRules";

describe("evaluateNightEnd", () => {
  const base = {
    nightEnded: false,
    wallHp: 100,
    playerHp: 50,
    spawnPlanComplete: true,
    livingEnemies: 2,
  };

  it("ignores updates after night already ended", () => {
    expect(evaluateNightEnd({ ...base, nightEnded: true })).toBe(false);
  });

  it("loss when wall reaches zero", () => {
    expect(evaluateNightEnd({ ...base, wallHp: 0 })).toEqual({
      won: false,
      lossReason: "wall",
    });
  });

  it("loss when player hp reaches zero", () => {
    expect(evaluateNightEnd({ ...base, playerHp: 0 })).toEqual({
      won: false,
      lossReason: "player",
    });
  });

  it("win when spawn plan done and no living enemies", () => {
    expect(evaluateNightEnd({ ...base, livingEnemies: 0 })).toEqual({
      won: true,
    });
  });

  it("clearing the wave wins even when a hit lands the same frame", () => {
    expect(
      evaluateNightEnd({ ...base, playerHp: 0, livingEnemies: 0 }),
    ).toEqual({ won: true });
  });

  it("still loses on a wall break as the wave clears", () => {
    expect(evaluateNightEnd({ ...base, wallHp: 0, livingEnemies: 0 })).toEqual({
      won: false,
      lossReason: "wall",
    });
  });

  it("no end while enemies remain", () => {
    expect(evaluateNightEnd(base)).toBe(false);
  });

  it("no win before spawn plan completes", () => {
    expect(
      evaluateNightEnd({ ...base, spawnPlanComplete: false, livingEnemies: 0 }),
    ).toBe(false);
  });

  it("ignores wall loss when the map has no wall objective", () => {
    expect(
      evaluateNightEnd({
        ...base,
        wallHp: 0,
        spawnPlanComplete: true,
        livingEnemies: 0,
        ignoreWallLoss: true,
      }),
    ).toEqual({ won: true });
  });
});

describe("evaluateEndlessEnd", () => {
  const base = { nightEnded: false, playerHp: 40 };

  it("does not end when spawns are clear", () => {
    expect(evaluateEndlessEnd(base)).toBe(false);
  });

  it("ends on player death", () => {
    expect(evaluateEndlessEnd({ ...base, playerHp: 0 })).toEqual({
      reason: "player",
    });
  });

  it("ignores updates after the endless run already ended", () => {
    expect(evaluateEndlessEnd({ ...base, nightEnded: true })).toBe(false);
    expect(evaluateEndlessEnd({ ...base, nightEnded: true, playerHp: 0 })).toBe(
      false,
    );
  });

  it("does not end on player death when infinite HP is enabled", () => {
    expect(evaluateEndlessEnd({ ...base, playerHp: 0, infiniteHp: true })).toBe(
      false,
    );
  });
});

describe("night-end save rules", () => {
  const loot: LootConfig = {
    inventoryCapacity: 8,
    sellBackPct: 50,
    lostNightGoldPct: 25,
    tables: {},
  };

  it("survivedPlayerHp floors and clamps at zero", () => {
    expect(survivedPlayerHp(12.9)).toBe(12);
    expect(survivedPlayerHp(-3)).toBe(0);
  });

  it("resolveRunExitSave resets the wall full and carries HP without advancing the night", () => {
    const save = createNewSave();
    save.night = 5;
    save.gold = 7;
    const next = resolveRunExitSave(save, 20.7);
    expect(next.night).toBe(5);
    expect(next.gold).toBe(7);
    expect(next.townWallHp).toBe(save.townWallHpMax);
    expect(next.player.hp).toBe(20);
    expect(next).not.toBe(save);
  });

  const QUESTS = normalizeQuests({
    quests: [
      {
        id: "quest_win",
        label: "Win",
        giver: "giver",
        nightMin: 1,
        expiresAtNight: 10,
        prerequisiteQuestIds: [],
        requiresFlags: [],
        activate: "side",
        steps: [
          {
            id: "s1",
            kind: "winNight",
            rewards: [{ kind: "gold", amount: 5 }],
          },
        ],
      },
      {
        id: "quest_expire",
        label: "Expire",
        giver: "giver",
        nightMin: 1,
        expiresAtNight: 4,
        prerequisiteQuestIds: [],
        requiresFlags: [],
        activate: "side",
        steps: [
          { id: "s1", kind: "collectFlag", flagId: "quest_mark", rewards: [] },
        ],
      },
    ],
  });

  it("runs won-night quest hooks only on a win with a quest config", () => {
    const base = () => {
      const save = createNewSave();
      save.night = 4;
      save.day = { segment: "morning", spent: [] };
      save.quests = {
        progress: {
          quest_win: { status: "active", stepIndex: 0, startedNight: 4 },
          quest_expire: { status: "active", stepIndex: 0, startedNight: 4 },
        },
      };
      return {
        wallHp: 50,
        wallHpStart: 60,
        rewardGold: 10,
        save,
        drops: [],
        catalog: gearFixture(),
        loot,
        quests: QUESTS,
      };
    };
    const won = resolveCampaignNightEndSave({
      ...base(),
      won: true,
      playerHp: 10,
    });
    expect(won.save.gold).toBe(15);
    expect(won.save.quests?.progress.quest_win).toMatchObject({
      status: "completed",
      stepIndex: 1,
    });
    expect(won.save.quests?.progress.quest_expire?.status).toBe("expired");

    const lost = resolveCampaignNightEndSave({
      ...base(),
      won: false,
      lossReason: "player",
      playerHp: 0,
    });
    expect(lost.save.gold).toBe(lost.result.goldEarned);
    expect(lost.save.quests?.progress.quest_win?.status).toBe("active");
    expect(lost.save.quests?.progress.quest_expire?.status).toBe("active");

    const noQuests = resolveCampaignNightEndSave({
      ...base(),
      quests: undefined,
      won: true,
      playerHp: 10,
    });
    expect(noQuests.save.quests?.progress.quest_win?.status).toBe("active");
  });

  it("resolveCampaignNightEndSave keeps at least 1 HP and caps at max", () => {
    const save = createNewSave();
    const base = {
      wallHp: 50,
      wallHpStart: 60,
      rewardGold: 10,
      save,
      drops: [],
      catalog: gearFixture(),
      loot,
    };
    const lost = resolveCampaignNightEndSave({
      ...base,
      won: false,
      lossReason: "player",
      playerHp: 0,
    });
    expect(lost.save.player.hp).toBe(1);
    const won = resolveCampaignNightEndSave({
      ...base,
      won: true,
      playerHp: 10_000,
    });
    expect(won.save.player.hp).toBe(won.save.player.hpMax);
    expect(won.result.goldEarned).toBe(10);
  });

  it("ticks night buff durations on a win and keeps them on a loss", () => {
    const base = () => {
      const save = createNewSave();
      save.nightBuffs = [
        { buffId: "wall_repair_boost", nightsLeft: 1 },
        { buffId: "spell_power", nightsLeft: 2 },
      ];
      return {
        won: true,
        wallHp: 50,
        wallHpStart: 60,
        rewardGold: 10,
        save,
        drops: [],
        catalog: gearFixture(),
        loot,
      };
    };

    const won = resolveCampaignNightEndSave({ ...base(), playerHp: 10 });
    expect(won.save.nightBuffs).toEqual([
      { buffId: "spell_power", nightsLeft: 1 },
    ]);

    const lost = resolveCampaignNightEndSave({
      ...base(),
      won: false,
      lossReason: "wall" as const,
      playerHp: 10,
    });
    expect(lost.save.nightBuffs).toEqual([
      { buffId: "wall_repair_boost", nightsLeft: 1 },
      { buffId: "spell_power", nightsLeft: 2 },
    ]);

    const short = base();
    short.save.nightBuffs = [{ buffId: "wall_repair_boost", nightsLeft: 1 }];
    const expired = resolveCampaignNightEndSave({ ...short, playerHp: 10 });
    expect("nightBuffs" in expired.save).toBe(false);
  });
});
