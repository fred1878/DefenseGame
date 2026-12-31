import { describe, expect, it } from "vitest";
import type { AlliesConfig } from "../../core/data/normalizeAllies";
import { normalizeDayActivities } from "../../core/data/normalizeDayActivities";
import { normalizeQuests } from "../../core/data/normalizeQuests";
import { createNewSave } from "../../core/save/GameState";
import type { SaveDay, SaveGame } from "../../core/save/saveTypes";
import { dayPlannerView } from "./dayPlannerView";

const CFG = normalizeDayActivities({
  activities: [
    {
      id: "early",
      kind: "meta",
      label: "Early",
      segments: ["morning"],
      exclusive: false,
      durationSegments: 0,
      nightMin: 1,
      mapSize: "none",
    },
    {
      id: "menu_town",
      kind: "menu",
      label: "Well Blessing",
      segments: ["morning"],
      exclusive: true,
      durationSegments: 1,
      nightMin: 2,
      mapSize: "none",
      rewards: [
        { kind: "gold", amount: 5, chance: 0.5 },
        { kind: "nightBuff", buffId: "x" },
        { kind: "townMaterial", materialId: "iron" },
        { kind: "unlockShop", shopId: "trader" },
        { kind: "allyContract", allyId: "a" },
        { kind: "permanentUpgrade", upgradeId: "u" },
        { kind: "talentPoint", amount: 1 },
        { kind: "flag", flagId: "f" },
        { kind: "unlockArea", areaId: "area" },
        { kind: "loot", tableId: "t" },
        { kind: "mystery_reward-x" },
      ],
    },
    {
      id: "adv_map",
      kind: "adventure",
      label: "Mist Hunt",
      segments: ["morning", "afternoon"],
      exclusive: false,
      durationSegments: 2,
      nightMin: 2,
      nightMax: 5,
      mapSize: "small",
      adventureMapId: "adv-mist-grove",
    },
    {
      id: "route_row",
      kind: "adventure",
      label: "Road Escort",
      segments: ["morning"],
      exclusive: false,
      durationSegments: 3,
      nightMin: 2,
      mapSize: "large",
      routeId: "salt-road",
    },
    {
      id: "cooldown_row",
      kind: "meta",
      label: "Cooldown",
      segments: ["morning"],
      exclusive: true,
      durationSegments: 1,
      nightMin: 2,
      mapSize: "none",
      cooldownNights: 2,
    },
    {
      id: "instant",
      kind: "meta",
      label: "Instant",
      segments: ["evening"],
      exclusive: false,
      durationSegments: 0,
      nightMin: 2,
      mapSize: "none",
    },
    {
      id: "late_row",
      kind: "meta",
      label: "Late",
      segments: ["morning"],
      exclusive: false,
      durationSegments: 1,
      nightMin: 6,
      nightMax: 7,
      mapSize: "none",
    },
    {
      id: "evening_teaser",
      kind: "meta",
      label: "Evening Teaser",
      segments: ["evening"],
      exclusive: true,
      durationSegments: 1,
      nightMin: 6,
      mapSize: "none",
    },
    {
      id: "area_row",
      kind: "meta",
      label: "West Debt",
      segments: ["morning"],
      exclusive: false,
      durationSegments: 0,
      nightMin: 2,
      mapSize: "none",
      requiresAreaId: "west_debt_road",
    },
    {
      id: "two",
      kind: "meta",
      label: "Two",
      segments: ["morning", "afternoon"],
      exclusive: false,
      durationSegments: 2,
      nightMin: 2,
      mapSize: "none",
    },
  ],
});

