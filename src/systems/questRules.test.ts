import { describe, expect, it } from "vitest";
import { normalizeQuests } from "../core/data/normalizeQuests";
import { createNewSave } from "../core/save/GameState";
import type {
  DaySegment,
  SaveGame,
  SaveQuestProgress,
} from "../core/save/saveTypes";
import type { ItemInstance } from "../gear/gearTypes";
import {
  acceptQuest,
  activateStoryQuests,
  advanceActivityQuests,
  advanceQuestStep,
  applyWonNightQuestHooks,
  advanceCollectFlagQuests,
  advanceTraderWantQuests,
  canTurnInEveningQuest,
  canTurnInQuestStep,
  isQuestAvailable,
  listAvailableQuests,
  questBoard,
  tickExpirations,
  turnInEveningQuest,
  turnInQuestStep,
  type QuestBoardEntry,
} from "./questRules";

const CFG = normalizeQuests({
  quests: [
    {
      id: "q_side",
      label: "Side",
      giver: "evening_board",
      nightMin: 2,
      nightMax: 4,
      expiresAfterNights: 2,
      prerequisiteQuestIds: [],
      requiresFlags: [],
      activate: "side",
      setsFlagOnComplete: "quest_side_done",
      steps: [
        {
          id: "s1",
          kind: "completeActivity",
          activityId: "hunt",
          segments: ["morning"],
          rewards: [{ kind: "gold", amount: 10 }],
        },
        {
          id: "s2",
          kind: "eveningTurnIn",
          segments: ["evening"],
          rewards: [
            { kind: "gold", amount: 5 },
            { kind: "unlockShop", shopId: "shop-itinerant" },
          ],
        },
      ],
    },
    {
      id: "q_story",
      label: "Story",
      giver: "gallows",
      nightMin: 1,
      expiresAtNight: 10,
      prerequisiteQuestIds: [],
      requiresFlags: [],
      activate: "story",
      steps: [
        { id: "s1", kind: "collectFlag", flagId: "quest_mark", rewards: [] },
      ],
    },
    {
      id: "q_no_seg",
      label: "No Segment",
      giver: "giver",
      nightMin: 1,
      expiresAtNight: 10,
      prerequisiteQuestIds: [],
      requiresFlags: [],
      activate: "side",
      steps: [
        { id: "s1", kind: "collectFlag", flagId: "quest_mark", rewards: [] },
      ],
    },
    {
      id: "q_gated",
      label: "Gated",
      giver: "giver",
      nightMin: 1,
      expiresAtNight: 10,
      prerequisiteQuestIds: ["q_done"],
      requiresFlags: ["flag_ok"],
      activate: "side",
      steps: [
        { id: "s1", kind: "collectFlag", flagId: "quest_mark", rewards: [] },
      ],
    },
    {
      id: "q_done",
      label: "Done",
      giver: "giver",
      nightMin: 1,
      expiresAtNight: 10,
      prerequisiteQuestIds: [],
      requiresFlags: [],
      activate: "side",
      setsFlagOnComplete: "quest_done_flag",
      steps: [
        { id: "s1", kind: "collectFlag", flagId: "quest_mark", rewards: [] },
      ],
    },
    {
      id: "q_win",
      label: "Win Night",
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
          rewards: [{ kind: "gold", amount: 7 }],
        },
      ],
    },
    {
      id: "q_wait",
      label: "Wait",
      giver: "giver",
      nightMin: 1,
      expiresAtNight: 10,
      prerequisiteQuestIds: [],
      requiresFlags: [],
      activate: "side",
      steps: [
        { id: "s1", kind: "collectFlag", flagId: "quest_mark", rewards: [] },
      ],
    },
    {
      id: "q_expire_at",
      label: "Expire At",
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
    {
      id: "q_expire_after",
      label: "Expire After",
      giver: "giver",
      nightMin: 1,
      expiresAfterNights: 2,
      prerequisiteQuestIds: [],
      requiresFlags: [],
      activate: "side",
      steps: [
        { id: "s1", kind: "collectFlag", flagId: "quest_mark", rewards: [] },
      ],
    },
    {
      id: "q_deliver",
      label: "Deliver",
      giver: "giver",
      nightMin: 1,
      expiresAtNight: 10,
      prerequisiteQuestIds: [],
      requiresFlags: [],
      activate: "side",
      steps: [
        {
          id: "s_deliver",
          kind: "deliverItem",
          itemId: "unique_relic",
          rewards: [{ kind: "gold", amount: 20 }],
        },
      ],
    },
    {
      id: "q_deliver_base",
      label: "Deliver Base",
      giver: "giver",
      nightMin: 1,
      expiresAtNight: 10,
      prerequisiteQuestIds: [],
      requiresFlags: [],
      activate: "side",
      steps: [
        {
          id: "s_deliver",
          kind: "deliverItem",
          itemId: "blade",
          rewards: [{ kind: "gold", amount: 3 }],
        },
      ],
    },
    {
      id: "q_deliver_trait",
      label: "Deliver Trait",
      giver: "giver",
      nightMin: 1,
      expiresAtNight: 10,
      prerequisiteQuestIds: [],
      requiresFlags: [],
      activate: "side",
      steps: [
        {
          id: "s_deliver",
          kind: "deliverItem",
          itemId: "relic_tag",
          rewards: [{ kind: "gold", amount: 4 }],
        },
      ],
    },
    {
      id: "q_choose",
      label: "Choose Menu",
      giver: "giver",
      nightMin: 1,
      expiresAtNight: 10,
      prerequisiteQuestIds: [],
      requiresFlags: [],
      activate: "side",
      steps: [
        {
          id: "pick",
          kind: "chooseMenu",
          rewards: [{ kind: "gold", amount: 5 }],
        },
      ],
    },
  ],
});

