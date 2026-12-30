import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import type Phaser from "phaser";
import {
  getDayActivitiesConfig,
  setDayActivitiesConfig,
} from "../../content/dayActivitiesConfig";
import { DEFENSE_RUN_MODE_KEY } from "../../core/defenseRunMode";
import { createNewSave } from "../../core/save/GameState";
import type { SaveGame } from "../../core/save/saveTypes";
import {
  REGISTRY_DATA_STORE_KEY,
  REGISTRY_SAVE_KEY,
} from "../../core/registryKeys";
import type { EquipSlot, ItemInstance } from "../../gear/gearTypes";
import { asScene, fakeScene } from "../../test/fakeScene";
import {
  type DefenseNightEndShared,
  runDefenseCampaignNightEnd,
  runDefenseEndlessNightEnd,
  runDefenseReverseSiegeEnd,
  runDefenseSimulatedNightEnd,
  scheduleAfterPointerHandler,
  transitionDefenseToTown,
} from "./DefenseNightEnd";

/*
 * Night-end side effects are the save write, the panel options and the e2e
 * hand-off; these tests drive the trio with a recorded panel so the callbacks
 * the card runs (equip, repair) are exercised at their real call sites.
 */
const mocks = vi.hoisted(() => ({
  saveProgress: vi.fn(),
  repairAllFullCost: vi.fn(() => 5),
  repairAllStructures: vi.fn(),
  settle: vi.fn(() => ({ structures: [], summary: {} })),
  summaryText: vi.fn(() => "note"),
  equip: vi.fn(),
  kept: vi.fn(() => [] as number[]),
  tips: vi.fn(() => []),
  destroyFragile: vi.fn(
    (
      _catalog: unknown,
      save: SaveGame,
    ): { save: SaveGame; destroyed: ItemInstance[] } => ({
      save,
      destroyed: [],
    }),
  ),
  panels: [] as PanelStub[],
  coinSfx: vi.fn(),
}));

vi.mock("../../audio/coinEconomySfx", () => ({
  playCoinDeltaSfx: mocks.coinSfx,
}));

type PanelOptions = {
  drops: {
    uids: number[];
    getSave: () => SaveGame;
    equip: (uid: number, slot?: EquipSlot) => SaveGame;
  };
  tips: unknown[];
  repair?: { cost: number; run: () => number };
  report: unknown;
  codexNotice?: string;
};

type PanelStub = {
  root: { kind: string };
  returnBtn: { container: { kind: string } };
  repairBtn: null;
  options: PanelOptions;
};

vi.mock("../../core/save/autoSave", () => ({
  saveProgress: mocks.saveProgress,
}));
vi.mock("../../gear/gearCatalog", async () => {
  const { gearFixture } = await import("../../test/gearFixture");
  return { getGearCatalog: () => gearFixture() };
});
vi.mock("../../gear/loot", () => ({
  rollNightDrops: () => [],
  getLootConfig: () => ({
    inventoryCapacity: 8,
    sellBackPct: 50,
    lostNightGoldPct: 25,
    tables: {},
  }),
}));
vi.mock("../../structures/structuresConfig", () => ({
  getStructuresConfig: () => ({}),
}));
vi.mock("../../structures/structureNightEnd", () => ({
  settleStructuresAtNightEnd: mocks.settle,
  structureSummaryText: mocks.summaryText,
}));
vi.mock("../../structures/structureEconomy", () => ({
  repairAllFullCost: mocks.repairAllFullCost,
  repairAllStructures: mocks.repairAllStructures,
}));
vi.mock("../../ui/gearPanel/nightDropView", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("../../ui/gearPanel/nightDropView")
  >()),
  equipNightDrop: mocks.equip,
  keptDropUids: mocks.kept,
  nightLossTips: mocks.tips,
}));
vi.mock("../../gear/deathEffects", () => ({
  destroyFragileOnDeath: mocks.destroyFragile,
}));
vi.mock("../../ui/panels/NightLootSummaryPanel", () => ({
  NightLootSummaryPanel: class {
    root = { kind: "root" };
    returnBtn = { container: { kind: "return" } };
    repairBtn = null;
    options: PanelOptions;
    constructor(
      _scene: unknown,
      _summary: unknown,
      _onReturn: unknown,
      options: PanelOptions,
    ) {
      this.options = options;
      mocks.panels.push(this);
    }
  },
}));