const QUESTS_CFG = normalizeQuests({
  quests: [
    {
      id: "quest_available",
      label: "Available Quest",
      giver: "evening_board",
      nightMin: 2,
      nightMax: 4,
      expiresAfterNights: 3,
      prerequisiteQuestIds: [],
      requiresFlags: [],
      activate: "side",
      steps: [
        {
          id: "s1",
          kind: "completeActivity",
          activityId: "adv_map",
          objective: "Hunt the mist",
          segments: ["morning", "afternoon"],
          rewards: [],
        },
      ],
    },
    {
      id: "quest_active_turnin",
      label: "Active Turn In",
      giver: "evening_board",
      nightMin: 2,
      expiresAtNight: 5,
      prerequisiteQuestIds: [],
      requiresFlags: [],
      activate: "side",
      steps: [
        {
          id: "s1",
          kind: "eveningTurnIn",
          objective: "Report to the board",
          segments: ["evening"],
          rewards: [],
        },
      ],
    },
    {
      id: "quest_active_activity",
      label: "Active Activity",
      giver: "giver",
      nightMin: 2,
      expiresAtNight: 5,
      prerequisiteQuestIds: [],
      requiresFlags: [],
      activate: "side",
      steps: [
        {
          id: "s1",
          kind: "completeActivity",
          activityId: "adv_map",
          segments: ["morning"],
          rewards: [],
        },
      ],
    },
    {
      id: "quest_active_wait",
      label: "Active Wait",
      giver: "giver",
      nightMin: 2,
      expiresAtNight: 5,
      prerequisiteQuestIds: [],
      requiresFlags: [],
      activate: "side",
      steps: [
        {
          id: "s1",
          kind: "collectFlag",
          flagId: "quest_mark",
          objective: "Collect the flag",
          rewards: [],
        },
      ],
    },
    {
      id: "quest_flag_gated",
      label: "Flag Gated",
      giver: "giver",
      nightMin: 2,
      expiresAtNight: 5,
      prerequisiteQuestIds: [],
      requiresFlags: ["missing"],
      activate: "side",
      steps: [
        { id: "s1", kind: "collectFlag", flagId: "quest_mark", rewards: [] },
      ],
    },
    {
      id: "quest_prereq",
      label: "Prereq Locked",
      giver: "giver",
      nightMin: 2,
      expiresAtNight: 5,
      prerequisiteQuestIds: ["quest_other"],
      requiresFlags: [],
      activate: "side",
      steps: [
        { id: "s1", kind: "collectFlag", flagId: "quest_mark", rewards: [] },
      ],
    },
    {
      id: "quest_prereq_ready",
      label: "Prereq Ready",
      giver: "giver",
      nightMin: 2,
      expiresAtNight: 5,
      prerequisiteQuestIds: ["quest_done"],
      requiresFlags: [],
      activate: "side",
      steps: [
        { id: "s1", kind: "collectFlag", flagId: "quest_mark", rewards: [] },
      ],
    },
    {
      id: "quest_done",
      label: "Done Quest",
      giver: "giver",
      nightMin: 2,
      expiresAtNight: 5,
      prerequisiteQuestIds: [],
      requiresFlags: [],
      activate: "side",
      steps: [
        { id: "s1", kind: "collectFlag", flagId: "quest_mark", rewards: [] },
      ],
    },
    {
      id: "quest_expired",
      label: "Expired Quest",
      giver: "giver",
      nightMin: 2,
      expiresAtNight: 5,
      prerequisiteQuestIds: [],
      requiresFlags: [],
      activate: "side",
      steps: [
        { id: "s1", kind: "collectFlag", flagId: "quest_mark", rewards: [] },
      ],
    },
    {
      id: "quest_early",
      label: "Early Quest",
      giver: "giver",
      nightMin: 5,
      expiresAtNight: 9,
      prerequisiteQuestIds: [],
      requiresFlags: [],
      activate: "side",
      steps: [
        { id: "s1", kind: "collectFlag", flagId: "quest_mark", rewards: [] },
      ],
    },
    {
      id: "quest_flag_ok",
      label: "Flag Ready",
      giver: "giver",
      nightMin: 2,
      expiresAtNight: 5,
      prerequisiteQuestIds: [],
      requiresFlags: ["scout_intel"],
      activate: "side",
      steps: [
        { id: "s1", kind: "collectFlag", flagId: "quest_mark", rewards: [] },
      ],
    },
  ],
});

const EMPTY = normalizeDayActivities({ activities: [] });

const ALLIES_CFG: AlliesConfig = {
  allies: [
    {
      id: "militia-captain",
      displayName: "Captain Thess",
      defenseSpawn: { lane: "north", offsetWu: 120 },
      enemyTemplateId: "grunt_t3",
      hpMul: 2.5,
      damageMul: 0.8,
      role: "tank",
      ai: "tankHold",
      kit: { interceptRangeWu: 280 },
      contractNightsDefault: 3,
    },
  ],
};