function saveWith(
  progress: Record<string, SaveQuestProgress> = {},
  over: Partial<SaveGame> = {},
): SaveGame {
  return {
    ...createNewSave(),
    night: 2,
    gold: 100,
    day: { segment: "morning", spent: [] },
    ...over,
    quests: { progress },
  };
}

function withoutDay(save: SaveGame): SaveGame {
  const { day: _day, ...rest } = save;
  return rest;
}

function gearItem(over: Partial<ItemInstance> = {}): ItemInstance {
  return {
    uid: 1,
    baseId: "blade",
    rarity: "common",
    itemLevel: 1,
    affixes: [],
    ...over,
  };
}

function withGear(
  items: ItemInstance[],
  progress: Record<string, SaveQuestProgress>,
): SaveGame {
  return saveWith(progress, {
    gear: { items, equipped: {}, nextUid: items.length + 1 },
  });
}

function boardEntry(entries: QuestBoardEntry[], id: string): QuestBoardEntry {
  const found = entries.find((entry) => entry.quest.id === id);
  if (!found) throw new Error(`no board entry ${id}`);
  return found;
}

describe("questRules availability and board", () => {
  it("checks the night window, flags, prerequisite chain and status", () => {
    const side = CFG.quests.find((q) => q.id === "q_side")!;
    const gated = CFG.quests.find((q) => q.id === "q_gated")!;
    expect(isQuestAvailable(saveWith(), side, 2)).toBe(true);
    expect(isQuestAvailable(saveWith(), side, 1)).toBe(false);
    expect(isQuestAvailable(saveWith(), side, 5)).toBe(false);
    expect(isQuestAvailable(saveWith({}, { flags: [] }), gated, 2)).toBe(false);
    expect(
      isQuestAvailable(saveWith({}, { flags: ["flag_ok"] }), gated, 2),
    ).toBe(false);
    expect(
      isQuestAvailable(
        saveWith(
          { q_done: { status: "completed", stepIndex: 0 } },
          { flags: ["flag_ok"] },
        ),
        gated,
        2,
      ),
    ).toBe(true);
    expect(
      isQuestAvailable(
        saveWith(
          {
            q_done: { status: "active", stepIndex: 0 },
          },
          { flags: ["flag_ok"] },
        ),
        gated,
        2,
      ),
    ).toBe(false);
    expect(
      isQuestAvailable(
        saveWith({ q_side: { status: "active", stepIndex: 0 } }),
        side,
        2,
      ),
    ).toBe(false);
    expect(
      isQuestAvailable(
        saveWith({ q_side: { status: "expired", stepIndex: 0 } }),
        side,
        2,
      ),
    ).toBe(false);
    expect(
      isQuestAvailable(
        saveWith({ q_side: { status: "available", stepIndex: 0 } }),
        side,
        2,
      ),
    ).toBe(true);
  });

  it("lists available quests with an optional segment filter", () => {
    const save = saveWith(
      { q_side: { status: "active", stepIndex: 0 } },
      { night: 3 },
    );
    expect(
      listAvailableQuests(save, undefined, 3, CFG).map((q) => q.id),
    ).toEqual([
      "q_story",
      "q_no_seg",
      "q_done",
      "q_win",
      "q_wait",
      "q_expire_at",
      "q_expire_after",
      "q_deliver",
      "q_deliver_base",
      "q_deliver_trait",
      "q_choose",
    ]);
    expect(
      listAvailableQuests(save, "morning", 3, CFG).map((q) => q.id),
    ).not.toContain("q_side");
    expect(
      listAvailableQuests(save, "morning", 3, CFG).map((q) => q.id),
    ).toContain("q_no_seg");
    expect(
      listAvailableQuests(
        saveWith({}, { night: 2, flags: ["flag_ok"] }),
        "morning",
        2,
        CFG,
      ).map((q) => q.id),
    ).toContain("q_side");
    expect(
      listAvailableQuests(
        saveWith({}, { night: 2, flags: ["flag_ok"] }),
        "evening",
        2,
        CFG,
      ).map((q) => q.id),
    ).not.toContain("q_side");
  });

  it("builds the board with available and active entries, hiding closed ones", () => {
    const entries = questBoard(
      saveWith(
        {
          q_side: { status: "active", stepIndex: 1 },
          q_no_seg: { status: "available", stepIndex: 0 },
          q_done: { status: "completed", stepIndex: 0 },
          q_story: { status: "expired", stepIndex: 0 },
        },
        { night: 3 },
      ),
      3,
      CFG,
    );
    expect(boardEntry(entries, "q_side")).toMatchObject({
      status: "active",
      stepIndex: 1,
      step: { id: "s2", kind: "eveningTurnIn" },
    });
    expect(boardEntry(entries, "q_no_seg")).toMatchObject({
      status: "available",
      stepIndex: 0,
      step: { id: "s1" },
    });
    expect(entries.map((entry) => entry.quest.id)).not.toContain("q_done");
    expect(entries.map((entry) => entry.quest.id)).not.toContain("q_story");
    expect(
      questBoard(saveWith({}, { night: 5 }), 5, CFG).map((e) => e.quest.id),
    ).not.toContain("q_side");
    expect(
      questBoard(
        saveWith(
          { q_side: { status: "active", stepIndex: 1, startedNight: 4 } },
          { night: 5 },
        ),
        5,
        CFG,
      ).map((e) => e.quest.id),
    ).toContain("q_side");
  });
});

