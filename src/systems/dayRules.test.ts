import { describe, expect, it } from "vitest";
import {
  normalizeDayActivities,
  type DayActivitiesConfig,
} from "../core/data/normalizeDayActivities";
import { normalizeDayShops } from "../core/data/normalizeDayShops";
import { normalizeQuests } from "../core/data/normalizeQuests";
import { createNewSave } from "../core/save/GameState";
import {
  panelCatalog,
  panelConsumables,
  panelLoot,
} from "../test/gearPanelFixture";
import type { SaveDay, SaveGame } from "../core/save/saveTypes";
import {
  DAY_SEGMENT_ORDER,
  abandonRun,
  canStartActivity,
  commitActivity,
} from "./dayRules";

const DAY_SHOPS = normalizeDayShops({
  shops: [
    {
      id: "shop-test",
      unlock: "test_unlock",
      segments: ["morning"],
      priceMulPct: 100,
      stock: [{ kind: "item", baseId: "copper_ring", qty: 1 }],
    },
  ],
});

const SHOP_CTX = {
  catalog: panelCatalog,
  consumables: panelConsumables,
  loot: panelLoot,
};

const SHOP_CFG = normalizeDayActivities({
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
      shopId: "shop-test",
    },
    {
      id: "stall_default",
      kind: "shopSession",
      label: "Default Stall",
      segments: ["morning"],
      exclusive: true,
      durationSegments: 1,
      nightMin: 1,
      mapSize: "none",
      shopId: "shop-itinerant",
    },
  ],
});

const CFG = normalizeDayActivities({
  activities: [
    {
      id: "blessing",
      kind: "menu",
      label: "Blessing",
      segments: ["morning"],
      exclusive: true,
      durationSegments: 1,
      nightMin: 1,
      mapSize: "none",
      cooldownNights: 2,
      setsFlagOnComplete: "blessed",
      rewards: [{ kind: "gold", amount: 10 }],
    },
    {
      id: "rumor",
      kind: "meta",
      label: "Rumor",
      segments: ["morning", "afternoon", "evening"],
      exclusive: false,
      durationSegments: 0,
      nightMin: 1,
      mapSize: "none",
      flags: { requiresAll: ["a"], requiresAny: ["b", "c"] },
    },
    {
      id: "gated_all",
      kind: "meta",
      label: "Gated All",
      segments: ["morning"],
      exclusive: false,
      durationSegments: 0,
      nightMin: 1,
      mapSize: "none",
      flags: { requiresAll: ["missing"] },
    },
    {
      id: "gated_any",
      kind: "meta",
      label: "Gated Any",
      segments: ["morning"],
      exclusive: false,
      durationSegments: 0,
      nightMin: 1,
      mapSize: "none",
      flags: { requiresAny: ["missing"] },
    },
    {
      id: "briefing",
      kind: "menu",
      label: "Briefing",
      segments: ["morning"],
      exclusive: false,
      durationSegments: 0,
      nightMin: 1,
      mapSize: "none",
      rewards: [{ kind: "allySpawnLane", lane: "north" }],
    },
    {
      id: "empty_any",
      kind: "meta",
      label: "Empty Any",
      segments: ["morning"],
      exclusive: false,
      durationSegments: 0,
      nightMin: 1,
      mapSize: "none",
      flags: { requiresAny: [] },
    },
    {
      id: "area_gated",
      kind: "meta",
      label: "Area Gated",
      segments: ["morning"],
      exclusive: false,
      durationSegments: 0,
      nightMin: 1,
      mapSize: "none",
      requiresAreaId: "west_debt_road",
    },
    {
      id: "blacksmith_rush_order",
      kind: "menu",
      label: "Rush Order",
      segments: ["morning"],
      exclusive: false,
      durationSegments: 0,
      nightMin: 1,
      mapSize: "none",
      rewards: [{ kind: "flag", flagId: "blacksmith_masterwork_reroll" }],
    },
    {
      id: "two",
      kind: "meta",
      label: "Two",
      segments: ["morning", "afternoon"],
      exclusive: false,
      durationSegments: 2,
      nightMin: 1,
      mapSize: "none",
    },
    {
      id: "whole",
      kind: "adventure",
      label: "Whole Day",
      segments: ["morning"],
      exclusive: false,
      durationSegments: 3,
      nightMin: 1,
      mapSize: "large",
      adventureMapId: "map-whole",
      setsFlagOnComplete: "whole_done",
      rewards: [{ kind: "gold", amount: 50 }],
    },
    {
      id: "hunt",
      kind: "adventure",
      label: "Hunt",
      segments: ["morning", "afternoon"],
      exclusive: false,
      durationSegments: 1,
      nightMin: 1,
      mapSize: "small",
      routeId: "route_road",
      cooldownNights: 1,
      setsFlagOnComplete: "hunt_done",
      rewards: [{ kind: "gold", amount: 99 }],
    },
    {
      id: "raid",
      kind: "defense",
      label: "Raid",
      segments: ["afternoon"],
      exclusive: true,
      durationSegments: 2,
      nightMin: 1,
      mapSize: "medium",
      defenseMapId: "town-market-street",
      defenseEncounterId: "reverse_siege_raid",
      cooldownNights: 2,
      rewards: [{ kind: "gold", amount: 40 }],
    },
    {
      id: "late",
      kind: "menu",
      label: "Late",
      segments: ["morning"],
      exclusive: true,
      durationSegments: 1,
      nightMin: 3,
      nightMax: 4,
      mapSize: "none",
    },
    {
      id: "evening_only",
      kind: "meta",
      label: "Evening",
      segments: ["evening"],
      exclusive: true,
      durationSegments: 1,
      nightMin: 1,
      mapSize: "none",
    },
    {
      id: "permanent_row",
      kind: "menu",
      label: "Permanent",
      segments: ["morning"],
      exclusive: true,
      durationSegments: 1,
      nightMin: 1,
      mapSize: "none",
      rewards: [{ kind: "permanentUpgrade", upgradeId: "relic_slot" }],
    },
  ],
});

