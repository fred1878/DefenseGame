import { afterEach, describe, expect, it, vi } from "vitest";
import type { AlliesConfig } from "../../core/data/normalizeAllies";
import { normalizeDayActivities } from "../../core/data/normalizeDayActivities";
import { normalizeQuests } from "../../core/data/normalizeQuests";
import { createNewSave } from "../../core/save/GameState";
import type { SaveDay, SaveGame } from "../../core/save/saveTypes";
import {
  getDayActivitiesConfig,
  setDayActivitiesConfig,
} from "../../content/dayActivitiesConfig";
import { asScene, fakeScene, UI_AUDIO_KEYS } from "../../test/fakeScene";
import { DG_THEME } from "../theme/dgTheme";
import { DayPlannerOverlay } from "./DayPlannerOverlay";

const DEFAULT_CFG = getDayActivitiesConfig();

const BASIC_CFG = normalizeDayActivities({
  activities: [
    {
      id: "menu",
      kind: "menu",
      label: "Well Blessing",
      segments: ["morning"],
      exclusive: true,
      durationSegments: 1,
      nightMin: 2,
      mapSize: "none",
      cooldownNights: 2,
      setsFlagOnComplete: "well_done",
      rewards: [{ kind: "gold", amount: 10 }],
    },
    {
      id: "locked",
      kind: "meta",
      label: "Locked Row",
      segments: ["morning"],
      exclusive: true,
      durationSegments: 1,
      nightMin: 2,
      mapSize: "none",
      flags: { requiresAll: ["secret"] },
    },
    {
      id: "pinned",
      kind: "meta",
      label: "Pinned",
      segments: ["morning", "afternoon", "evening"],
      exclusive: false,
      durationSegments: 0,
      nightMin: 2,
      mapSize: "none",
    },
  ],
});

const HUNT_CFG = normalizeDayActivities({
  activities: [
    {
      id: "menu",
      kind: "menu",
      label: "Well Blessing",
      segments: ["morning"],
      exclusive: true,
      durationSegments: 1,
      nightMin: 2,
      mapSize: "none",
      cooldownNights: 2,
      setsFlagOnComplete: "well_done",
      rewards: [{ kind: "gold", amount: 10 }],
    },
    {
      id: "hunt",
      kind: "adventure",
      label: "Mist Hunt",
      segments: ["morning", "afternoon"],
      exclusive: false,
      durationSegments: 1,
      nightMin: 2,
      mapSize: "small",
      routeId: "mist-road",
      cooldownNights: 1,
    },
  ],
});

const PAGED_CFG = normalizeDayActivities({
  activities: [
    ...Array.from({ length: 6 }, (_, i) => ({
      id: `m${i + 1}`,
      kind: "meta" as const,
      label: `Morning ${i + 1}`,
      segments: ["morning"],
      exclusive: true,
      durationSegments: 1,
      nightMin: 2,
      mapSize: "none" as const,
    })),
    {
      id: "evening_row",
      kind: "meta",
      label: "Evening Row",
      segments: ["evening"],
      exclusive: false,
      durationSegments: 0,
      nightMin: 2,
      mapSize: "none",
    },
  ],
});

const TALENT_CFG = normalizeDayActivities({
  activities: [
    {
      id: "talent_lecture",
      kind: "town",
      label: "Talent Lecture",
      segments: ["afternoon"],
      exclusive: true,
      durationSegments: 1,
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
      expiresAtNight: 10,
      prerequisiteQuestIds: [],
      requiresFlags: [],
      activate: "side",
      steps: [
        {
          id: "s1",
          kind: "completeActivity",
          activityId: "menu",
          objective: "Run the blessing",
          segments: ["morning"],
          rewards: [],
        },
      ],
    },
    {
      id: "quest_turn_in",
      label: "Turn In Quest",
      giver: "evening_board",
      nightMin: 2,
      expiresAtNight: 10,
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
  ],
});

const SHOP_CFG = normalizeDayActivities({
  activities: [
    {
      id: "stall",
      kind: "shopSession",
      label: "Stall",
      segments: ["morning"],
      exclusive: true,
      durationSegments: 1,
      nightMin: 2,
      mapSize: "none",
      shopId: "shop-itinerant",
    },
  ],
});

const EMPTY_CFG = normalizeDayActivities({ activities: [] });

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
    night: 2,
    gold: 7,
    ...over,
    day: { segment: "morning", spent: [], ...day },
  };
}