function mockScene(
  opts: { defenseActive?: boolean; defensePaused?: boolean } = {},
) {
  const defenseActive = opts.defenseActive ?? true;
  const defensePaused = opts.defensePaused ?? false;
  const delayedCalls: Array<() => void> = [];
  const scheduled: Array<{ delay: number; cb: () => void }> = [];
  const postStepHandlers: Array<() => void> = [];
  const stop = vi.fn();
  const start = vi.fn();
  const get = vi.fn((key: string) =>
    key === "DebugMenu" ? { scene: { isActive: () => false } } : null,
  );
  const registry = {
    data: new Map<string, unknown>(),
    remove(key: string) {
      this.data.delete(key);
    },
    get(key: string) {
      return this.data.get(key);
    },
    set(key: string, value: unknown) {
      this.data.set(key, value);
    },
  };
  registry.set(DEFENSE_RUN_MODE_KEY, { kind: "night" });

  const scene = {
    registry,
    scene: {
      get,
      isActive: (key?: string) =>
        key === "Defense" ? defenseActive : defenseActive,
      isPaused: (key: string) => (key === "Defense" ? defensePaused : false),
      start,
      stop,
      key: "Defense",
    },
    sys: {
      isActive: () => defenseActive && !defensePaused,
      game: {
        events: {
          once: (_event: string, cb: () => void) => {
            postStepHandlers.push(cb);
          },
        },
      },
    },
    time: {
      delayedCall: (delay: number, cb: () => void) => {
        scheduled.push({ delay, cb });
        delayedCalls.push(cb);
      },
    },
  } as unknown as Phaser.Scene;

  return {
    scene,
    start,
    stop,
    scheduled,
    delayedCalls,
    postStepHandlers,
    registry,
  };
}

describe("scheduleAfterPointerHandler", () => {
  it("uses delayedCall when the scene timer is active", () => {
    const { scene, scheduled, postStepHandlers } = mockScene();
    const fn = vi.fn();
    scheduleAfterPointerHandler(scene, fn);
    expect(scheduled).toHaveLength(1);
    expect(postStepHandlers).toHaveLength(0);
    scheduled[0]!.cb();
    expect(fn).toHaveBeenCalled();
  });

  it("uses POST_STEP when the host scene is paused", () => {
    const { scene, scheduled, postStepHandlers } = mockScene({
      defenseActive: false,
      defensePaused: true,
    });
    const fn = vi.fn();
    scheduleAfterPointerHandler(scene, fn);
    expect(scheduled).toHaveLength(0);
    expect(postStepHandlers).toHaveLength(1);
    postStepHandlers[0]!();
    expect(fn).toHaveBeenCalled();
  });
});

describe("transitionDefenseToTown", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("clears defense run mode and defers Town start", () => {
    const { scene, start, scheduled, delayedCalls, registry } = mockScene();
    transitionDefenseToTown(scene);
    expect(registry.get(DEFENSE_RUN_MODE_KEY)).toBeUndefined();
    expect(start).not.toHaveBeenCalled();
    expect(scheduled).toHaveLength(1);
    expect(scheduled[0]!.delay).toBe(0);
    delayedCalls[0]!();
    expect(start).toHaveBeenCalledWith("Town");
  });

  it("leaves a scene that is not the Defense run alone", () => {
    const { scene, start, delayedCalls } = mockScene();
    (scene.scene as unknown as { key: string }).key = "Town";
    transitionDefenseToTown(scene);
    delayedCalls[0]!();
    expect(start).not.toHaveBeenCalled();
  });

  it("does not restart a Defense scene that already shut down", () => {
    const { scene, start, postStepHandlers } = mockScene({
      defenseActive: false,
    });
    transitionDefenseToTown(scene);
    postStepHandlers[0]!();
    expect(start).not.toHaveBeenCalled();
  });

  it("starts Town from a paused Defense host via POST_STEP", () => {
    const { scene, start, scheduled, postStepHandlers, registry } = mockScene({
      defenseActive: false,
      defensePaused: true,
    });
    transitionDefenseToTown(scene);
    expect(registry.get(DEFENSE_RUN_MODE_KEY)).toBeUndefined();
    expect(start).not.toHaveBeenCalled();
    expect(scheduled).toHaveLength(0);
    expect(postStepHandlers).toHaveLength(1);
    postStepHandlers[0]!();
    expect(start).toHaveBeenCalledWith("Town");
  });
});

