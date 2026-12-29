import { describe, expect, it } from "vitest";
import { normalizeDayActivities } from "../core/data/normalizeDayActivities";
import { normalizeQuests } from "../core/data/normalizeQuests";
import { createRng } from "../core/rng";
import {
  applyAdventureResultDetailed,
  createNewSave,
} from "../core/save/GameState";
import type { SaveDay, SaveGame } from "../core/save/saveTypes";
import type { ItemDraft } from "../gear/itemGen";
import type { LootConfig } from "../gear/loot";
import { gearFixture } from "../test/gearFixture";
import { resolveAdventureEndSave } from "./adventureEndRules";

const CFG = normalizeDayActivities({
  activities: [
    {
      id: "hunt",
      kind: "adventure",
      label: "Hunt",
      segments: ["morning"],
      exclusive: true,
      durationSegments: 1,
      nightMin: 1,
      mapSize: "small",
      adventureMapId: "adv-mist-grove",
      setsFlagOnComplete: "activity_hunt_done",
      rewards: [
        { kind: "gold", amount: 30 },
        { kind: "loot", tableId: "hunt", level: 2, rolls: 1 },
      ],
    },
    {
      id: "plain",
      kind: "adventure",
      label: "Plain",
      segments: ["morning"],
      exclusive: true,
      durationSegments: 1,
      nightMin: 1,
      mapSize: "small",
      adventureMapId: "adv-plain",
      rewards: [{ kind: "gold", amount: 5 }],
    },
    {
      id: "relic_run",
      kind: "adventure",
      label: "Relic Run",
      segments: ["morning"],
      exclusive: true,
      durationSegments: 1,
      nightMin: 1,
      mapSize: "small",
      adventureMapId: "adv-relic",
      rewards: [{ kind: "permanentUpgrade", upgradeId: "bag_row_5" }],
    },
    {
      id: "gather",
      kind: "adventure",
      label: "Gather",
      segments: ["morning"],
      exclusive: true,
      durationSegments: 1,
      nightMin: 1,
      mapSize: "small",
      adventureMapId: "adv-gather",
      rewards: [
        { kind: "townMaterial", materialId: "heartwood", qty: 2 },
        { kind: "loot", tableId: "hunt", level: 2, rolls: 2 },
      ],
    },
  ],
});

const QUESTS = normalizeQuests({
  quests: [
    {
      id: "quest_hunt",
      label: "Hunt Quest",
      giver: "giver",
      nightMin: 1,
      expiresAtNight: 10,
      prerequisiteQuestIds: [],
      requiresFlags: [],
      activate: "side",
      setsFlagOnComplete: "quest_hunt_done",
      steps: [
        {
          id: "s1",
          kind: "completeActivity",
          activityId: "hunt",
          rewards: [{ kind: "gold", amount: 7 }],
        },
      ],
    },
  ],
});

const catalog = gearFixture();
const loot: LootConfig = {
  inventoryCapacity: 1,
  sellBackPct: 50,
  lostNightGoldPct: 40,
  tables: {
    hunt: {
      minRolls: 1,
      maxRolls: 1,
      minItemLevelOffset: 0,
      maxItemLevelOffset: 0,
      rarityByLevel: [{ fromLevel: 1, weights: { common: 100 } }],
    },
  },
};

const draft: ItemDraft = {
  baseId: "blade",
  rarity: "common",
  itemLevel: 1,
  affixes: [],
};

function withDay(
  day: Partial<SaveDay> = {},
  over: Partial<SaveGame> = {},
): SaveGame {
  return {
    ...createNewSave(),
    night: 5,
    gold: 100,
    ...over,
    day: {
      segment: "afternoon",
      spent: ["morning"],
      beforeCommit: { segment: "morning", spent: [] },
      activeRun: { activityId: "hunt", routeLeg: 0, adventureState: { hp: 3 } },
      lastMenuChoices: { well: "drink" },
      activityCooldownAnchor: { hunt: 5 },
      ...day,
    },
  };
}

function packedGear(base: SaveGame): SaveGame {
  return {
    ...base,
    gear: {
      items: [{ uid: 1, ...draft }],
      equipped: {},
      nextUid: 2,
    },
  };
}

const opts = { cfg: CFG, catalog, loot, rng: createRng(1) };