type OpenOpts = {
  onResume?: (id: string) => void;
  onStartAdventure?: (id: string) => void;
  /** `null` passes no `onDismiss` callback (optional-chain branch). */
  onDismiss?: (() => void) | null;
  allies?: AlliesConfig;
  storeAllies?: AlliesConfig;
  store?: Record<string, unknown>;
  quests?: typeof QUESTS_CFG;
  onTalentLecture?: () => void;
  onQuestTurnIn?: (questId: string) => void;
  onOpenShopSession?: (shopId: string) => void;
};

function open(start: SaveGame, cfg: typeof BASIC_CFG, opts: OpenOpts = {}) {
  setDayActivitiesConfig(cfg);
  const scene = fakeScene({
    textures: ["ui_icons_24", "ui_icons_48", "ui_atk_circle"],
    audio: UI_AUDIO_KEYS,
  });
  let save = start;
  const onChange = vi.fn((next: SaveGame) => {
    save = next;
  });
  const dismiss =
    opts.onDismiss === null ? undefined : (opts.onDismiss ?? vi.fn());
  const onDismiss = vi.fn(dismiss);
  const onStartNight = vi.fn();
  if (opts.store !== undefined) {
    scene.registry.set("dataStore", opts.store);
  } else if (opts.storeAllies !== undefined) {
    scene.registry.set("dataStore", { allies: opts.storeAllies });
  }
  const extra =
    opts.allies !== undefined ||
    opts.quests !== undefined ||
    opts.onTalentLecture !== undefined ||
    opts.onQuestTurnIn !== undefined ||
    opts.onOpenShopSession !== undefined
      ? {
          allies: opts.allies,
          quests: opts.quests,
          onTalentLecture: opts.onTalentLecture,
          onQuestTurnIn: opts.onQuestTurnIn,
          onOpenShopSession: opts.onOpenShopSession,
        }
      : undefined;
  const panel = new DayPlannerOverlay(
    asScene(scene),
    () => save,
    onChange,
    dismiss,
    onStartNight,
    opts.onResume,
    opts.onStartAdventure,
    extra,
  );
  const setSave = (next: SaveGame) => {
    save = next;
  };
  const zoneAt = (pt: { x: number; y: number }) => {
    const found = scene
      .made("rectangle")
      .filter(
        (z) =>
          z.x === pt.x &&
          z.y === pt.y &&
          (z.input as { enabled?: boolean } | undefined)?.enabled !== false,
      )
      .at(-1);
    if (!found) throw new Error(`no zone at ${pt.x},${pt.y}`);
    return found;
  };
  const targets = () => panel.e2eTapTargets();
  const tap = (id: string) => {
    const pt = targets()[id];
    if (!pt) {
      throw new Error(
        `no tap target ${id}: ${Object.keys(targets()).join(", ")}`,
      );
    }
    zoneAt(pt).emit("pointerup");
    return pt;
  };
  const texts = () =>
    scene
      .made("text")
      .filter((t) => t.visible !== false && !t.destroyed)
      .map((t) => {
        const last = t.last("setText")?.[0] as string | undefined;
        if (last !== undefined) return last;
        const a = t.args[2];
        return typeof a === "string" ? a : "";
      });
  return {
    scene,
    panel,
    onChange,
    onDismiss,
    onStartNight,
    setSave,
    targets,
    tap,
    texts,
    save: () => save,
  };
}

afterEach(() => {
  setDayActivitiesConfig(DEFAULT_CFG);
  vi.unstubAllGlobals();
});