/** A night-end context whose scene is the recording fake. */
function nightRun(save = createNewSave()) {
  const scene = fakeScene();
  const manager = {
    get: (key: string) =>
      key === "DebugMenu" ? { scene: { isActive: () => false } } : null,
    isActive: () => true,
    isPaused: () => false,
    start: vi.fn(),
    stop: vi.fn(),
    key: "Defense",
  };
  Object.assign(scene, { scene: manager });
  const hudText = {
    setText: vi.fn(),
    setColor: vi.fn(),
    setVisible: vi.fn(),
  };
  const uiDraws: unknown[] = [];
  const setReturnToTownBtn = vi.fn();
  const setNightSummaryPanel = vi.fn();
  const ctx = {
    scene: asScene(scene),
    hudText,
    safe: { top: 0, right: 0, bottom: 0, left: 0 } as never,
    registerUiDraw: (go: Phaser.GameObjects.GameObject) => uiDraws.push(go),
    setReturnToTownBtn,
    setNightSummaryPanel,
    onReturnToTown: vi.fn(),
    registry: scene.registry as unknown as Phaser.Data.DataManager,
    save,
    player: { damageable: { hp: 12.7, maxHp: 30 } } as never,
    wallHp: 40,
    markNightEnded: vi.fn(),
    setEndlessSelectionsNull: vi.fn(),
    hideLeaveEndlessBtn: vi.fn(),
  } as unknown as DefenseNightEndShared;
  return {
    ctx,
    scene,
    save,
    hudText,
    uiDraws,
    setReturnToTownBtn,
    setNightSummaryPanel,
  };
}