describe("resolveAdventureEndSave", () => {
  it("pays the activity bundle and flag on a won single-map run and clears the run", () => {
    const res = resolveAdventureEndSave({
      save: withDay(),
      result: { activityId: "hunt", won: true, drops: [draft] },
      ...opts,
    });
    expect(res.soldCount).toBe(1);
    expect(res.soldGold).toBeGreaterThan(0);
    expect(res.save.gold).toBe(100 + 30 + res.soldGold);
    expect(res.haulLine).toContain("+");
    expect(res.haulLine).toContain("1 item");
    expect(res.haulLine).toContain("sold");
    expect(res.save.gear.items).toHaveLength(1);
    expect(res.save.flags).toContain("activity_hunt_done");
    expect(res.save.day).toEqual({
      segment: "afternoon",
      spent: ["morning"],
      lastMenuChoices: { well: "drink" },
      activityCooldownAnchor: { hunt: 5 },
    });
    expect(res.result.activityId).toBe("hunt");
  });

  it("keeps spent time and triggered drops on a loss, with no bundle or flag", () => {
    const res = resolveAdventureEndSave({
      save: packedGear(withDay()),
      result: { activityId: "hunt", won: false, drops: [draft] },
      ...opts,
    });
    expect(res.soldCount).toBe(1);
    expect(res.soldGold).toBeGreaterThan(0);
    expect(res.save.gold).toBe(100 + res.soldGold);
    expect(res.haulLine).toContain("sold");
    expect(res.save.flags).not.toContain("activity_hunt_done");
    expect(res.save.day).toEqual({
      segment: "afternoon",
      spent: ["morning"],
      lastMenuChoices: { well: "drink" },
      activityCooldownAnchor: { hunt: 5 },
    });
  });

  it("keeps activeRun on a won route leg and applies no bundle yet", () => {
    const res = resolveAdventureEndSave({
      save: withDay(),
      result: {
        activityId: "hunt",
        won: true,
        nextRouteLeg: 1,
        drops: [draft],
      },
      ...opts,
    });
    expect(res.save.gold).toBe(100);
    expect(res.save.flags).not.toContain("activity_hunt_done");
    expect(res.save.gear.items).toHaveLength(1);
    expect(res.save.day).toEqual({
      segment: "afternoon",
      spent: ["morning"],
      beforeCommit: { segment: "morning", spent: [] },
      activeRun: {
        activityId: "hunt",
        routeLeg: 1,
        adventureState: { hp: 3 },
      },
      lastMenuChoices: { well: "drink" },
      activityCooldownAnchor: { hunt: 5 },
    });
  });

  it("does not duplicate an already-set completion flag", () => {
    const res = resolveAdventureEndSave({
      save: withDay({}, { flags: ["activity_hunt_done"] }),
      result: { activityId: "hunt", won: true },
      ...opts,
    });
    expect(
      res.save.flags.filter((f) => f === "activity_hunt_done"),
    ).toHaveLength(1);
    expect(res.save.gold).toBe(130 + res.soldGold);
  });

  it("advances an active activity quest on a won single-map run only", () => {
    const activeQuest = {
      quests: {
        progress: {
          quest_hunt: {
            status: "active" as const,
            stepIndex: 0,
            startedNight: 5,
          },
        },
      },
    };
    const won = resolveAdventureEndSave({
      save: withDay({}, activeQuest),
      result: { activityId: "hunt", won: true },
      quests: QUESTS,
      ...opts,
    });
    expect(won.save.gold).toBe(137);
    expect(won.save.flags).toContain("quest_hunt_done");
    expect(won.save.quests?.progress.quest_hunt).toEqual({
      status: "completed",
      stepIndex: 1,
      startedNight: 5,
    });

    const lost = resolveAdventureEndSave({
      save: withDay({}, activeQuest),
      result: { activityId: "hunt", won: false },
      quests: QUESTS,
      ...opts,
    });
    expect(lost.save.quests?.progress.quest_hunt).toEqual(
      activeQuest.quests.progress.quest_hunt,
    );

    const leg = resolveAdventureEndSave({
      save: withDay({}, activeQuest),
      result: { activityId: "hunt", won: true, nextRouteLeg: 1 },
      quests: QUESTS,
      ...opts,
    });
    expect(leg.save.quests?.progress.quest_hunt).toEqual(
      activeQuest.quests.progress.quest_hunt,
    );
  });

  it("reports a newly unlocked permanent in unlockedLine once", () => {
    const fresh = resolveAdventureEndSave({
      save: withDay(),
      result: { activityId: "relic_run", won: true },
      ...opts,
    });
    expect(fresh.save.permanents).toEqual(["bag_row_5"]);
    expect(fresh.unlockedLine).toBe("Permanent unlocked: +5 bag slots");
    expect(fresh.haulLine).toBe("");
    const owned = resolveAdventureEndSave({
      save: withDay({}, { permanents: ["bag_row_5"] }),
      result: { activityId: "relic_run", won: true },
      ...opts,
    });
    expect(owned.unlockedLine).toBe("");
  });

  it("pays an activity with no completion flag and ignores an unknown activity", () => {
    const plain = resolveAdventureEndSave({
      save: withDay(),
      result: { activityId: "plain", won: true },
      ...opts,
    });
    expect(plain.save.gold).toBe(105);
    expect(plain.haulLine).toBe("Haul: +5g");
    const dropped = resolveAdventureEndSave({
      save: withDay(),
      result: { activityId: "plain", won: true, drops: [draft] },
      ...opts,
      loot: { ...loot, inventoryCapacity: 4 },
    });
    expect(dropped.haulLine).toContain("1 item");
    const kept = resolveAdventureEndSave({
      save: withDay(),
      result: { activityId: "hunt", won: true },
      ...opts,
    });
    expect(kept.save.gear.items.length).toBeGreaterThan(0);
    expect(kept.haulLine).toContain("item");
    const pair = resolveAdventureEndSave({
      save: withDay({ activeRun: { activityId: "gather" } }),
      result: { activityId: "gather", won: true },
      ...opts,
      loot: { ...loot, inventoryCapacity: 4 },
    });
    expect(pair.haulLine).toContain("items");
    expect(plain.save.flags).toEqual([]);
    const unknown = resolveAdventureEndSave({
      save: withDay(),
      result: { activityId: "missing", won: true },
    });
    expect(unknown.save.gold).toBe(100);
    expect(unknown.save.day?.activeRun).toBeUndefined();
  });

  it("summarises materials, bag items and overflow sales in the haul line", () => {
    const packed = packedGear(
      withDay(
        { activeRun: { activityId: "gather" } },
        { materials: { scrap: 1 } },
      ),
    );
    const res = resolveAdventureEndSave({
      save: packed,
      result: { activityId: "gather", won: true },
      ...opts,
    });
    expect(res.haulLine).toContain("heartwood ×2");
    expect(res.haulLine).toMatch(/sold|item/);
    const again = resolveAdventureEndSave({
      save: {
        ...res.save,
        day: {
          segment: "morning",
          spent: ["morning"],
          activeRun: { activityId: "gather" },
        },
      },
      result: { activityId: "gather", won: true },
      ...opts,
    });
    expect(again.haulLine).toMatch(/Haul:/);
  });
});