function withDay(
  day: Partial<SaveDay>,
  over: Partial<SaveGame> = {},
): SaveGame {
  return {
    ...createNewSave(),
    night: 2,
    gold: 100,
    ...over,
    day: { segment: "morning", spent: [], ...day },
  };
}

describe("canStartActivity", () => {
  it("blocks an unknown activity and a save with no calendar day", () => {
    const missing = canStartActivity(withDay({}), "nope", CFG);
    expect(missing).toMatchObject({
      ok: false,
      reason: "unknown",
      message: "Unknown activity.",
    });
    const noDay = canStartActivity(createNewSave(), "rumor", CFG);
    expect(noDay).toMatchObject({
      ok: false,
      reason: "no-day",
      message: "The day planner opens after your first won night.",
    });
  });

  it("checks the inclusive night window", () => {
    expect(
      canStartActivity(withDay({}, { night: 2 }), "late", CFG),
    ).toMatchObject({
      ok: false,
      reason: "locked-night",
      message: "Opens night 3.",
    });
    expect(canStartActivity(withDay({}, { night: 3 }), "late", CFG).ok).toBe(
      true,
    );
    expect(canStartActivity(withDay({}, { night: 4 }), "late", CFG).ok).toBe(
      true,
    );
    expect(
      canStartActivity(withDay({}, { night: 5 }), "late", CFG),
    ).toMatchObject({
      ok: false,
      reason: "ended-night",
      message: "Ended after night 4.",
    });
  });

  it("blocks a spawn-lane briefing until a companion is active", () => {
    expect(canStartActivity(withDay({}), "briefing", CFG)).toMatchObject({
      ok: false,
      reason: "flags",
      message: "Needs an active companion.",
    });
    expect(
      canStartActivity(
        withDay({}, { allies: [{ allyId: "militia-captain", nightsLeft: 1 }] }),
        "briefing",
        CFG,
      ).ok,
    ).toBe(true);
  });

  it("blocks a blacksmith rush order until the forge has stock", () => {
    expect(
      canStartActivity(withDay({}), "blacksmith_rush_order", CFG),
    ).toMatchObject({
      ok: false,
      reason: "flags",
      message: "Upgrade the blacksmith first.",
    });
    expect(
      canStartActivity(
        withDay({}, { buildings: { blacksmith: 1 } }),
        "blacksmith_rush_order",
        CFG,
      ).ok,
    ).toBe(true);
  });

  it("checks flag gates", () => {
    expect(
      canStartActivity(withDay({}, { flags: [] }), "rumor", CFG),
    ).toMatchObject({ ok: false, reason: "flags", message: "Locked for now." });
    expect(
      canStartActivity(withDay({}, { flags: ["a"] }), "rumor", CFG),
    ).toMatchObject({ ok: false, reason: "flags" });
    expect(
      canStartActivity(withDay({}, { flags: ["a", "b"] }), "rumor", CFG).ok,
    ).toBe(true);
    expect(
      canStartActivity(withDay({}, { flags: ["a", "c"] }), "rumor", CFG).ok,
    ).toBe(true);
    expect(
      canStartActivity(withDay({}, { flags: ["a", "b"] }), "gated_all", CFG),
    ).toMatchObject({ ok: false, reason: "flags" });
    expect(
      canStartActivity(withDay({}, { flags: ["missing"] }), "gated_all", CFG)
        .ok,
    ).toBe(true);
    expect(
      canStartActivity(withDay({}, { flags: [] }), "gated_any", CFG),
    ).toMatchObject({ ok: false, reason: "flags" });
    expect(
      canStartActivity(withDay({}, { flags: ["missing"] }), "gated_any", CFG)
        .ok,
    ).toBe(true);
    expect(
      canStartActivity(withDay({}, { flags: [] }), "empty_any", CFG).ok,
    ).toBe(true);
  });

  it("checks area gates against unlocked area ids", () => {
    expect(canStartActivity(withDay({}), "area_gated", CFG)).toMatchObject({
      ok: false,
      reason: "area",
      message: "Explore this area first.",
    });
    expect(
      canStartActivity(
        withDay({}, { adventure: { unlockedAreaIds: ["mist_meadow"] } }),
        "area_gated",
        CFG,
      ),
    ).toMatchObject({ ok: false, reason: "area" });
    expect(
      canStartActivity(
        withDay({}, { adventure: { unlockedAreaIds: ["west_debt_road"] } }),
        "area_gated",
        CFG,
      ).ok,
    ).toBe(true);
  });

  it("checks the start segment and whether that segment is spent", () => {
    expect(
      canStartActivity(withDay({ segment: "afternoon" }), "evening_only", CFG),
    ).toMatchObject({
      ok: false,
      reason: "segment",
      message: "Only in the evening.",
    });
    expect(
      canStartActivity(withDay({ segment: "evening" }), "two", CFG),
    ).toMatchObject({
      ok: false,
      reason: "segment",
      message: "Only in the morning or afternoon.",
    });
    expect(
      canStartActivity(
        withDay({ segment: "evening", spent: ["evening"] }),
        "evening_only",
        CFG,
      ),
    ).toMatchObject({
      ok: false,
      reason: "segment-spent",
      message: "That time is spent.",
    });
  });

  it("checks that enough unspent time is left", () => {
    expect(
      canStartActivity(
        withDay({ spent: ["afternoon", "evening"] }),
        "two",
        CFG,
      ),
    ).toMatchObject({
      ok: false,
      reason: "not-enough-time",
      message: "Not enough time left today.",
    });
    expect(
      canStartActivity(withDay({ spent: ["afternoon"] }), "whole", CFG).ok,
    ).toBe(true);
  });

  it("checks the cooldown clock", () => {
    expect(
      canStartActivity(
        withDay({ activityCooldownAnchor: { blessing: 5 } }, { night: 5 }),
        "blessing",
        CFG,
      ),
    ).toMatchObject({
      ok: false,
      reason: "cooldown",
      message: "Available in 2 nights.",
    });
    expect(
      canStartActivity(
        withDay({ activityCooldownAnchor: { blessing: 5 } }, { night: 6 }),
        "blessing",
        CFG,
      ),
    ).toMatchObject({
      ok: false,
      reason: "cooldown",
      message: "Available in 1 night.",
    });
    expect(
      canStartActivity(
        withDay({ activityCooldownAnchor: { blessing: 1 } }, { night: 3 }),
        "blessing",
        CFG,
      ).ok,
    ).toBe(true);
    expect(canStartActivity(withDay({}), "blessing", CFG).ok).toBe(true);
  });

  it("refuses a whole-day row outside the morning even if its config lists another segment", () => {
    const whole = CFG.activities.find((activity) => activity.id === "whole")!;
    const loose: DayActivitiesConfig = {
      activities: [{ ...whole, segments: ["morning", "afternoon"] }],
    };
    expect(
      canStartActivity(withDay({ segment: "afternoon" }), "whole", loose),
    ).toMatchObject({
      ok: false,
      reason: "segment",
      message: "A whole-day activity starts in the morning.",
    });
  });

  it("orders the segments morning, afternoon, evening", () => {
    expect(DAY_SEGMENT_ORDER).toEqual(["morning", "afternoon", "evening"]);
  });
});