describe("run exit night ends", () => {
  beforeEach(() => {
    mocks.panels.length = 0;
    mocks.coinSfx.mockClear();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("persists the run, then shows the banner and its return button", () => {
    const t = nightRun();
    const save = t.save;
    save.gold = 30;
    runDefenseSimulatedNightEnd(t.ctx, { won: true });

    expect(t.ctx.markNightEnded).toHaveBeenCalledTimes(1);
    expect(t.ctx.hideLeaveEndlessBtn).toHaveBeenCalledTimes(1);
    // The rule returns a new save: the run's HP is carried, then persisted.
    expect(mocks.saveProgress).toHaveBeenCalledTimes(1);
    expect(save.player.hp).toBe(12);
    expect(t.ctx.registry.get(REGISTRY_SAVE_KEY)).toBe(
      mocks.saveProgress.mock.calls[0]![0],
    );
    expect(t.hudText.setText).toHaveBeenCalledTimes(1);
    expect(t.setReturnToTownBtn).toHaveBeenCalledTimes(1);
    expect(t.uiDraws).toHaveLength(1);
  });

  it("uses quests from the live store when a reverse siege ends", () => {
    const t = nightRun();
    t.ctx.registry.set(REGISTRY_DATA_STORE_KEY, {
      quests: { quests: [] },
    });
    t.save.day = {
      segment: "evening",
      spent: ["afternoon"],
      activeRun: { activityId: "reverse_siege" },
    };
    runDefenseReverseSiegeEnd(t.ctx, {
      won: false,
      activityId: "reverse_siege",
      progress: { slain: 0, spawned: 1 },
    });
    expect(t.hudText.setText.mock.calls[0]?.[0]).toContain("driven back");
  });

  it("pays reverse siege rewards on a win and plays the gold delta", () => {
    const t = nightRun();
    t.save.gold = 10;
    t.save.night = 6;
    t.save.day = {
      segment: "evening",
      spent: ["morning", "afternoon"],
      activeRun: { activityId: "reverse_siege" },
    };
    runDefenseReverseSiegeEnd(t.ctx, {
      won: true,
      activityId: "reverse_siege",
      progress: { slain: 4, spawned: 4 },
    });
    expect(t.ctx.markNightEnded).toHaveBeenCalledTimes(1);
    expect(t.ctx.save.gold).toBeGreaterThan(10);
    expect(mocks.coinSfx).toHaveBeenCalled();
    expect(t.hudText.setText.mock.calls[0]?.[0]).toContain("repelled");
    expect(t.hudText.setText.mock.calls[0]?.[0]).toContain(
      "Activity rewards granted.",
    );
    expect(t.hudText.setText.mock.calls[0]?.[0]).toContain("4 raiders stopped");
    expect(t.hudText.setText.mock.calls[0]?.[0]).not.toContain("Wall");
    expect(t.hudText.setColor).toHaveBeenCalledWith("#fde68a");
    expect(t.setReturnToTownBtn).toHaveBeenCalledTimes(1);
  });

  it("shows a permanent unlock line when reverse siege rewards grant one", () => {
    const saved = getDayActivitiesConfig();
    setDayActivitiesConfig({
      activities: saved.activities.map((row) =>
        row.id === "reverse_siege"
          ? {
              ...row,
              rewards: [{ kind: "permanentUpgrade", upgradeId: "relic_slot" }],
            }
          : row,
      ),
    });
    try {
      const t = nightRun();
      t.save.day = {
        segment: "evening",
        spent: ["afternoon"],
        activeRun: { activityId: "reverse_siege" },
      };
      runDefenseReverseSiegeEnd(t.ctx, {
        won: true,
        activityId: "reverse_siege",
        progress: { slain: 2, spawned: 2 },
      });
      expect(t.hudText.setText.mock.calls[0]?.[0]).toContain(
        "Permanent unlocked",
      );
      expect(mocks.coinSfx).not.toHaveBeenCalled();
    } finally {
      setDayActivitiesConfig(saved);
    }
  });

  it("ends a reverse siege loss without a payout or gold sting", () => {
    const t = nightRun();
    t.save.day = {
      segment: "evening",
      spent: ["afternoon"],
      activeRun: { activityId: "reverse_siege" },
    };
    runDefenseReverseSiegeEnd(t.ctx, {
      won: false,
      lossReason: "player",
      activityId: "reverse_siege",
      progress: { slain: 1, spawned: 4 },
    });
    expect(mocks.coinSfx).not.toHaveBeenCalled();
    expect(t.hudText.setText.mock.calls[0]?.[0]).toContain("fell");
    expect(t.hudText.setText.mock.calls[0]?.[0]).toContain("1 raider stopped");
    expect(t.hudText.setText.mock.calls[0]?.[0]).not.toContain("Wall");
    expect(t.hudText.setColor).toHaveBeenCalledWith("#fca5a5");
  });

  it("treats a reverse siege leave as a no-payout quit", () => {
    const t = nightRun();
    t.save.day = {
      segment: "evening",
      spent: ["afternoon"],
      activeRun: { activityId: "reverse_siege" },
    };
    runDefenseReverseSiegeEnd(t.ctx, {
      won: true,
      quit: true,
      activityId: "reverse_siege",
      progress: { slain: 0, spawned: 4 },
    });
    expect(t.hudText.setText.mock.calls[0]?.[0]).toContain("Left the street");
    expect(t.hudText.setText.mock.calls[0]?.[0]).toContain("0 raiders stopped");
    expect(t.hudText.setColor).toHaveBeenCalledWith("#fafafa");
  });

  it("hands a reverse siege end straight back to town under e2e", () => {
    vi.stubEnv("VITE_E2E", "true");
    vi.stubGlobal("window", {});
    const t = nightRun();
    t.save.day = {
      segment: "evening",
      spent: ["afternoon"],
      activeRun: { activityId: "reverse_siege" },
    };
    runDefenseReverseSiegeEnd(t.ctx, {
      won: false,
      activityId: "reverse_siege",
      progress: { slain: 0, spawned: 2 },
    });
    expect(t.setReturnToTownBtn).not.toHaveBeenCalled();
    expect(
      (window as unknown as { __DEFENSEGAME_E2E__: { scene: string } })
        .__DEFENSEGAME_E2E__.scene,
    ).toBe("Town");
  });

  it("hands straight back to town under e2e, with no banner", () => {
    vi.stubEnv("VITE_E2E", "true");
    vi.stubGlobal("window", {});
    const t = nightRun();
    runDefenseSimulatedNightEnd(t.ctx, { won: false, quit: true });
    expect(t.setReturnToTownBtn).not.toHaveBeenCalled();
    expect(t.hudText.setText).not.toHaveBeenCalled();
    expect(
      (window as unknown as { __DEFENSEGAME_E2E__: { scene: string } })
        .__DEFENSEGAME_E2E__.scene,
    ).toBe("Town");
  });

  it("clears the endless selections before an e2e return", () => {
    vi.stubEnv("VITE_E2E", "true");
    vi.stubGlobal("window", {});
    const t = nightRun();
    runDefenseEndlessNightEnd(t.ctx, "wall");
    expect(t.ctx.setEndlessSelectionsNull).toHaveBeenCalledTimes(1);
    expect(t.setReturnToTownBtn).not.toHaveBeenCalled();
  });
});

describe("runDefenseCampaignNightEnd", () => {
  beforeEach(() => {
    mocks.panels.length = 0;
    mocks.coinSfx.mockClear();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  const campaign = (save: SaveGame, won: boolean) => ({
    won,
    wallHp: 40,
    wallHpStart: 50,
    wallHpMax: 50,
    rewardGold: 10,
    jackpotGold: 0,
    save,
    progress: { slain: 3, spawned: 3 },
    structureEnds: [] as never[],
    ...(won ? {} : { lossReason: "player" as const }),
  });

  it("writes the settled save and passes an empty lost-night tips list", () => {
    const t = nightRun();
    t.ctx.registry.set(REGISTRY_DATA_STORE_KEY, {
      townBuildings: {
        wall: { upgradeId: "wall", label: "Palisade (Night)" },
        smith: { opensShop: "blacksmith", label: "Smithy (Daylit)" },
        trader: { opensShop: "trader", label: "Caravan" },
      },
      buildings: { wall: 2 },
    });
    runDefenseCampaignNightEnd(t.ctx, campaign(t.save, false));

    const panel = mocks.panels.at(-1)!;
    expect(t.setNightSummaryPanel).toHaveBeenCalledWith(panel);
    expect(t.uiDraws).toEqual([panel.root, panel.returnBtn.container]);
    expect(panel.options.report).toMatchObject({
      slain: 3,
      spawned: 3,
      playerHp: 12.7,
      playerHpMax: 30,
    });
    expect(panel.options.repair?.cost).toBe(5);
    expect(panel.options.tips).toEqual(mocks.tips.mock.results[0]!.value);
    expect(mocks.tips).toHaveBeenCalledWith(
      expect.objectContaining({
        wallBuildingName: "Palisade",
        blacksmithName: "Smithy",
        traderName: "Caravan",
      }),
    );
  });

  it("offers no tips when the data store has not loaded", () => {
    const t = nightRun();
    runDefenseCampaignNightEnd(t.ctx, campaign(t.save, false));
    expect(mocks.tips).not.toHaveBeenCalled();
    expect(mocks.panels.at(-1)!.options.tips).toEqual([]);
  });

  it("falls back to plain town names when the store lists no buildings", () => {
    const t = nightRun();
    t.ctx.registry.set(REGISTRY_DATA_STORE_KEY, {
      townBuildings: {},
      buildings: {},
    });
    runDefenseCampaignNightEnd(t.ctx, campaign(t.save, false));
    expect(mocks.tips).toHaveBeenCalledWith(
      expect.objectContaining({
        wallBuildingName: "Wall",
        blacksmithName: "Blacksmith",
        traderName: "Trader",
      }),
    );
  });

  it("stays quiet when the night paid no gold at all", () => {
    const t = nightRun();
    runDefenseCampaignNightEnd(t.ctx, {
      ...campaign(t.save, true),
      rewardGold: 0,
      jackpotGold: 0,
    });
    expect(mocks.coinSfx).not.toHaveBeenCalled();
  });

  it("destroys the Fragile piece the hero died in and names it in a tip", () => {
    mocks.destroyFragile.mockClear();
    const t = nightRun();
    t.ctx.registry.set(REGISTRY_DATA_STORE_KEY, {
      townBuildings: {
        wall: { upgradeId: "wall", label: "Palisade (Night)" },
        smith: { opensShop: "blacksmith", label: "Smithy (Daylit)" },
        trader: { opensShop: "trader", label: "Caravan" },
      },
      buildings: { wall: 2 },
    });
    const item = {
      uid: 1,
      baseId: "cap",
      rarity: "rare" as const,
      itemLevel: 1,
      affixes: [],
    };
    const gone = { ...t.save } as SaveGame;
    mocks.destroyFragile.mockReturnValueOnce({ save: gone, destroyed: [item] });

    runDefenseCampaignNightEnd(t.ctx, campaign(t.save, false));

    expect(mocks.destroyFragile).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
    );
    expect(mocks.saveProgress).toHaveBeenCalledWith(gone);
    expect(t.ctx.registry.get(REGISTRY_SAVE_KEY)).toBe(gone);
    expect(mocks.panels.at(-1)!.options.tips).toEqual([
      ...mocks.tips.mock.results.at(-1)!.value,
      {
        icon: "hammer",
        title: "Fragile",
        body: expect.stringContaining("shattered when you fell."),
      },
    ]);
  });

  it("keeps Fragile gear when the wall falls or the night is won", () => {
    mocks.destroyFragile.mockClear();
    const lost = nightRun();
    runDefenseCampaignNightEnd(lost.ctx, {
      ...campaign(lost.save, false),
      lossReason: "wall",
    });
    expect(mocks.destroyFragile).not.toHaveBeenCalled();

    const won = nightRun();
    runDefenseCampaignNightEnd(won.ctx, campaign(won.save, true));
    expect(mocks.destroyFragile).not.toHaveBeenCalled();
  });

  it("pays the repair bill once and keeps the live save current", () => {
    const t = nightRun();
    t.save.gold = 20;
    runDefenseCampaignNightEnd(t.ctx, campaign(t.save, true));
    const options = mocks.panels.at(-1)!.options;
    const before = options.drops.getSave().gold;

    mocks.repairAllStructures.mockImplementationOnce(
      (_cfg: unknown, save: SaveGame) => ({
        ok: true,
        save: { ...save, gold: save.gold - 5 },
      }),
    );
    expect(options.repair?.run()).toBe(5);
    expect(mocks.saveProgress).toHaveBeenCalled();
    expect((t.ctx.registry.get(REGISTRY_SAVE_KEY) as SaveGame).gold).toBe(
      before - 5,
    );

    // A refused payment reports 0 and leaves the save alone.
    mocks.repairAllStructures.mockReturnValueOnce({ ok: false });
    expect(options.repair?.run()).toBe(0);
  });

  it("passes the wall repair buff discount to the repair card", () => {
    mocks.repairAllFullCost.mockClear();
    mocks.repairAllStructures.mockClear();
    mocks.settle.mockClear();
    const t = nightRun();
    t.save.nightBuffs = [{ buffId: "wall_repair_boost", nightsLeft: 1 }];
    t.save.caps = { trapChargeDiscount: true };
    runDefenseCampaignNightEnd(t.ctx, campaign(t.save, true));
    expect(mocks.settle).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      expect.anything(),
      true,
      25,
      25,
    );
    expect(mocks.repairAllFullCost).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      25,
      25,
    );
    const options = mocks.panels.at(-1)!.options;
    mocks.repairAllStructures.mockReturnValueOnce({
      ok: true,
      save: t.save,
    });
    options.repair?.run();
    expect(mocks.repairAllStructures).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      undefined,
      25,
    );
  });

  it("equips a kept drop through the card's save closure", () => {
    const t = nightRun();
    mocks.kept.mockReturnValueOnce([2]);
    runDefenseCampaignNightEnd(t.ctx, campaign(t.save, true));
    const options = mocks.panels.at(-1)!.options;
    expect(options.drops.uids).toEqual([2]);
    const current = options.drops.getSave();

    const swapped = { ...current, gold: 77 } as SaveGame;
    mocks.equip.mockReturnValueOnce(swapped);
    expect(options.drops.equip(2)).toBe(swapped);
    expect(mocks.equip).toHaveBeenCalledWith(
      expect.anything(),
      current,
      2,
      undefined,
    );
    expect(mocks.saveProgress).toHaveBeenCalledWith(swapped);
    expect(t.ctx.registry.get(REGISTRY_SAVE_KEY)).toBe(swapped);

    const slotted = { ...swapped, gold: 79 } as SaveGame;
    mocks.equip.mockReturnValueOnce(slotted);
    expect(options.drops.equip(2, "ring2")).toBe(slotted);
    expect(mocks.equip).toHaveBeenLastCalledWith(
      expect.anything(),
      swapped,
      2,
      "ring2",
    );
  });

  it("passes a codex toast notice for a unique found this night", () => {
    const t = nightRun();
    mocks.destroyFragile.mockReturnValueOnce({
      save: { ...t.save, discoveredUniques: { spark_band: 3 } },
      destroyed: [],
    });
    runDefenseCampaignNightEnd(t.ctx, campaign(t.save, false));
    expect(mocks.panels.at(-1)!.options.codexNotice).toBe(
      "New codex entry: Spark Band",
    );
  });

  it("goes straight back to town under e2e, with no summary card", () => {
    vi.stubEnv("VITE_E2E", "true");
    vi.stubGlobal("window", {});
    const t = nightRun();
    runDefenseCampaignNightEnd(t.ctx, campaign(t.save, true));
    expect(mocks.panels).toHaveLength(0);
    expect(t.setNightSummaryPanel).not.toHaveBeenCalled();
    expect(
      (window as unknown as { __DEFENSEGAME_E2E__: { scene: string } })
        .__DEFENSEGAME_E2E__.scene,
    ).toBe("Town");
  });
});