describe("applyAdventureResultDetailed", () => {
  it("leaves a save without a calendar day alone", () => {
    const save = createNewSave();
    const res = applyAdventureResultDetailed(save, {
      activityId: "hunt",
      won: true,
    });
    expect(res.save).toBe(save);
    expect(res.soldGold).toBe(0);
    expect(res.soldCount).toBe(0);
  });

  it("advances a route leg even when the day has no abandon snapshot", () => {
    const withSnapshot = withDay({
      activeRun: {
        activityId: "hunt",
        randomEventRolled: true,
        randomEventId: "ambush",
        randomEventLeg: 0,
      },
    });
    const { beforeCommit: _snapshot, ...day } = withSnapshot.day!;
    const save: SaveGame = { ...withSnapshot, day };
    const res = applyAdventureResultDetailed(save, {
      activityId: "hunt",
      won: true,
      nextRouteLeg: 2,
    });
    expect(res.save.day).toEqual({
      segment: "afternoon",
      spent: ["morning"],
      activeRun: {
        activityId: "hunt",
        routeLeg: 2,
        randomEventRolled: true,
        randomEventId: "ambush",
        randomEventLeg: 0,
      },
      lastMenuChoices: { well: "drink" },
      activityCooldownAnchor: { hunt: 5 },
    });
  });
});