describe("questRules accept and advance", () => {
  it("accepts an available quest once and ignores unknown or closed quests", () => {
    const accepted = acceptQuest(saveWith(), "q_side", CFG);
    expect(accepted.quests?.progress.q_side).toEqual({
      status: "active",
      stepIndex: 0,
      startedNight: 2,
    });
    const blank = saveWith();
    expect(acceptQuest(blank, "q_missing", CFG)).toBe(blank);
    const unavailable = saveWith({
      q_side: { status: "completed", stepIndex: 1 },
    });
    expect(acceptQuest(unavailable, "q_side", CFG)).toBe(unavailable);
  });

  it("advances steps, pays rewards, and completes with the completion flag", () => {
    const start = saveWith({
      q_side: { status: "active", stepIndex: 0, startedNight: 2 },
    });
    const mid = advanceQuestStep(start, "q_side", CFG);
    expect(mid.gold).toBe(110);
    expect(mid.quests?.progress.q_side).toEqual({
      status: "active",
      stepIndex: 1,
      startedNight: 2,
    });
    const atEvening = {
      ...mid,
      day: { segment: "evening" as const, spent: [] },
    };
    const done = advanceQuestStep(atEvening, "q_side", CFG);
    expect(done.gold).toBe(115);
    expect(done.flags).toContain("quest_side_done");
    expect(done.quests?.progress.q_side).toEqual({
      status: "completed",
      stepIndex: 2,
      startedNight: 2,
    });

    const flagged = advanceQuestStep(
      saveWith(
        { q_done: { status: "active", stepIndex: 0 } },
        { flags: ["quest_mark"] },
      ),
      "q_done",
      CFG,
    );
    expect(flagged.flags).toContain("quest_done_flag");
    const repeat = advanceQuestStep(flagged, "q_done", CFG);
    expect(repeat).toBe(flagged);

    const noFlag = advanceQuestStep(
      saveWith({ q_no_seg: { status: "active", stepIndex: 0 } }),
      "q_no_seg",
      CFG,
    );
    expect(noFlag.quests?.progress.q_no_seg?.status).toBe("active");
    const marked = advanceQuestStep(
      saveWith(
        { q_no_seg: { status: "active", stepIndex: 0 } },
        { flags: ["quest_mark"] },
      ),
      "q_no_seg",
      CFG,
    );
    expect(marked.quests?.progress.q_no_seg?.status).toBe("completed");

    const inactive = saveWith({ q_side: { status: "expired", stepIndex: 0 } });
    expect(advanceQuestStep(inactive, "q_side", CFG)).toBe(inactive);
    const blank = saveWith();
    expect(advanceQuestStep(blank, "q_missing", CFG)).toBe(blank);
    expect(advanceQuestStep(blank, "q_side", CFG)).toBe(blank);
  });

  it("advances deliverItem only when a matching bag item exists and removes it", () => {
    const deliver = {
      q_deliver: {
        status: "active" as const,
        stepIndex: 0,
        startedNight: 2,
      },
    };
    const empty = saveWith(deliver);
    expect(advanceQuestStep(empty, "q_deliver", CFG)).toBe(empty);

    const noTraits = withGear([gearItem()], deliver);
    expect(advanceQuestStep(noTraits, "q_deliver", CFG)).toBe(noTraits);
    const wrongTrait = withGear([gearItem({ traits: ["other"] })], deliver);
    expect(advanceQuestStep(wrongTrait, "q_deliver", CFG)).toBe(wrongTrait);

    const unique = withGear(
      [gearItem({ uniqueId: "unique_relic", traits: ["other"] })],
      deliver,
    );
    const done = advanceQuestStep(unique, "q_deliver", CFG);
    expect(done.gold).toBe(120);
    expect(done.gear.items).toHaveLength(0);
    expect(done.quests?.progress.q_deliver).toMatchObject({
      status: "completed",
      stepIndex: 1,
    });

    const base = withGear([gearItem({ uid: 2 })], {
      q_deliver_base: { status: "active", stepIndex: 0, startedNight: 2 },
    });
    const baseDone = advanceQuestStep(base, "q_deliver_base", CFG);
    expect(baseDone.gold).toBe(103);
    expect(baseDone.gear.items).toHaveLength(0);

    const trait = withGear([gearItem({ traits: ["relic_tag"] })], {
      q_deliver_trait: { status: "active", stepIndex: 0, startedNight: 2 },
    });
    const traitDone = advanceQuestStep(trait, "q_deliver_trait", CFG);
    expect(traitDone.gold).toBe(104);
    expect(traitDone.gear.items).toHaveLength(0);

    const noItemIdCfg = {
      quests: [
        {
          ...CFG.quests.find((q) => q.id === "q_deliver")!,
          steps: [{ id: "s1", kind: "deliverItem" as const, rewards: [] }],
        },
      ],
    };
    const missing = saveWith(deliver);
    expect(advanceQuestStep(missing, "q_deliver", noItemIdCfg)).toBe(missing);
  });

  it("advances chooseMenu only after a menu choice is recorded", () => {
    const active = {
      q_choose: {
        status: "active" as const,
        stepIndex: 0,
        startedNight: 2,
      },
    };
    const noChoice = saveWith(active);
    expect(advanceQuestStep(noChoice, "q_choose", CFG)).toBe(noChoice);
    const otherChoice = saveWith({
      q_choose: { ...active.q_choose, choices: { other: "x" } },
    });
    expect(advanceQuestStep(otherChoice, "q_choose", CFG)).toBe(otherChoice);

    const chosen = saveWith({
      q_choose: { ...active.q_choose, choices: { pick: "left" } },
    });
    const next = advanceQuestStep(chosen, "q_choose", CFG);
    expect(next.gold).toBe(105);
    expect(next.quests?.progress.q_choose).toEqual({
      status: "completed",
      stepIndex: 1,
      startedNight: 2,
      choices: { pick: "left" },
    });
  });

  it("enforces the evening segment inside advanceQuestStep", () => {
    const morning = saveWith(
      { q_side: { status: "active", stepIndex: 1, startedNight: 2 } },
      { day: { segment: "morning", spent: [] } },
    );
    expect(advanceQuestStep(morning, "q_side", CFG)).toBe(morning);
    const noDay = withoutDay(
      saveWith({ q_side: { status: "active", stepIndex: 1, startedNight: 2 } }),
    );
    expect(advanceQuestStep(noDay, "q_side", CFG)).toBe(noDay);

    const evening = saveWith(
      { q_side: { status: "active", stepIndex: 1, startedNight: 2 } },
      { day: { segment: "evening", spent: [] } },
    );
    const next = advanceQuestStep(evening, "q_side", CFG);
    expect(next.gold).toBe(105);
    expect(next.quests?.progress.q_side?.status).toBe("completed");
  });

  it("turns in only an active evening turn-in step in the evening", () => {
    const active = saveWith(
      { q_side: { status: "active", stepIndex: 1, startedNight: 2 } },
      { day: { segment: "evening", spent: [] } },
    );
    expect(canTurnInEveningQuest(active, "q_side", CFG)).toBe(true);
    expect(
      canTurnInEveningQuest(
        saveWith(
          { q_side: { status: "active", stepIndex: 1, startedNight: 2 } },
          { day: { segment: "morning", spent: [] } },
        ),
        "q_side",
        CFG,
      ),
    ).toBe(false);
    expect(canTurnInEveningQuest(withoutDay(active), "q_side", CFG)).toBe(
      false,
    );
    expect(canTurnInEveningQuest(active, "q_missing", CFG)).toBe(false);
    expect(
      canTurnInEveningQuest(
        saveWith(
          { q_side: { status: "active", stepIndex: 0, startedNight: 2 } },
          { day: { segment: "evening", spent: [] } },
        ),
        "q_side",
        CFG,
      ),
    ).toBe(false);
    expect(
      canTurnInEveningQuest(
        saveWith({ q_side: { status: "completed", stepIndex: 1 } }),
        "q_side",
        CFG,
      ),
    ).toBe(false);

    const turnedIn = turnInEveningQuest(active, "q_side", CFG);
    expect(turnedIn.gold).toBe(105);
    expect(turnedIn.shops.unlockedShopIds).toEqual(["shop-itinerant"]);
    expect(turnedIn.quests?.progress.q_side?.status).toBe("completed");
    expect(turnedIn.flags).toContain("quest_side_done");
    const unchanged = turnInEveningQuest(
      saveWith(
        { q_side: { status: "active", stepIndex: 1, startedNight: 2 } },
        { day: { segment: "morning", spent: [] } },
      ),
      "q_side",
      CFG,
    );
    expect(unchanged.day?.segment).toBe("morning");
  });

  it("advances every active quest step that matches a completed activity", () => {
    const save = saveWith({
      q_side: { status: "active", stepIndex: 0, startedNight: 2 },
      q_wait: { status: "active", stepIndex: 0, startedNight: 2 },
      q_done: { status: "completed", stepIndex: 0 },
    });
    const next = advanceActivityQuests(save, "hunt", CFG);
    expect(next.quests?.progress.q_side).toMatchObject({
      status: "active",
      stepIndex: 1,
    });
    expect(next.quests?.progress.q_wait).toEqual({
      status: "active",
      stepIndex: 0,
      startedNight: 2,
    });
    expect(next.gold).toBe(110);
    expect(advanceActivityQuests(save, "other", CFG)).toBe(save);
    const waiting = saveWith({ q_wait: { status: "active", stepIndex: 0 } });
    expect(advanceActivityQuests(waiting, "hunt", CFG)).toBe(waiting);
  });
});