describe("commitActivity", () => {
  it("refuses a blocked activity and returns the reason", () => {
    const save = createNewSave();
    expect(commitActivity(save, "rumor", CFG)).toEqual({
      ok: false,
      reason: "no-day",
      message: "The day planner opens after your first won night.",
    });
  });

  it("charges one morning segment, snapshots the day, starts cooldown and pays out", () => {
    const save = withDay({}, { night: 2, gold: 100 });
    const r = commitActivity(save, "blessing", CFG);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.message).toBe("Blessing — Time spent.");
    expect(r.def.id).toBe("blessing");
    expect(r.save.gold).toBe(110);
    expect(r.save.flags).toContain("blessed");
    expect(r.save.day).toEqual({
      segment: "afternoon",
      spent: ["morning"],
      beforeCommit: { segment: "morning", spent: [] },
      activityCooldownAnchor: { blessing: 2 },
    });
    expect(r.save.day?.activeRun).toBeUndefined();
  });

  it("keeps existing cooldown anchors when a new one starts", () => {
    const save = withDay({ activityCooldownAnchor: { other: 1 } });
    const r = commitActivity(save, "blessing", CFG);
    expect(r.ok && r.save.day?.activityCooldownAnchor).toEqual({
      other: 1,
      blessing: 2,
    });
  });

  it("does not snapshot or spend time for an instant activity", () => {
    const save = withDay({}, { night: 2, flags: ["a", "b"] });
    const r = commitActivity(save, "rumor", CFG);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.message).toBe("Rumor — Done.");
    expect(r.save.day).toEqual({ segment: "morning", spent: [] });
  });

  it("keeps an existing activeRun and menu picks on a non-adventure commit", () => {
    const save = withDay(
      {
        lastMenuChoices: { well: "drink" },
        activeRun: { activityId: "hunt", routeLeg: 1 },
      },
      { night: 2, flags: ["a", "b"] },
    );
    const r = commitActivity(save, "rumor", CFG);
    expect(r.ok && r.save.day).toEqual({
      segment: "morning",
      spent: [],
      activeRun: { activityId: "hunt", routeLeg: 1 },
      lastMenuChoices: { well: "drink" },
    });
  });

  it("spends two segments from morning and leaves the evening current", () => {
    const r = commitActivity(withDay({}), "two", CFG);
    expect(r.ok && r.save.day).toEqual({
      segment: "evening",
      spent: ["morning", "afternoon"],
      beforeCommit: { segment: "morning", spent: [] },
    });
  });

  it("spends afternoon and evening when starting in the afternoon", () => {
    const r = commitActivity(withDay({ segment: "afternoon" }), "two", CFG);
    expect(r.ok && r.save.day).toEqual({
      segment: "evening",
      spent: ["afternoon", "evening"],
      beforeCommit: { segment: "afternoon", spent: [] },
    });
  });

  it("skips an already spent segment while charging and steps past it", () => {
    const one = commitActivity(
      withDay({ spent: ["afternoon"] }),
      "blessing",
      CFG,
    );
    expect(one.ok && one.save.day).toEqual({
      segment: "evening",
      spent: ["morning", "afternoon"],
      beforeCommit: { segment: "morning", spent: ["afternoon"] },
      activityCooldownAnchor: { blessing: 2 },
    });
    const two = commitActivity(withDay({ spent: ["afternoon"] }), "two", CFG);
    expect(two.ok && two.save.day).toEqual({
      segment: "evening",
      spent: ["morning", "afternoon", "evening"],
      beforeCommit: { segment: "morning", spent: ["afternoon"] },
    });
  });

  it("starts a whole-day adventure by charging morning and afternoon only", () => {
    const r = commitActivity(withDay({}, { gold: 100 }), "whole", CFG);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.save.gold).toBe(100);
    expect(r.save.flags).not.toContain("whole_done");
    expect(r.save.day).toEqual({
      segment: "evening",
      spent: ["morning", "afternoon"],
      beforeCommit: { segment: "morning", spent: [] },
      activeRun: { activityId: "whole" },
    });
  });

  it("keeps the evening free after a whole-day activity and lets it be spent", () => {
    const morning = commitActivity(withDay({}, { gold: 100 }), "whole", CFG);
    expect(morning.ok).toBe(true);
    if (!morning.ok) return;
    expect(morning.save.day?.segment).toBe("evening");
    expect(morning.save.day?.spent).toEqual(["morning", "afternoon"]);

    const evening = commitActivity(morning.save, "evening_only", CFG);
    expect(evening.ok).toBe(true);
    if (!evening.ok) return;
    expect(evening.save.day?.segment).toBe("evening");
    expect(evening.save.day?.spent).toEqual([
      "morning",
      "afternoon",
      "evening",
    ]);
  });

  it("names a newly unlocked permanent in the commit message once", () => {
    const first = commitActivity(withDay({}), "permanent_row", CFG);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.save.permanents).toEqual(["relic_slot"]);
    expect(first.message).toBe(
      "Permanent — Time spent.\nPermanent unlocked: +1 equip on gear panel Relic row (not shared with ring/amulet)",
    );
    const again = commitActivity(
      withDay({}, { permanents: ["relic_slot"] }),
      "permanent_row",
      CFG,
    );
    expect(again.ok && again.message).toBe("Permanent — Time spent.");
  });

  it("commits a defense outing as activeRun with no immediate payout", () => {
    const save = withDay(
      { segment: "afternoon", spent: ["morning"] },
      { night: 6, gold: 50 },
    );
    const r = commitActivity(save, "raid", CFG);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.save.gold).toBe(50);
    expect(r.save.day).toEqual({
      segment: "evening",
      spent: ["morning", "afternoon", "evening"],
      beforeCommit: { segment: "afternoon", spent: ["morning"] },
      activeRun: { activityId: "raid" },
      activityCooldownAnchor: { raid: 6 },
    });
  });

  it("commits an adventure as activeRun with cooldown and no immediate payout", () => {
    const save = withDay({}, { night: 3, gold: 100 });
    const r = commitActivity(save, "hunt", CFG);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.save.gold).toBe(100);
    expect(r.save.flags).not.toContain("hunt_done");
    expect(r.save.day).toEqual({
      segment: "afternoon",
      spent: ["morning"],
      beforeCommit: { segment: "morning", spent: [] },
      activeRun: { activityId: "hunt" },
      activityCooldownAnchor: { hunt: 3 },
    });
  });
});