function withDay(
  day: Partial<SaveDay>,
  over: Partial<SaveGame> = {},
): SaveGame {
  return {
    ...createNewSave(),
    night: 3,
    gold: 42,
    ...over,
    day: { segment: "morning", spent: [], ...day },
  };
}

describe("dayPlannerView", () => {
  it("lists the morning activities with meta, chips and blocked messages", () => {
    const v = dayPlannerView(withDay({}), CFG, "activities");
    expect(v.night).toBe(3);
    expect(v.goldLabel).toBe("42g");
    expect(v.activeRunId).toBeNull();
    expect(v.segments).toEqual([
      { id: "morning", label: "Morning", spent: false, current: true },
      { id: "afternoon", label: "Afternoon", spent: false, current: false },
      { id: "evening", label: "Evening", spent: false, current: false },
    ]);
    expect(v.emptyText).toBe("");
    expect(v.cards.map((c) => c.id)).toEqual([
      "early",
      "menu_town",
      "adv_map",
      "route_row",
      "cooldown_row",
      "instant",
      "two",
    ]);
    expect(v.cards[0]).toEqual({
      id: "early",
      label: "Early",
      meta: "Town · Morning · Instant",
      chips: "",
      detail: "",
      preview: "",
      ready: true,
    });
    expect(v.cards[1]).toEqual({
      id: "menu_town",
      label: "Well Blessing",
      meta: "Town · Morning · 1 segment",
      chips:
        "Gold 5 50% · Night buff X · Material iron ×1 · Shop unlock Trader · Ally A · Permanent · Talent point 1 · Unlock · New area · Loot ×1 · Mystery reward x",
      detail: "",
      preview: "Permanent: u",
      ready: true,
    });
    expect(v.cards[2]).toEqual({
      id: "adv_map",
      label: "Mist Hunt",
      meta: "Adv mist grove · Morning / Afternoon · 2 segments",
      chips: "",
      detail: "",
      preview: "",
      ready: true,
    });
    const labelled = dayPlannerView(
      withDay({}),
      CFG,
      "activities",
      undefined,
      undefined,
      {
        maps: {
          maps: [
            {
              id: "adv-mist-grove",
              locationLabel: "Morrow Copse",
              spawnZones: [],
            },
          ],
        },
      },
    );
    expect(labelled.cards.find((c) => c.id === "adv_map")?.meta).toContain(
      "Morrow Copse",
    );
    const routed = dayPlannerView(
      withDay({}),
      CFG,
      "activities",
      undefined,
      undefined,
      {
        routes: {
          routes: [
            {
              id: "salt-road",
              legs: [
                {
                  adventureMapId: "adv-mist-grove",
                  locationLabel: "Salt Ell Road",
                },
              ],
            },
          ],
        },
      },
    );
    expect(routed.cards.find((c) => c.id === "route_row")?.meta).toContain(
      "Salt Ell Road",
    );
    const routedMap = dayPlannerView(
      withDay({}),
      CFG,
      "activities",
      undefined,
      undefined,
      {
        maps: {
          maps: [
            {
              id: "adv-mist-grove",
              locationLabel: "Morrow Copse",
              spawnZones: [],
            },
          ],
        },
        routes: {
          routes: [
            {
              id: "salt-road",
              legs: [{ adventureMapId: "adv-mist-grove" }],
            },
          ],
        },
      },
    );
    expect(routedMap.cards.find((c) => c.id === "route_row")?.meta).toContain(
      "Morrow Copse",
    );
    const missingMap = dayPlannerView(
      withDay({}),
      CFG,
      "activities",
      undefined,
      undefined,
      {
        maps: { maps: [] },
        routes: {
          routes: [
            {
              id: "salt-road",
              legs: [{ adventureMapId: "adv-missing" }],
            },
          ],
        },
      },
    );
    expect(missingMap.cards.find((c) => c.id === "route_row")?.meta).toContain(
      "Salt road",
    );
    expect(v.cards[3]).toEqual({
      id: "route_row",
      label: "Road Escort",
      meta: "Salt road · Morning · Whole day",
      chips: "",
      detail: "",
      preview: "",
      ready: true,
    });
    expect(v.cards[5]).toMatchObject({
      id: "instant",
      meta: "Town · Evening · Instant",
      detail: "Only in the evening.",
      ready: false,
    });
  });

  it("hides exclusive rows outside their segment and shows spent pills", () => {
    const v = dayPlannerView(
      withDay(
        {
          segment: "evening",
          spent: ["morning", "afternoon"],
          activeRun: { activityId: "adv_map" },
        },
        { night: 4 },
      ),
      CFG,
      "activities",
    );
    expect(v.activeRunId).toBe("adv_map");
    expect(v.segments).toEqual([
      { id: "morning", label: "Morning", spent: true, current: false },
      { id: "afternoon", label: "Afternoon", spent: true, current: false },
      { id: "evening", label: "Evening", spent: false, current: true },
    ]);
    const byId = new Map(v.cards.map((c) => [c.id, c]));
    expect(byId.has("menu_town")).toBe(false);
    expect(byId.has("cooldown_row")).toBe(false);
    expect(byId.get("adv_map")).toMatchObject({
      detail: "Only in the morning or afternoon.",
      ready: false,
    });
    expect(byId.get("route_row")).toMatchObject({
      detail: "Only in the morning.",
      ready: false,
    });
    expect(byId.get("instant")).toMatchObject({ ready: true, detail: "" });
  });

  it("hides an exclusive row once its segment is spent", () => {
    const v = dayPlannerView(
      withDay({ segment: "morning", spent: ["morning"] }, { night: 3 }),
      CFG,
      "activities",
    );
    expect(v.cards.map((c) => c.id)).not.toContain("menu_town");
    expect(v.cards[0]).toMatchObject({
      id: "early",
      detail: "That time is spent.",
      ready: false,
    });
  });

  it("keeps the committed exclusive card listed so it can be resumed", () => {
    const v = dayPlannerView(
      withDay({
        segment: "afternoon",
        spent: ["morning"],
        activeRun: { activityId: "menu_town" },
      }),
      CFG,
      "activities",
    );
    expect(v.activeRunId).toBe("menu_town");
    expect(v.cards.find((c) => c.id === "menu_town")).toMatchObject({
      detail: "Only in the morning.",
      ready: false,
    });
  });

  it("keeps an active run listed after the night window ends", () => {
    const v = dayPlannerView(
      withDay(
        {
          segment: "morning",
          spent: ["morning"],
          activeRun: { activityId: "adv_map" },
        },
        { night: 6 },
      ),
      CFG,
      "activities",
    );
    expect(v.cards.find((c) => c.id === "adv_map")).toMatchObject({
      detail: "Ended after night 5.",
      ready: false,
    });
  });

  it("applies the night window and cooldown states", () => {
    const night5 = dayPlannerView(withDay({}, { night: 5 }), CFG, "activities");
    expect(night5.cards.find((c) => c.id === "late_row")).toMatchObject({
      detail: "Coming tomorrow.",
      ready: false,
    });
    expect(night5.cards.map((c) => c.id)).not.toContain("evening_teaser");
    expect(night5.cards.at(-1)?.id).toBe("late_row");
    const evening5 = dayPlannerView(
      withDay({ segment: "evening" }, { night: 5 }),
      CFG,
      "activities",
    );
    expect(evening5.cards.find((c) => c.id === "evening_teaser")).toMatchObject(
      {
        detail: "Coming tomorrow.",
      },
    );

    const night6 = dayPlannerView(withDay({}, { night: 6 }), CFG, "activities");
    const byId6 = new Map(night6.cards.map((c) => [c.id, c]));
    expect(byId6.has("adv_map")).toBe(false);
    expect(byId6.get("late_row")).toMatchObject({ ready: true });

    const night8 = dayPlannerView(withDay({}, { night: 8 }), CFG, "activities");
    expect(night8.cards.map((c) => c.id)).not.toContain("late_row");

    const cooling = dayPlannerView(
      withDay({ activityCooldownAnchor: { cooldown_row: 3 } }, { night: 4 }),
      CFG,
      "activities",
    );
    expect(cooling.cards.find((c) => c.id === "cooldown_row")).toMatchObject({
      detail: "Available in 1 night.",
      ready: false,
    });
    const ready = dayPlannerView(
      withDay({ activityCooldownAnchor: { cooldown_row: 2 } }, { night: 4 }),
      CFG,
      "activities",
    );
    expect(ready.cards.find((c) => c.id === "cooldown_row")).toMatchObject({
      detail: "",
      ready: true,
    });
  });

  it("shows the evening-only card blocked in the morning", () => {
    const v = dayPlannerView(
      withDay({ segment: "evening" }, { night: 3 }),
      CFG,
      "activities",
    );
    expect(v.cards.find((c) => c.id === "adv_map")).toMatchObject({
      detail: "Only in the morning or afternoon.",
    });
    expect(v.cards.find((c) => c.id === "instant")).toMatchObject({
      ready: true,
    });
  });

  it("hides area-gated cards until their area unlocks", () => {
    const locked = dayPlannerView(withDay({}), CFG, "activities");
    expect(locked.cards.map((c) => c.id)).not.toContain("area_row");
    const wrongArea = dayPlannerView(
      withDay({}, { adventure: { unlockedAreaIds: ["mist_meadow"] } }),
      CFG,
      "activities",
    );
    expect(wrongArea.cards.map((c) => c.id)).not.toContain("area_row");
    const unlocked = dayPlannerView(
      withDay({}, { adventure: { unlockedAreaIds: ["west_debt_road"] } }),
      CFG,
      "activities",
    );
    expect(unlocked.cards.map((c) => c.id)).toContain("area_row");
  });

  it("lists available and active quests with step details and evening turn-in", () => {
    const progress = {
      quest_active_turnin: { status: "active" as const, stepIndex: 0 },
      quest_active_activity: { status: "active" as const, stepIndex: 0 },
      quest_active_wait: { status: "active" as const, stepIndex: 0 },
      quest_done: { status: "completed" as const, stepIndex: 0 },
      quest_expired: { status: "expired" as const, stepIndex: 0 },
    };
    const evening = dayPlannerView(
      withDay(
        { segment: "evening" },
        { night: 3, flags: ["scout_intel"], quests: { progress } },
      ),
      CFG,
      "quests",
      QUESTS_CFG,
    );
    expect(evening.cards).toEqual([]);
    expect(evening.emptyText).toBe("");
    expect(evening.quests.map((q) => q.id)).toEqual([
      "quest_available",
      "quest_active_turnin",
      "quest_active_activity",
      "quest_active_wait",
      "quest_prereq_ready",
      "quest_flag_ok",
    ]);
    const byId = new Map(evening.quests.map((q) => [q.id, q]));
    expect(byId.get("quest_available")).toEqual({
      id: "quest_available",
      label: "Available Quest",
      meta: "Available · Evening board",
      objective: "Hunt the mist",
      detail: "Accept this quest first.",
      canAccept: true,
      canTurnIn: false,
    });
    expect(byId.get("quest_active_turnin")).toEqual({
      id: "quest_active_turnin",
      label: "Active Turn In",
      meta: "Active · Evening turn in",
      objective: "Report to the board",
      detail: "Free. No time spent.",
      canAccept: false,
      canTurnIn: true,
    });
    expect(byId.get("quest_active_activity")).toMatchObject({
      meta: "Active · Complete activity",
      objective: "Complete activity",
      detail: "Only in the morning or afternoon.",
      canTurnIn: false,
    });
    expect(byId.get("quest_active_wait")).toMatchObject({
      meta: "Active · Collect flag",
      objective: "Collect the flag",
      detail: "Complete this step on the board.",
    });

    const morning = dayPlannerView(
      withDay({ segment: "morning" }, { night: 3, quests: { progress } }),
      CFG,
      "quests",
      QUESTS_CFG,
    );
    const morningById = new Map(morning.quests.map((q) => [q.id, q]));
    expect(morningById.get("quest_active_turnin")).toMatchObject({
      detail: "Only in the evening.",
      canTurnIn: false,
    });
    expect(morningById.get("quest_active_activity")).toMatchObject({
      detail: "Ready: Mist Hunt.",
    });

    const late = dayPlannerView(
      withDay({}, { night: 5, quests: { progress } }),
      CFG,
      "quests",
      QUESTS_CFG,
    );
    expect(late.quests.map((q) => q.id)).not.toContain("quest_available");
    expect(late.quests.map((q) => q.id)).toContain("quest_early");
    const firstNight = dayPlannerView(
      withDay({}, { night: 1 }),
      CFG,
      "quests",
      QUESTS_CFG,
    );
    expect(firstNight.quests).toEqual([]);

    const noDay = dayPlannerView(
      { ...createNewSave(), night: 3, quests: { progress } },
      CFG,
      "quests",
      QUESTS_CFG,
    );
    expect(
      noDay.quests.find((q) => q.id === "quest_active_turnin"),
    ).toMatchObject({ detail: "Only in the evening.", canTurnIn: false });
  });

  it("offers board turn-in for a ready material delivery", () => {
    const quests = normalizeQuests({
      quests: [
        {
          id: "quest_stone",
          label: "Stone",
          giver: "evening_board",
          nightMin: 1,
          expiresAtNight: 10,
          prerequisiteQuestIds: [],
          requiresFlags: [],
          activate: "side",
          steps: [
            {
              id: "hand",
              kind: "deliverMaterial",
              materialId: "stone",
              qty: 2,
              objective: "Deliver stone",
              rewards: [],
            },
          ],
        },
        {
          id: "quest_want",
          label: "Want",
          giver: "evening_board",
          nightMin: 1,
          expiresAtNight: 10,
          prerequisiteQuestIds: [],
          requiresFlags: [],
          activate: "side",
          steps: [
            {
              id: "want",
              kind: "traderWant",
              objective: "Fill a want",
              rewards: [],
            },
          ],
        },
        {
          id: "quest_night",
          label: "Night",
          giver: "evening_board",
          nightMin: 1,
          expiresAtNight: 10,
          prerequisiteQuestIds: [],
          requiresFlags: [],
          activate: "side",
          steps: [
            {
              id: "hold",
              kind: "winNight",
              objective: "Hold",
              rewards: [],
            },
          ],
        },
        {
          id: "quest_item",
          label: "Item",
          giver: "evening_board",
          nightMin: 1,
          expiresAtNight: 10,
          prerequisiteQuestIds: [],
          requiresFlags: [],
          activate: "side",
          steps: [
            {
              id: "hand",
              kind: "deliverItem",
              itemId: "rusty_sword",
              objective: "Deliver the sword",
              rewards: [],
            },
          ],
        },
      ],
    });
    const progress = {
      quest_stone: { status: "active" as const, stepIndex: 0 },
      quest_want: { status: "active" as const, stepIndex: 0 },
      quest_night: { status: "active" as const, stepIndex: 0 },
      quest_item: { status: "active" as const, stepIndex: 0 },
    };
    const short = dayPlannerView(
      withDay({}, { night: 3, materials: { stone: 1 }, quests: { progress } }),
      CFG,
      "quests",
      quests,
    );
    const byId = new Map(short.quests.map((q) => [q.id, q]));
    expect(byId.get("quest_stone")).toMatchObject({
      detail: "Bring the required materials.",
      canTurnIn: false,
    });
    expect(byId.get("quest_want")?.detail).toBe("Fill a trader buy request.");
    expect(byId.get("quest_night")?.detail).toBe("Win the coming night.");
    expect(byId.get("quest_item")).toMatchObject({
      detail: "Bring the required item.",
      canTurnIn: false,
    });
    const readySave = withDay(
      {},
      { night: 3, materials: { stone: 2 }, quests: { progress } },
    );
    readySave.gear = {
      items: [
        {
          uid: 1,
          baseId: "rusty_sword",
          rarity: "common",
          itemLevel: 1,
          affixes: [],
        },
      ],
      equipped: {},
      nextUid: 2,
    };
    const ready = dayPlannerView(readySave, CFG, "quests", quests);
    expect(ready.quests.find((q) => q.id === "quest_stone")).toMatchObject({
      detail: "Free. No time spent.",
      canTurnIn: true,
    });
    expect(ready.quests.find((q) => q.id === "quest_item")).toMatchObject({
      detail: "Free. No time spent.",
      canTurnIn: true,
    });
    const gated = dayPlannerView(
      withDay({}, { night: 3, materials: { stone: 2 }, quests: { progress } }),
      CFG,
      "quests",
      normalizeQuests({
        quests: [
          {
            id: "quest_stone",
            label: "Stone",
            giver: "evening_board",
            nightMin: 1,
            expiresAtNight: 10,
            prerequisiteQuestIds: [],
            requiresFlags: [],
            activate: "side",
            steps: [
              {
                id: "hand",
                kind: "deliverMaterial",
                materialId: "stone",
                qty: 2,
                segments: ["afternoon", "evening"],
                objective: "Deliver stone",
                rewards: [],
              },
            ],
          },
        ],
      }),
    );
    expect(gated.quests[0]).toMatchObject({
      detail: "Only in the afternoon or evening.",
      canTurnIn: false,
    });
    const oneWindow = dayPlannerView(
      withDay({}, { night: 3, quests: { progress } }),
      CFG,
      "quests",
      normalizeQuests({
        quests: [
          {
            id: "quest_item",
            label: "Item",
            giver: "evening_board",
            nightMin: 1,
            expiresAtNight: 10,
            prerequisiteQuestIds: [],
            requiresFlags: [],
            activate: "side",
            steps: [
              {
                id: "hand",
                kind: "deliverItem",
                itemId: "rusty_sword",
                segments: ["evening"],
                objective: "Deliver the sword",
                rewards: [],
              },
            ],
          },
        ],
      }),
    );
    expect(oneWindow.quests[0]?.detail).toBe("Only in the evening.");
    const noDay = withDay(
      {},
      { night: 3, materials: { stone: 2 }, quests: { progress } },
    );
    const { day: _day, ...dayless } = noDay;
    expect(
      dayPlannerView(
        dayless,
        CFG,
        "quests",
        normalizeQuests({
          quests: [
            {
              id: "quest_stone",
              label: "Stone",
              giver: "evening_board",
              nightMin: 1,
              expiresAtNight: 10,
              prerequisiteQuestIds: [],
              requiresFlags: [],
              activate: "side",
              steps: [
                {
                  id: "hand",
                  kind: "deliverMaterial",
                  materialId: "stone",
                  qty: 2,
                  segments: ["evening"],
                  rewards: [],
                },
              ],
            },
          ],
        }),
      ).quests[0]?.detail,
    ).toBe("Only in the evening.");
    const choice = dayPlannerView(
      withDay(
        {},
        {
          night: 3,
          quests: {
            progress: {
              quest_choice: { status: "active", stepIndex: 0 },
            },
          },
        },
      ),
      CFG,
      "quests",
      normalizeQuests({
        quests: [
          {
            id: "quest_choice",
            label: "Choice",
            giver: "evening_board",
            nightMin: 1,
            expiresAtNight: 10,
            prerequisiteQuestIds: [],
            requiresFlags: [],
            activate: "side",
            steps: [
              {
                id: "pick",
                kind: "chooseMenu",
                rewards: [],
              },
            ],
          },
        ],
      }),
    );
    expect(choice.quests[0]).toMatchObject({
      meta: "Active · Choose Menu",
      detail: "Complete this step on the board.",
    });
  });

  it("keeps the header view on the quests tab with an empty message", () => {
    const v = dayPlannerView(withDay({}), CFG, "quests");
    expect(v.cards).toEqual([]);
    expect(v.quests).toEqual([]);
    expect(v.emptyText).toBe("No quests yet.");
    expect(v.segments[0]?.current).toBe(true);
    expect(v.goldLabel).toBe("42g");
  });

  it("formats active contracts and marks one on its last night", () => {
    const v = dayPlannerView(
      withDay(
        {},
        {
          allies: [
            { allyId: "militia-captain", nightsLeft: 3 },
            { allyId: "west-road-scout", nightsLeft: 1 },
          ],
        },
      ),
      CFG,
      "activities",
      undefined,
      ALLIES_CFG,
    );
    expect(v.contracts.line).toBe(
      "Contracts: Captain Thess (3 nights), West road scout (1 night left)",
    );
    expect(v.contracts.hasExpiring).toBe(true);
  });

  it("has an empty message when no activity is listed", () => {
    const v = dayPlannerView(withDay({}), EMPTY, "activities");
    expect(v.cards).toEqual([]);
    expect(v.emptyText).toBe("Nothing to do this segment.");
  });

  it("works on a save with no calendar day yet", () => {
    const save = createNewSave();
    save.night = 1;
    const v = dayPlannerView(save, CFG, "activities");
    expect(v.activeRunId).toBeNull();
    expect(v.segments.every((s) => !s.spent && !s.current)).toBe(true);
    expect(v.cards.map((c) => c.id)).toEqual(["early"]);
    expect(v.cards[0]).toEqual({
      id: "early",
      label: "Early",
      meta: "Town · Morning · Instant",
      chips: "",
      detail: "The day planner opens after your first won night.",
      preview: "",
      ready: false,
    });
  });

  it("previews unowned permanent rewards and hides owned ones", () => {
    const fresh = dayPlannerView(withDay({}), CFG, "activities").cards.find(
      (card) => card.id === "menu_town",
    );
    expect(fresh?.preview).toBe("Permanent: u");
    const owned = dayPlannerView(
      withDay({}, { permanents: ["u"] }),
      CFG,
      "activities",
    ).cards.find((card) => card.id === "menu_town");
    expect(owned?.preview).toBe("");
  });

  it("hides locked shop rows and shows the Shop chip once unlocked", () => {
    const shopCfg = normalizeDayActivities({
      activities: [
        {
          id: "stall",
          kind: "shopSession",
          label: "Stall",
          segments: ["morning"],
          exclusive: true,
          durationSegments: 1,
          nightMin: 1,
          mapSize: "none",
          shopId: "shop-itinerant",
        },
        {
          id: "ghost_stall",
          kind: "shopSession",
          label: "Ghost Stall",
          segments: ["morning"],
          exclusive: true,
          durationSegments: 1,
          nightMin: 1,
          mapSize: "none",
          shopId: "shop-missing",
        },
      ],
    });
    const locked = dayPlannerView(
      withDay({}, { flags: [] }),
      shopCfg,
      "activities",
    );
    expect(locked.cards).toEqual([]);
    const unlocked = dayPlannerView(
      withDay({}, { flags: ["quest_courier_lost"] }),
      shopCfg,
      "activities",
    );
    expect(unlocked.cards.map((c) => c.id)).toEqual(["stall"]);
    expect(unlocked.cards[0]?.chips).toBe("Shop");
  });

  it("shows a named unique chip and tonight's wave intel", () => {
    const uniqueCfg = normalizeDayActivities({
      activities: [
        {
          id: "prize",
          kind: "meta",
          label: "Prize",
          segments: ["morning"],
          exclusive: false,
          durationSegments: 0,
          nightMin: 1,
          mapSize: "none",
          rewards: [{ kind: "loot", uniqueId: "pit_laurel" }],
        },
      ],
    });
    const prize = dayPlannerView(withDay({}), uniqueCfg, "activities");
    expect(prize.cards[0]?.chips).toBe("Loot Pit laurel");
    expect(prize.intelText).toBe("");
    const intel = dayPlannerView(
      withDay({}, { permanents: ["wave_intel"] }),
      CFG,
      "activities",
      { quests: [] },
      { allies: [] },
      {
        wave: {
          rewardGold: 0,
          groups: [{ atMs: 0, enemyId: "grunt", count: 3, intervalMs: 50 }],
        },
        enemies: { grunt: { displayName: "Grunt" } },
      },
    );
    expect(intel.intelText).toBe("Tonight: 3 Grunt");
  });

  it("names the street on a defense outing card", () => {
    const cfg = normalizeDayActivities({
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
          rewards: [],
        },
        {
          id: "reverse_siege_press",
          kind: "defense",
          label: "Street press (XL)",
          segments: ["afternoon"],
          exclusive: true,
          durationSegments: 2,
          nightMin: 10,
          mapSize: "large",
          defenseMapId: "town-lantern-lane",
          defenseEncounterId: "reverse_siege_press",
          rewards: [],
        },
      ],
    });
    const view = dayPlannerView(
      withDay({ segment: "afternoon", spent: ["morning"] }, { night: 10 }),
      cfg,
      "activities",
    );
    expect(view.cards.map((card) => card.meta)).toEqual([
      "Market street · Afternoon · 2 segments",
      "Lantern lane · Afternoon · 2 segments",
    ]);
  });
});