describe("questRules expiration, story and won-night hooks", () => {
  it("expires overdue quests at or after their deadline", () => {
    const expiredAt = saveWith(
      {
        q_expire_at: { status: "active", stepIndex: 0 },
        q_wait: { status: "active", stepIndex: 0 },
        q_done: { status: "completed", stepIndex: 0 },
      },
      { night: 5 },
    );
    const nextAt = tickExpirations(expiredAt, CFG);
    expect(nextAt.quests?.progress.q_expire_at?.status).toBe("expired");
    expect(nextAt.quests?.progress.q_wait?.status).toBe("active");

    const notYet = saveWith(
      { q_expire_at: { status: "active", stepIndex: 0 } },
      { night: 4 },
    );
    expect(tickExpirations(notYet, CFG)).toBe(notYet);

    const after = saveWith(
      {
        q_expire_after: {
          status: "active",
          stepIndex: 0,
          startedNight: 3,
        },
      },
      { night: 5 },
    );
    expect(
      tickExpirations(after, CFG).quests?.progress.q_expire_after?.status,
    ).toBe("expired");
    const afterNotYet = saveWith(
      {
        q_expire_after: {
          status: "active",
          stepIndex: 0,
          startedNight: 4,
        },
      },
      { night: 5 },
    );
    expect(tickExpirations(afterNotYet, CFG)).toBe(afterNotYet);
    const noStart = saveWith(
      { q_expire_after: { status: "active", stepIndex: 0 } },
      { night: 99 },
    );
    expect(tickExpirations(noStart, CFG)).toBe(noStart);
  });

  it("activates story quests only when a calendar day exists", () => {
    const noDay = withoutDay(saveWith());
    expect(activateStoryQuests(noDay, CFG)).toBe(noDay);
    const save = saveWith(
      { q_side: { status: "active", stepIndex: 1 } },
      { night: 3 },
    );
    const next = activateStoryQuests(save, CFG);
    expect(next.quests?.progress.q_story).toEqual({
      status: "active",
      stepIndex: 0,
      startedNight: 3,
    });
    expect(next.quests?.progress.q_side?.status).toBe("active");
    expect(next.quests?.progress.q_done).toBeUndefined();
    const noStory = activateStoryQuests(saveWith({}, { night: 3 }), {
      quests: CFG.quests.filter((q) => q.activate === "side"),
    });
    expect(noStory.quests?.progress.q_story).toBeUndefined();
  });

  it("expires first, then advances active winNight steps on a won night", () => {
    const save = saveWith(
      {
        q_win: { status: "active", stepIndex: 0, startedNight: 2 },
        q_wait: { status: "active", stepIndex: 0, startedNight: 2 },
        q_expire_at: { status: "active", stepIndex: 0, startedNight: 1 },
      },
      { night: 5 },
    );
    const next = applyWonNightQuestHooks(save, CFG);
    expect(next.quests?.progress.q_expire_at?.status).toBe("expired");
    expect(next.quests?.progress.q_wait?.status).toBe("active");
    expect(next.quests?.progress.q_win).toMatchObject({
      status: "completed",
      stepIndex: 1,
    });
    expect(next.gold).toBe(107);

    const quiet = saveWith({ q_wait: { status: "active", stepIndex: 0 } });
    expect(applyWonNightQuestHooks(quiet, CFG)).toBe(quiet);
  });
});