describe("abandonRun", () => {
  it("refuses when no outing is active", () => {
    expect(abandonRun(createNewSave())).toEqual({
      ok: false,
      message: "No committed outing to abandon.",
    });
    expect(abandonRun(withDay({}))).toEqual({
      ok: false,
      message: "No committed outing to abandon.",
    });
  });

  it("rolls the day back, clears the run and drops its cooldown anchor", () => {
    const save = withDay({
      segment: "afternoon",
      spent: ["morning"],
      beforeCommit: { segment: "morning", spent: [] },
      activeRun: { activityId: "hunt" },
      lastMenuChoices: { well: "drink" },
      activityCooldownAnchor: { hunt: 2, other: 1 },
    });
    const r = abandonRun(save);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.save.day).toEqual({
      segment: "morning",
      spent: [],
      lastMenuChoices: { well: "drink" },
      activityCooldownAnchor: { other: 1 },
    });
  });

  it("omits the cooldown map when the abandoned activity was the only anchor", () => {
    const save = withDay({
      segment: "afternoon",
      spent: ["morning"],
      beforeCommit: { segment: "morning", spent: [] },
      activeRun: { activityId: "hunt" },
      activityCooldownAnchor: { hunt: 2 },
    });
    const r = abandonRun(save);
    expect(r.ok && "activityCooldownAnchor" in r.save.day!).toBe(false);
  });

  it("keeps the day when there is no snapshot and keeps anchors for other ids", () => {
    const save = withDay({
      segment: "afternoon",
      spent: ["morning"],
      activeRun: { activityId: "hunt" },
      activityCooldownAnchor: { other: 1 },
    });
    const r = abandonRun(save);
    expect(r.ok && r.save.day).toEqual({
      segment: "afternoon",
      spent: ["morning"],
      activityCooldownAnchor: { other: 1 },
    });
  });

  it("leaves the day without anchors when none were set", () => {
    const save = withDay({
      segment: "afternoon",
      spent: ["morning"],
      activeRun: { activityId: "hunt" },
    });
    const r = abandonRun(save);
    expect(r.ok && r.save.day).toEqual({
      segment: "afternoon",
      spent: ["morning"],
    });
  });
});