describe("DayPlannerOverlay overview, tabs and commit", () => {
  it("shows the header, segments, cards and tabs, commits a menu row, and closes", () => {
    const { panel, scene, onChange, onDismiss, setSave, targets, tap, texts } =
      open(withDay({}), BASIC_CFG);
    expect(texts()).toContain("Night 2");
    expect(texts()).toContain("7g");
    expect(Object.keys(targets())).toEqual(
      expect.arrayContaining([
        "day-planner-overlay",
        "day-planner-close",
        "day-segment-morning",
        "day-segment-afternoon",
        "day-segment-evening",
        "day-tab-activities",
        "day-tab-quests",
        "day-activity-menu",
        "day-activity-commit-menu",
        "day-activity-locked",
        "day-activity-pinned",
        "day-activity-commit-pinned",
        "day-start-night",
      ]),
    );
    // Locked row is listed but has no commit target.
    expect(targets()["day-activity-commit-locked"]).toBeUndefined();
    expect(targets()["day-pager-next"]).toBeUndefined();
    expect(targets()["day-pager-prev"]).toBeUndefined();
    expect(targets()["day-start-night-stay"]).toBeUndefined();
    expect(texts()).toContain("Well Blessing");
    expect(texts()).toContain("Locked for now.");

    // Active tab and segment pills ignore taps.
    tap("day-tab-activities");
    tap("day-segment-morning");
    expect(onChange).not.toHaveBeenCalled();

    // Quests tab is empty for now, then back to Activities.
    tap("day-tab-quests");
    expect(targets()["day-activity-menu"]).toBeUndefined();
    expect(targets()["day-activity-commit-menu"]).toBeUndefined();
    expect(texts()).toContain("No quests yet.");
    tap("day-tab-activities");
    expect(targets()["day-activity-commit-menu"]).toBeDefined();

    // Commit the morning menu row: time is charged, gold pays out, save persists.
    tap("day-activity-commit-menu");
    expect(onChange).toHaveBeenCalledTimes(1);
    const next = onChange.mock.calls[0]![0] as SaveGame;
    expect(next.gold).toBe(17);
    expect(next.flags).toContain("well_done");
    expect(next.day).toEqual({
      segment: "afternoon",
      spent: ["morning"],
      beforeCommit: { segment: "morning", spent: [] },
      activityCooldownAnchor: { menu: 2 },
    });
    expect(texts()).toContain("17g");
    expect(texts()).toContain("Well Blessing — Time spent.");
    // Exclusive morning rows hide once the afternoon begins.
    expect(targets()["day-activity-menu"]).toBeUndefined();
    expect(targets()["day-activity-locked"]).toBeUndefined();
    expect(targets()["day-activity-pinned"]).toBeDefined();

    // A refused commit on a stale save shows its reason and changes nothing.
    setSave({
      ...next,
      day: { ...next.day!, segment: "evening", spent: ["morning", "evening"] },
    });
    tap("day-activity-commit-pinned");
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(texts()).toContain("That time is spent.");

    // Close destroys the overlay and reports dismiss once.
    tap("day-planner-close");
    expect(onDismiss).toHaveBeenCalledTimes(1);
    const root = (panel as unknown as { root: { destroyed: boolean } }).root;
    expect(root.destroyed).toBe(true);
    // A second destroy is a no-op.
    panel.destroy();
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(scene.made("text").length).toBeGreaterThan(0);
  });

  it("shows active contracts, marks a last-night contract, and falls back to the loaded store", () => {
    const empty = open(withDay({}), BASIC_CFG);
    expect(empty.texts()).toContain("No active contracts");

    const expiring = open(
      withDay({}, { allies: [{ allyId: "militia-captain", nightsLeft: 1 }] }),
      BASIC_CFG,
      { allies: ALLIES_CFG },
    );
    const line = "Contracts: Captain Thess (1 night left)";
    expect(expiring.texts()).toContain(line);
    const expiringText = expiring.scene
      .made("text")
      .find((t) => t.last("setText")?.[0] === line);
    expect(expiringText?.last("setColor")?.[0]).toBe(DG_THEME.accentGoldBright);

    const stored = open(
      withDay(
        {},
        {
          allies: [
            { allyId: "militia-captain", nightsLeft: 3 },
            { allyId: "west-road-scout", nightsLeft: 2 },
          ],
        },
      ),
      BASIC_CFG,
      { storeAllies: ALLIES_CFG },
    );
    const storedLine =
      "Contracts: Captain Thess (3 nights), West road scout (2 nights)";
    expect(stored.texts()).toContain(storedLine);
    const storedText = stored.scene
      .made("text")
      .find((t) => t.last("setText")?.[0] === storedLine);
    expect(storedText?.last("setColor")?.[0]).toBe(DG_THEME.textSecondary);
  });

  it("handles a refused commit for a stale save (blocked result)", () => {
    const { onChange, setSave, tap, texts } = open(withDay({}), BASIC_CFG);
    // Spend the morning behind the panel's back; the card is still tappable.
    setSave(withDay({ segment: "morning", spent: ["morning"] }));
    tap("day-activity-commit-menu");
    expect(onChange).not.toHaveBeenCalled();
    expect(texts()).toContain("That time is spent.");
  });

  it("shows the permanent preview on a ready card and the unlocked line after commit", () => {
    const cfg = normalizeDayActivities({
      activities: [
        {
          id: "perm",
          kind: "menu",
          label: "Perm Menu",
          segments: ["morning"],
          exclusive: true,
          durationSegments: 1,
          nightMin: 2,
          mapSize: "none",
          rewards: [{ kind: "permanentUpgrade", upgradeId: "relic_slot" }],
        },
      ],
    });
    const { onChange, tap, texts } = open(withDay({}), cfg);
    expect(texts()).toContain(
      "Permanent: +1 equip on gear panel Relic row (not shared with ring/amulet)",
    );
    tap("day-activity-commit-perm");
    expect(onChange).toHaveBeenCalledTimes(1);
    const next = onChange.mock.calls[0]![0] as SaveGame;
    expect(next.permanents).toEqual(["relic_slot"]);
    expect(texts()).toContain(
      "Perm Menu — Time spent.\nPermanent unlocked: +1 equip on gear panel Relic row (not shared with ring/amulet)",
    );
  });

  it("lists quests and calls onQuestTurnIn for a ready evening turn-in", () => {
    const onQuestTurnIn = vi.fn();
    const progress = {
      quest_turn_in: { status: "active" as const, stepIndex: 0 },
    };
    const evening = open(
      withDay({ segment: "evening" }, { quests: { progress } }),
      BASIC_CFG,
      { quests: QUESTS_CFG, onQuestTurnIn },
    );
    evening.tap("day-tab-quests");
    expect(evening.texts()).toContain("Available Quest");
    expect(evening.texts()).toContain("Turn In Quest");
    expect(evening.texts()).toContain("Report to the board");
    expect(evening.texts()).toContain("Free. No time spent.");
    expect(evening.targets()["day-quest-quest_available"]).toBeDefined();
    expect(evening.targets()["day-quest-quest_turn_in"]).toBeDefined();
    expect(evening.targets()["day-quest-accept-quest_available"]).toBeDefined();
    expect(evening.targets()["day-activity-commit-menu"]).toBeUndefined();
    expect(evening.targets()["evening-board-turn-in"]).toBeDefined();
    evening.tap("evening-board-turn-in");
    expect(onQuestTurnIn).toHaveBeenCalledWith("quest_turn_in");

    const noHandler = open(
      withDay({ segment: "evening" }, { quests: { progress } }),
      BASIC_CFG,
      { quests: QUESTS_CFG },
    );
    noHandler.tap("day-tab-quests");
    expect(noHandler.targets()["evening-board-turn-in"]).toBeUndefined();
    // A tap on a card without a wired handler is a safe no-op.
    (
      noHandler.panel as unknown as {
        onCellTap(cell: { quest: boolean; id: string }): void;
      }
    ).onCellTap({ quest: true, id: "quest_turn_in" });
    expect(noHandler.onChange).not.toHaveBeenCalled();

    const morning = open(
      withDay({ segment: "morning" }, { quests: { progress } }),
      BASIC_CFG,
      { quests: QUESTS_CFG },
    );
    morning.tap("day-tab-quests");
    expect(morning.texts()).toContain("Only in the evening.");
    expect(morning.targets()["evening-board-turn-in"]).toBeUndefined();
  });

  it("accepts an available quest from the Quests tab and rejects a stale one", () => {
    const accepted = open(withDay({ segment: "morning" }), BASIC_CFG, {
      quests: QUESTS_CFG,
    });
    accepted.tap("day-tab-quests");
    expect(accepted.texts()).toContain("Accept");
    accepted.tap("day-quest-accept-quest_available");
    expect(accepted.onChange).toHaveBeenCalledTimes(1);
    const next = accepted.onChange.mock.calls[0]![0] as SaveGame;
    expect(next.quests?.progress.quest_available).toEqual({
      status: "active",
      stepIndex: 0,
      startedNight: 2,
    });
    expect(accepted.texts()).toContain("Active · Complete activity");
    expect(
      accepted.targets()["day-quest-accept-quest_available"],
    ).toBeUndefined();

    const stale = open(withDay({ segment: "morning" }), BASIC_CFG, {
      quests: QUESTS_CFG,
    });
    stale.tap("day-tab-quests");
    stale.setSave({
      ...stale.save(),
      quests: {
        progress: {
          quest_available: { status: "completed", stepIndex: 1 },
        },
      },
    });
    stale.tap("day-quest-accept-quest_available");
    expect(stale.onChange).not.toHaveBeenCalled();
    expect(stale.texts()).toContain("This quest cannot be accepted.");
  });

  it("commits a shopSession and opens the vendor when wired", () => {
    const onOpenShopSession = vi.fn();
    const save = withDay(
      { segment: "morning" },
      { flags: ["quest_courier_lost"] },
    );
    const wired = open(save, SHOP_CFG, { onOpenShopSession });
    wired.tap("day-activity-commit-stall");
    expect(wired.onChange).toHaveBeenCalledTimes(1);
    expect(wired.onDismiss).toHaveBeenCalledTimes(1);
    expect(onOpenShopSession).toHaveBeenCalledWith("shop-itinerant");
    expect(wired.save().shops.segmentShops?.[0]?.shopId).toBe("shop-itinerant");

    const plain = open(save, SHOP_CFG);
    plain.tap("day-activity-commit-stall");
    expect(plain.onChange).toHaveBeenCalledTimes(1);
    expect(plain.onDismiss).not.toHaveBeenCalled();
  });

  it("commits talent_lecture and opens the talent panel when wired", () => {
    const onTalentLecture = vi.fn();
    const wired = open(withDay({ segment: "afternoon" }), TALENT_CFG, {
      onTalentLecture,
    });
    wired.tap("day-activity-commit-talent_lecture");
    expect(wired.onChange).toHaveBeenCalledTimes(1);
    expect(wired.onDismiss).toHaveBeenCalledTimes(1);
    expect(onTalentLecture).toHaveBeenCalledTimes(1);

    const plain = open(withDay({ segment: "afternoon" }), TALENT_CFG);
    plain.tap("day-activity-commit-talent_lecture");
    expect(plain.onChange).toHaveBeenCalledTimes(1);
    expect(plain.onDismiss).toHaveBeenCalledTimes(1);
  });

  it("starts the night straight from the pinned button when no outing waits", () => {
    const { onStartNight, onDismiss, setSave, tap } = open(
      withDay({}),
      BASIC_CFG,
    );
    // No calendar day at all: the optional chain takes the falsy branch.
    setSave(createNewSave());
    tap("day-start-night");
    expect(onStartNight).toHaveBeenCalledTimes(1);
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});

describe("DayPlannerOverlay resume and active run", () => {
  it("shows the banner and warns before starting the night with an active run", () => {
    const save = withDay(
      {
        segment: "afternoon",
        spent: ["morning"],
        beforeCommit: { segment: "morning", spent: [] },
        activeRun: { activityId: "hunt" },
        activityCooldownAnchor: { hunt: 3 },
      },
      { night: 3 },
    );
    const { targets, tap, texts, onStartNight, onDismiss } = open(
      save,
      HUNT_CFG,
    );
    expect(texts()).toContain("Continue your outing");
    expect(texts()).toContain("Available in 1 night.");
    expect(targets()["day-activity-resume-hunt"]).toBeUndefined();
    expect(targets()["day-activity-commit-hunt"]).toBeUndefined();
    expect(targets()["day-start-night-stay"]).toBeUndefined();

    tap("day-start-night");
    expect(onStartNight).not.toHaveBeenCalled();
    expect(targets()["day-start-night-stay"]).toBeDefined();
    expect(texts()).toContain("You'll finish this outing tomorrow.");
    expect(texts()).toContain("Start night anyway");

    // Stay cancels the confirmation and clears the warning.
    tap("day-start-night-stay");
    expect(targets()["day-start-night-stay"]).toBeUndefined();
    expect(texts()).toContain("Start night");
    expect(texts()).not.toContain("You'll finish this outing tomorrow.");

    // Start night, then confirm.
    tap("day-start-night");
    expect(targets()["day-start-night-stay"]).toBeDefined();
    tap("day-start-night");
    expect(onStartNight).toHaveBeenCalledTimes(1);
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("resumes the committed card through onResume instead of committing again", () => {
    const onResume = vi.fn();
    const save = withDay({ activeRun: { activityId: "hunt" } }, { night: 3 });
    const { targets, tap, texts, onChange } = open(save, HUNT_CFG, {
      onResume,
    });
    expect(texts()).toContain("Continue your outing");
    expect(texts()).toContain("On the outing.");
    expect(texts()).toContain("Resume");
    expect(targets()["day-activity-resume-hunt"]).toBeDefined();
    expect(targets()["day-activity-commit-hunt"]).toBeDefined();

    tap("day-activity-commit-hunt");
    expect(onResume).toHaveBeenCalledWith("hunt");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("commits an adventure card, closes, and starts the outing when the host wires it", () => {
    const onStartAdventure = vi.fn();
    const { tap, onChange, onDismiss, texts } = open(withDay({}), HUNT_CFG, {
      onStartAdventure,
    });
    tap("day-activity-commit-hunt");
    expect(onChange).toHaveBeenCalledTimes(1);
    const next = onChange.mock.calls[0]![0] as SaveGame;
    expect(next.day?.activeRun).toEqual({ activityId: "hunt" });
    expect(next.day?.spent).toEqual(["morning"]);
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(onStartAdventure).toHaveBeenCalledWith("hunt");
    expect(texts()).not.toContain("Mist Hunt — Time spent.");
  });

  it("commits an adventure card without a launcher callback", () => {
    const { tap, onChange, onDismiss } = open(withDay({}), HUNT_CFG);
    tap("day-activity-commit-hunt");
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("commits as usual when an active run does not match the card", () => {
    const onResume = vi.fn();
    const save = withDay({ activeRun: { activityId: "ghost" } }, { night: 2 });
    const { targets, tap, onChange, texts } = open(save, HUNT_CFG, {
      onResume,
    });
    expect(targets()["day-activity-resume-menu"]).toBeUndefined();
    expect(targets()["day-activity-commit-menu"]).toBeDefined();
    tap("day-activity-commit-menu");
    expect(onResume).not.toHaveBeenCalled();
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(texts()).toContain("Well Blessing — Time spent.");
  });
});

describe("DayPlannerOverlay closing sounds", () => {
  const playedKeys = (scene: ReturnType<typeof fakeScene>) =>
    vi.mocked(scene.sound.play).mock.calls.map(([key]) => key);

  it("plays only the action clip when committing or resuming a card closes the panel", () => {
    const commit = open(withDay({}), HUNT_CFG, { onStartAdventure: vi.fn() });
    vi.mocked(commit.scene.sound.play).mockClear();
    commit.tap("day-activity-commit-hunt");
    expect(playedKeys(commit.scene)).toEqual(["sfx_ui_equip"]);

    const resume = open(
      withDay({ activeRun: { activityId: "hunt" } }),
      HUNT_CFG,
      {
        onResume: vi.fn(),
      },
    );
    vi.mocked(resume.scene.sound.play).mockClear();
    resume.tap("day-activity-commit-hunt");
    expect(playedKeys(resume.scene)).toEqual(["sfx_ui_click"]);

    const shop = open(
      withDay({ segment: "morning" }, { flags: ["quest_courier_lost"] }),
      SHOP_CFG,
      { onOpenShopSession: vi.fn() },
    );
    vi.mocked(shop.scene.sound.play).mockClear();
    shop.tap("day-activity-commit-stall");
    expect(playedKeys(shop.scene)).toEqual(["sfx_ui_equip"]);

    const lecture = open(withDay({ segment: "afternoon" }), TALENT_CFG, {
      onTalentLecture: vi.fn(),
    });
    vi.mocked(lecture.scene.sound.play).mockClear();
    lecture.tap("day-activity-commit-talent_lecture");
    expect(playedKeys(lecture.scene)).toEqual(["sfx_ui_equip"]);
  });

  it("keeps the panel close clip for a plain close and start-night close", () => {
    const close = open(withDay({}), BASIC_CFG);
    vi.mocked(close.scene.sound.play).mockClear();
    close.tap("day-planner-close");
    expect(playedKeys(close.scene)).toEqual(["sfx_ui_panel_close"]);

    const night = open(withDay({}), BASIC_CFG);
    vi.mocked(night.scene.sound.play).mockClear();
    night.tap("day-start-night");
    expect(playedKeys(night.scene)).toEqual(["sfx_ui_panel_close"]);
  });
});

describe("DayPlannerOverlay paging", () => {
  it("pages past five cards, returns, and clamps the page after the list shrinks", () => {
    const { targets, tap, texts } = open(withDay({}), PAGED_CFG);
    expect(texts()).toContain("1 / 2");
    expect(targets()["day-pager-next"]).toBeDefined();
    expect(targets()["day-pager-prev"]).toBeUndefined();
    expect(targets()["day-activity-m1"]).toBeDefined();
    expect(targets()["day-activity-m5"]).toBeDefined();
    expect(targets()["day-activity-m6"]).toBeUndefined();

    tap("day-pager-next");
    expect(texts()).toContain("2 / 2");
    expect(targets()["day-pager-prev"]).toBeDefined();
    expect(targets()["day-pager-next"]).toBeUndefined();
    expect(targets()["day-activity-m6"]).toBeDefined();
    expect(targets()["day-activity-evening_row"]).toBeDefined();

    tap("day-pager-prev");
    expect(texts()).toContain("1 / 2");
    expect(targets()["day-pager-next"]).toBeDefined();

    tap("day-pager-next");
    // Commit the last morning card: morning becomes spent and the list shrinks
    // to one card while the panel sits on page 2.
    tap("day-activity-commit-m6");
    expect(targets()["day-pager-prev"]).toBeUndefined();
    expect(targets()["day-pager-next"]).toBeUndefined();
    expect(texts()).not.toContain("2 / 2");
    expect(targets()["day-activity-evening_row"]).toBeDefined();
    expect(targets()["day-activity-m1"]).toBeUndefined();
  });
});

describe("DayPlannerOverlay empty state, dismiss and font refit", () => {
  it("shows the empty message, refits on font ready, and allows no dismiss callback", async () => {
    const resolves: Array<() => void> = [];
    vi.stubGlobal("document", {
      fonts: {
        check: () => false,
        load: () =>
          new Promise<void>((resolve) => {
            resolves.push(resolve);
          }),
      },
    });
    const finishFonts = async () => {
      for (const resolve of resolves.splice(0)) resolve();
      await new Promise((r) => setTimeout(r, 0));
    };
    const { scene, panel, setSave, texts, onDismiss } = open(
      withDay({}),
      EMPTY_CFG,
      { onDismiss: null },
    );
    expect(texts()).toContain("Nothing to do this segment.");
    expect(panel.e2eTapTargets()["day-activity-menu"]).toBeUndefined();

    // Make the fake texts look alive to the font-ready hook, then change the
    // save and let the font load finish: the panel refreshes with the new gold.
    for (const t of scene.made("text")) {
      (t as unknown as Record<string, unknown>).scene = {};
      (t as unknown as Record<string, unknown>).style = {
        update: () => undefined,
      };
    }
    setSave(withDay({}, { gold: 99 }));
    await finishFonts();
    expect(texts()).toContain("99g");

    // Destroy with the modal root already inactive: the root is not destroyed
    // again, and a missing dismiss callback is skipped.
    const root = (
      panel as unknown as { root: { active: boolean; destroyed: boolean } }
    ).root;
    root.active = false;
    panel.destroy();
    expect(root.destroyed).toBe(false);
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it("skips the font-ready refresh after the panel is torn down", async () => {
    const resolves: Array<() => void> = [];
    vi.stubGlobal("document", {
      fonts: {
        check: () => false,
        load: () =>
          new Promise<void>((resolve) => {
            resolves.push(resolve);
          }),
      },
    });
    const finishFonts = async () => {
      for (const resolve of resolves.splice(0)) resolve();
      await new Promise((r) => setTimeout(r, 0));
    };
    const { scene, panel, setSave, texts } = open(withDay({}), EMPTY_CFG);
    for (const t of scene.made("text")) {
      (t as unknown as Record<string, unknown>).scene = {};
      (t as unknown as Record<string, unknown>).style = {
        update: () => undefined,
      };
    }
    panel.destroy();
    setSave(withDay({}, { gold: 123 }));
    await finishFonts();
    expect(texts()).not.toContain("123g");
  });
});

describe("DayPlannerOverlay wave intel", () => {
  const wave = {
    rewardGold: 0,
    groups: [{ atMs: 0, enemyId: "grunt", count: 3, intervalMs: 50 }],
  };

  it("refreshes tonight's wave after defense data finishes loading", async () => {
    const store = {
      defenseDataReady: false,
      enemies: { grunt: { displayName: "Grunt" } },
      getWaveForNight: () => undefined as typeof wave | undefined,
      ensureDefenseDataLoaded: vi.fn(async () => {
        store.defenseDataReady = true;
        store.getWaveForNight = () => wave;
      }),
    };
    const { texts } = open(
      withDay({}, { permanents: ["wave_intel"] }),
      BASIC_CFG,
      { store },
    );
    expect(texts()).not.toContain("Tonight: 3 Grunt");
    await store.ensureDefenseDataLoaded.mock.results[0]?.value;
    await Promise.resolve();
    expect(texts()).toContain("Tonight: 3 Grunt");
  });

  it("does not reload defense data that is already ready", () => {
    const ensureDefenseDataLoaded = vi.fn(async () => undefined);
    open(withDay({}, { permanents: ["wave_intel"] }), BASIC_CFG, {
      store: {
        defenseDataReady: true,
        enemies: { grunt: { displayName: "Grunt" } },
        getWaveForNight: () => wave,
        ensureDefenseDataLoaded,
      },
    });
    expect(ensureDefenseDataLoaded).not.toHaveBeenCalled();
  });

  it("starts only one defense-data load while intel is pending", async () => {
    let release: (() => void) | undefined;
    const ensureDefenseDataLoaded = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    const { tap } = open(
      withDay({}, { permanents: ["wave_intel"] }),
      BASIC_CFG,
      {
        store: {
          defenseDataReady: false,
          ensureDefenseDataLoaded,
        },
      },
    );
    tap("day-tab-quests");
    expect(ensureDefenseDataLoaded).toHaveBeenCalledTimes(1);
    release?.();
    await Promise.resolve();
  });

  it("skips the wave load when the save has no intel, the store cannot load, or the load fails", async () => {
    const ensureDefenseDataLoaded = vi.fn(async () => {
      throw new Error("offline");
    });
    open(withDay({}), BASIC_CFG, {
      store: { defenseDataReady: false, ensureDefenseDataLoaded },
    });
    expect(ensureDefenseDataLoaded).not.toHaveBeenCalled();

    open(withDay({}, { permanents: ["wave_intel"] }), BASIC_CFG, {
      store: { defenseDataReady: false },
    });

    const { texts } = open(
      withDay({}, { permanents: ["wave_intel"] }),
      BASIC_CFG,
      { store: { defenseDataReady: false, ensureDefenseDataLoaded } },
    );
    await Promise.resolve();
    await Promise.resolve();
    expect(texts()).not.toContain("Tonight: 3 Grunt");
  });

  it("does not refresh wave intel after the panel closes", async () => {
    let release: (() => void) | undefined;
    const store = {
      defenseDataReady: false,
      enemies: { grunt: { displayName: "Grunt" } },
      getWaveForNight: () => undefined as typeof wave | undefined,
      ensureDefenseDataLoaded: vi.fn(
        () =>
          new Promise<void>((resolve) => {
            release = resolve;
          }),
      ),
    };
    const { panel, texts } = open(
      withDay({}, { permanents: ["wave_intel"] }),
      BASIC_CFG,
      { store },
    );
    panel.destroy();
    store.defenseDataReady = true;
    store.getWaveForNight = () => wave;
    release?.();
    await Promise.resolve();
    await Promise.resolve();
    expect(texts()).not.toContain("Tonight: 3 Grunt");
  });
});