describe("quest_courier_lost (WP15)", () => {
  const COURIER = normalizeQuests({
    quests: [
      {
        id: "quest_courier_lost",
        label: "The lost courier",
        giver: "town_market_stall",
        nightMin: 4,
        nightMax: 12,
        expiresAfterNights: 4,
        prerequisiteQuestIds: [],
        requiresFlags: [],
        activate: "side",
        setsFlagOnComplete: "quest_courier_rescued",
        steps: [
          {
            id: "search",
            kind: "completeActivity",
            activityId: "mist_hunt",
            segments: ["morning", "afternoon"],
            rewards: [],
          },
          {
            id: "report",
            kind: "eveningTurnIn",
            segments: ["evening"],
            rewards: [
              { kind: "gold", amount: 90 },
              { kind: "unlockShop", shopId: "shop-itinerant" },
            ],
          },
        ],
      },
    ],
  });

  it("accepts, advances on mist_hunt, and turns in with shop unlock", () => {
    const save = saveWith(
      {},
      { night: 6, gold: 0, day: { segment: "morning", spent: [] } },
    );
    expect(isQuestAvailable(save, COURIER.quests[0]!, 6)).toBe(true);
    const active = acceptQuest(save, "quest_courier_lost", COURIER);
    expect(active.quests?.progress.quest_courier_lost?.status).toBe("active");

    const hunted = advanceActivityQuests(active, "mist_hunt", COURIER);
    expect(hunted.quests?.progress.quest_courier_lost).toMatchObject({
      status: "active",
      stepIndex: 1,
    });

    const evening = {
      ...hunted,
      day: {
        segment: "evening" as DaySegment,
        spent: ["morning"] as DaySegment[],
      },
    };
    expect(canTurnInEveningQuest(evening, "quest_courier_lost", COURIER)).toBe(
      true,
    );
    const done = turnInEveningQuest(evening, "quest_courier_lost", COURIER);
    expect(done.gold).toBe(90);
    expect(done.shops.unlockedShopIds).toEqual(["shop-itinerant"]);
    expect(done.flags).toContain("quest_courier_rescued");
    expect(done.quests?.progress.quest_courier_lost?.status).toBe("completed");
  });
});