describe("shopSession activities", () => {
  it("locks a missing or locked vendor and checks its segment", () => {
    expect(
      canStartActivity(withDay({}), "stall", SHOP_CFG, {
        dayShops: { shops: [] },
      }),
    ).toMatchObject({ ok: false, reason: "flags" });
    expect(
      canStartActivity(withDay({}), "stall", SHOP_CFG, {
        dayShops: DAY_SHOPS,
      }),
    ).toMatchObject({ ok: false, reason: "flags" });

    const eveningShop = normalizeDayShops({
      shops: [
        {
          id: "shop-test",
          unlock: "test_unlock",
          segments: ["evening"],
          stock: [],
        },
      ],
    });
    const unlocked = withDay({}, { flags: ["test_unlock"] });
    expect(
      canStartActivity(unlocked, "stall", SHOP_CFG, {
        dayShops: eveningShop,
      }),
    ).toMatchObject({
      ok: false,
      reason: "segment",
      message: "Only in the evening.",
    });
    expect(
      canStartActivity(unlocked, "stall", SHOP_CFG, {
        dayShops: DAY_SHOPS,
      }).ok,
    ).toBe(true);
  });

  it("rolls the shop session on commit with explicit and default contexts", () => {
    const save = withDay({}, { flags: ["test_unlock"] });
    const r = commitActivity(save, "stall", SHOP_CFG, {
      dayShops: DAY_SHOPS,
      shopCtx: SHOP_CTX,
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.save.shops.segmentShops).toEqual([
      {
        shopId: "shop-test",
        segment: "morning",
        stock: [
          {
            kind: "item",
            item: expect.objectContaining({ baseId: "copper_ring" }),
            qty: 1,
          },
        ],
      },
    ]);

    const defaultSave = withDay({}, { flags: ["quest_courier_lost"] });
    const fallback = commitActivity(defaultSave, "stall_default", SHOP_CFG);
    expect(fallback.ok).toBe(true);
    if (!fallback.ok) return;
    expect(fallback.save.shops.segmentShops?.[0]?.shopId).toBe(
      "shop-itinerant",
    );
    expect(fallback.save.shops.segmentShops?.[0]?.stock.length).toBeGreaterThan(
      0,
    );
  });

  it("advances a menu activity quest when the commit succeeds", () => {
    const quests = normalizeQuests({
      quests: [
        {
          id: "q_bless",
          label: "Bless",
          giver: "evening_board",
          nightMin: 1,
          expiresAtNight: 10,
          prerequisiteQuestIds: [],
          requiresFlags: [],
          activate: "side",
          steps: [
            {
              id: "bless",
              kind: "completeActivity",
              activityId: "blessing",
              rewards: [],
            },
          ],
        },
      ],
    });
    const save = withDay(
      {},
      {
        night: 2,
        gold: 100,
        quests: {
          progress: {
            q_bless: { status: "active", stepIndex: 0, startedNight: 2 },
          },
        },
      },
    );
    const result = commitActivity(save, "blessing", CFG, { quests });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.save.quests?.progress.q_bless?.status).toBe("completed");
  });
});