describe("questRules deliveries and hooks", () => {
  const DELIVER = normalizeQuests({
    quests: [
      {
        id: "q_stone",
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
            qty: 3,
            rewards: [{ kind: "gold", amount: 5 }],
          },
        ],
      },
      {
        id: "q_want",
        label: "Want",
        giver: "town_market_stall",
        nightMin: 1,
        expiresAtNight: 10,
        prerequisiteQuestIds: [],
        requiresFlags: [],
        activate: "side",
        steps: [{ id: "want", kind: "traderWant", rewards: [] }],
      },
      {
        id: "q_flag",
        label: "Flag",
        giver: "evening_board",
        nightMin: 1,
        expiresAtNight: 10,
        prerequisiteQuestIds: [],
        requiresFlags: [],
        activate: "side",
        steps: [
          {
            id: "mark",
            kind: "collectFlag",
            flagId: "activity_hive_burned",
            rewards: [],
          },
        ],
      },
    ],
  });

  it("turns in a material delivery and spends the stack", () => {
    const active = saveWith(
      { q_stone: { status: "active", stepIndex: 0, startedNight: 2 } },
      { materials: { stone: 2 } },
    );
    expect(turnInQuestStep(active, "q_stone", DELIVER)).toBe(active);
    const noStacks = saveWith({
      q_stone: { status: "active", stepIndex: 0, startedNight: 2 },
    });
    expect(turnInQuestStep(noStacks, "q_stone", DELIVER)).toBe(noStacks);
    const ready = saveWith(
      { q_stone: { status: "active", stepIndex: 0, startedNight: 2 } },
      { materials: { stone: 4 } },
    );
    expect(canTurnInQuestStep(ready, "q_stone", DELIVER)).toBe(true);
    const done = turnInQuestStep(ready, "q_stone", DELIVER);
    expect(done.materials?.stone).toBe(1);
    expect(done.gold).toBe(105);
    expect(done.quests?.progress.q_stone?.status).toBe("completed");
  });

  it("holds a delivery until its authored segment", () => {
    const gated = normalizeQuests({
      quests: [
        {
          ...DELIVER.quests.find((quest) => quest.id === "q_stone")!,
          steps: [
            {
              id: "hand",
              kind: "deliverMaterial",
              materialId: "stone",
              qty: 3,
              segments: ["afternoon", "evening"],
              rewards: [],
            },
          ],
        },
      ],
    });
    const morning = saveWith(
      { q_stone: { status: "active", stepIndex: 0, startedNight: 2 } },
      { materials: { stone: 4 } },
    );
    expect(canTurnInQuestStep(morning, "q_stone", gated)).toBe(false);
    expect(turnInQuestStep(morning, "q_stone", gated)).toBe(morning);
    const evening = {
      ...morning,
      day: { segment: "evening" as DaySegment, spent: [] },
    };
    expect(canTurnInQuestStep(evening, "q_stone", gated)).toBe(true);
    const noDay = withoutDay(evening);
    expect(canTurnInQuestStep(noDay, "q_stone", gated)).toBe(false);
  });

  it("advances a trader want only after a request is recorded", () => {
    const active = saveWith({
      q_want: { status: "active", stepIndex: 0, startedNight: 2 },
    });
    expect(advanceQuestStep(active, "q_want", DELIVER)).toBe(active);
    const done = advanceTraderWantQuests(active, DELIVER);
    expect(done.quests?.progress.q_want?.status).toBe("completed");
    expect(
      advanceTraderWantQuests(saveWith(), DELIVER).quests?.progress,
    ).toEqual({});
  });

  it("advances a collectFlag step once the flag is set", () => {
    const active = saveWith({
      q_flag: { status: "active", stepIndex: 0, startedNight: 2 },
    });
    expect(advanceCollectFlagQuests(active, DELIVER)).toBe(active);
    const marked = { ...active, flags: ["activity_hive_burned"] };
    const done = advanceCollectFlagQuests(marked, DELIVER);
    expect(done.quests?.progress.q_flag?.status).toBe("completed");
  });

  it("refuses a board turn-in for a missing, inactive, or non-board step", () => {
    const active = saveWith({
      q_want: { status: "active", stepIndex: 0, startedNight: 2 },
    });
    expect(canTurnInQuestStep(active, "q_missing", DELIVER)).toBe(false);
    expect(canTurnInQuestStep(saveWith(), "q_want", DELIVER)).toBe(false);
    expect(canTurnInQuestStep(active, "q_want", DELIVER)).toBe(false);
    expect(turnInQuestStep(active, "q_want", DELIVER)).toBe(active);
  });

  it("leaves a filled request alone when the active step is not a trader want", () => {
    const active = saveWith({
      q_stone: { status: "active", stepIndex: 0, startedNight: 2 },
    });
    expect(advanceTraderWantQuests(active, DELIVER)).toBe(active);
  });

  it("refuses a material step that is missing its stack fields", () => {
    const broken = {
      quests: [
        {
          ...DELIVER.quests.find((quest) => quest.id === "q_stone")!,
          steps: [
            {
              id: "hand",
              kind: "deliverMaterial" as const,
              rewards: [],
            },
          ],
        },
      ],
    };
    const active = saveWith(
      { q_stone: { status: "active", stepIndex: 0, startedNight: 2 } },
      { materials: { stone: 4 } },
    );
    expect(advanceQuestStep(active, "q_stone", broken)).toBe(active);
    const noQty = {
      quests: [
        {
          ...broken.quests[0]!,
          steps: [
            {
              id: "hand",
              kind: "deliverMaterial" as const,
              materialId: "stone",
              rewards: [],
            },
          ],
        },
      ],
    };
    expect(advanceQuestStep(active, "q_stone", noQty)).toBe(active);
    const short = saveWith(
      { q_stone: { status: "active", stepIndex: 0, startedNight: 2 } },
      { materials: { stone: 1 } },
    );
    const readyCfg = {
      quests: [
        {
          ...DELIVER.quests.find((quest) => quest.id === "q_stone")!,
        },
      ],
    };
    expect(advanceQuestStep(short, "q_stone", readyCfg)).toBe(short);
  });

  it("refuses a collectFlag step that has no flag id", () => {
    const broken = {
      quests: [
        {
          ...DELIVER.quests.find((quest) => quest.id === "q_flag")!,
          steps: [{ id: "mark", kind: "collectFlag" as const, rewards: [] }],
        },
      ],
    };
    const active = saveWith(
      { q_flag: { status: "active", stepIndex: 0, startedNight: 2 } },
      { flags: ["activity_hive_burned"] },
    );
    expect(advanceQuestStep(active, "q_flag", broken)).toBe(active);
  });
});
