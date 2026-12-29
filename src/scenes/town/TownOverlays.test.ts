import { beforeEach, describe, expect, it, vi } from "vitest";
import { asScene, fakeScene } from "../../test/fakeScene";
import { normalizeQuests } from "../../core/data/normalizeQuests";
import type { SaveGame } from "../../core/save/saveTypes";
import { TownOverlays, type TownOverlaysHost } from "./TownOverlays";

const state = vi.hoisted(() => ({
  created: [] as Array<{ kind: string; args: unknown[]; instance: Panel }>,
  destroyed: [] as string[],
  ready: true,
  reachable: [] as Array<() => void>,
  reachableFails: [] as Array<(err: unknown) => void>,
  fatalOpts: [] as Array<{
    title?: string;
    onRetry?: () => void;
    onClose?: () => void;
  }>,
  night: null as null | {
    resolve: () => void;
    reject: (err: unknown) => void;
  },
  stockChanges: false,
  open: {
    wavePlanner: false,
    fortify: false,
    endless: false,
    debugLaunches: 0,
    fatal: 0,
  },
  lifecycle: [] as string[],
  quests: { quests: [] as unknown[] },
  dayShops: { shops: [] as unknown[] },
}));

type Panel = {
  args: unknown[];
  reopened: number;
  close(): void;
  destroy(): void;
  e2eTapTargets(): Record<string, { x: number; y: number }>;
};

/** One mocked panel class per module: records, destroys and tags itself. */
function panelClass(kind: string) {
  return class implements Panel {
    readonly args: unknown[];
    readonly kind = kind;
    isOpen = true;
    reopened = 0;
    constructor(...args: unknown[]) {
      this.args = args;
      state.created.push({ kind, args, instance: this });
    }
    reopen(): void {
      this.isOpen = true;
      this.reopened += 1;
    }
    close(): void {
      this.isOpen = false;
      const onDismiss = this.args[4] as (() => void) | undefined;
      onDismiss?.();
    }
    destroy(): void {
      state.destroyed.push(kind);
    }
    e2eTapTargets(): Record<string, { x: number; y: number }> {
      return { [`${kind}-close`]: { x: 1, y: 2 } };
    }
  };
}

vi.mock("./townSetupSceneLifecycle", () => ({
  isWavePlannerSetupActive: () => state.open.wavePlanner,
  isFortifyActive: () => state.open.fortify,
  isEndlessModeSetupActive: () => state.open.endless,
  openWavePlannerSetupScene: (_scene: unknown, opts: unknown) => {
    state.lifecycle.push("wavePlanner");
    state.open.wavePlanner = true;
    (state as unknown as Record<string, unknown>).wavePlannerOpts = opts;
  },
  openFortifyScene: (_scene: unknown, opts: unknown) => {
    state.lifecycle.push("fortify");
    state.open.fortify = true;
    (state as unknown as Record<string, unknown>).fortifyOpts = opts;
  },
  openEndlessModeSetupScene: (_scene: unknown, opts: unknown) => {
    state.lifecycle.push("endless");
    state.open.endless = true;
    (state as unknown as Record<string, unknown>).endlessOpts = opts;
  },
  openTownShopInteriorScene: (_scene: unknown, opts: unknown) => {
    state.lifecycle.push("shopInterior");
    (state as unknown as Record<string, unknown>).shopInteriorOpts = opts;
  },
}));

vi.mock("../loading/GameAssetLoader", () => ({
  isTownReachableReady: () => state.ready,
  ensureTownReachableReady: () =>
    new Promise<void>((resolve, reject) => {
      if (state.ready) {
        resolve();
        return;
      }
      state.reachable.push(() => resolve());
      state.reachableFails.push((err) => reject(err));
    }),
  isNightLaunchReady: () => state.ready,
  ensureNightLaunchReady: () =>
    new Promise<void>((resolve, reject) => {
      state.night = { resolve, reject };
    }),
}));

vi.mock("../../debug/debugMenuLifecycle", () => ({
  launchDebugMenuFromHost: () => {
    state.open.debugLaunches += 1;
  },
}));

vi.mock("../../ui/panels/FatalErrorPanel", () => ({
  reportFatal: (_scene: unknown, opts: unknown) => {
    state.open.fatal += 1;
    state.fatalOpts.push(opts as (typeof state.fatalOpts)[number]);
  },
}));

vi.mock("../../core/registryKeys", () => ({
  getDataStore: () => ({
    buildings: { wall: 1 },
    enemies: {},
    quests: state.quests,
    dayShops: state.dayShops,
  }),
}));

vi.mock("../../gear/gearCatalog", () => ({
  getGearCatalog: () => ({ bases: [], affixes: [] }),
}));

vi.mock("../../gear/loot", () => ({ getLootConfig: () => ({}) }));

vi.mock("../../gear/shops", () => ({
  defaultShopContext: () => ({ level: 1 }),
  ensureShopStock: (save: SaveGame) =>
    state.stockChanges ? { ...save, gold: save.gold - 1 } : save,
}));

vi.mock("../../ui/panels/SpellBarSortPanel", () => ({
  SpellBarSortPanel: panelClass("spellSort"),
}));
vi.mock("../../ui/panels/SaveMenuPanel", () => ({
  SaveMenuPanel: panelClass("saveMenu"),
}));
vi.mock("../../ui/panels/ShopPanel", () => ({ ShopPanel: panelClass("shop") }));
vi.mock("../../ui/panels/InventoryPanel", () => ({
  InventoryPanel: panelClass("inventory"),
}));
vi.mock("../../ui/panels/TalentPanel", () => ({
  TalentPanel: panelClass("talent"),
}));
vi.mock("../../ui/panels/TraitwrightPanel", () => ({
  TraitwrightPanel: panelClass("traitwright"),
}));
vi.mock("../../ui/panels/DayPlannerOverlay", () => ({
  DayPlannerOverlay: panelClass("dayPlanner"),
}));
vi.mock("../../ui/panels/DayShopPanel", () => ({
  DayShopPanel: panelClass("dayShop"),
}));
vi.mock("../../ui/panels/TownDefenseLoadingOverlay", () => ({
  TownDefenseLoadingOverlay: panelClass("loadingOverlay"),
}));
vi.mock("../../ui/panels/WallUpgradePanel", () => ({
  WallUpgradePanel: panelClass("wallUpgrade"),
}));
vi.mock("../../ui/panels/SettingsOverlay", () => ({
  SettingsOverlay: panelClass("settings"),
}));

const lastPanel = (kind: string): Panel => {
  const found = [...state.created].reverse().find((c) => c.kind === kind);
  if (!found) throw new Error(`no ${kind} panel was built`);
  return found.instance;
};

/** Callbacks a setup scene was launched with (each scene uses its own few). */
type LifecycleOpts = {
  onStart?: (selections: unknown[], infiniteHp: boolean) => void;
  onEditLayout?: () => void;
  getSave?: () => SaveGame;
  onSaveChanged?: (save: SaveGame) => void;
  onClose?: () => void;
};

const opts = (name: string): LifecycleOpts =>
  (state as unknown as Record<string, LifecycleOpts>)[name]!;

function makeHost(save: SaveGame) {
  let current = save;
  const host = {
    getSave: () => current,
    applySave: (next: SaveGame) => {
      current = next;
    },
    onSpellBarSorted: vi.fn(),
    onStartEndless: vi.fn(),
    onStartWavePlanner: vi.fn(),
    onLoadSaveSlot: vi.fn(),
    onStartNewSaveSlot: vi.fn(),
    onGearChanged: vi.fn(),
    onShopStockChanged: vi.fn(),
    onFortifyChanged: vi.fn(),
    onFortifyClosed: vi.fn(),
    onDayChanged: vi.fn(),
    onStartNight: vi.fn(),
    onStartAdventure: vi.fn(),
    onStartDefense: vi.fn(),
  };
  return { host: host as unknown as TownOverlaysHost, spies: host };
}

const SAVE = {
  gold: 100,
  spellBar: { slots: [1, 2], autoCastSpellIds: [] },
  shops: {},
} as unknown as SaveGame;

beforeEach(() => {
  state.created.length = 0;
  state.destroyed.length = 0;
  state.ready = true;
  state.reachable.length = 0;
  state.reachableFails.length = 0;
  state.fatalOpts.length = 0;
  state.night = null;
  state.stockChanges = false;
  state.open.wavePlanner = false;
  state.open.fortify = false;
  state.open.endless = false;
  state.open.debugLaunches = 0;
  state.open.fatal = 0;
  state.lifecycle.length = 0;
  state.quests = { quests: [] };
  state.dayShops = { shops: [] };
});

function setUp() {
  const scene = fakeScene();
  const { host, spies } = makeHost(SAVE);
  const overlays = new TownOverlays(asScene(scene), host);
  return { scene, overlays, spies };
}

describe("TownOverlays spell sorting", () => {
  it("opens straight away once the town is reachable", () => {
    const { overlays, spies } = setUp();
    overlays.openSpellSortPanel();
    const panel = lastPanel("spellSort");
    expect(panel.args[1]).toEqual(SAVE.spellBar);
    // A second tap while it is open builds nothing new.
    overlays.openSpellSortPanel();
    expect(state.created).toHaveLength(1);

    (panel.args[2] as (r: SaveGame["spellBar"]) => void)(SAVE.spellBar);
    expect(spies.onSpellBarSorted).toHaveBeenCalledWith(SAVE.spellBar);
    // Done reports and closes; Town keeps the built sheet for the next open.
    expect(overlays.spellSortPanel).toBe(panel);
    const spy = panel as unknown as { isOpen: boolean; reopened: number };
    spy.isOpen = false;
    overlays.openSpellSortPanel();
    expect(state.created).toHaveLength(1);
    expect(spy.reopened).toBe(1);
  });

  it("opens before the combat prefetch has finished", () => {
    state.ready = false;
    const { overlays } = setUp();
    overlays.openSpellSortPanel();
    expect(state.created.map((c) => c.kind)).toEqual(["spellSort"]);
    expect(state.reachable).toHaveLength(0);
  });
});

describe("TownOverlays setup scenes", () => {
  it("opens the wave planner and wires its callbacks", () => {
    const { overlays, spies } = setUp();
    overlays.openWavePlannerPanel();
    expect(state.lifecycle).toEqual(["wavePlanner"]);

    const callbacks = opts("wavePlannerOpts");
    callbacks.onStart?.([], false);
    expect(spies.onStartWavePlanner).toHaveBeenCalledWith([]);
    callbacks.onEditLayout?.();
    expect(state.lifecycle).toEqual(["wavePlanner", "fortify"]);

    // Already open: a second tap launches nothing.
    overlays.openWavePlannerPanel();
    expect(state.lifecycle).toHaveLength(2);
  });

  it("opens Fortify, persisting changes and refreshing on close", () => {
    const { overlays, spies } = setUp();
    overlays.openFortify(true);
    expect(state.lifecycle).toEqual(["fortify"]);

    const callbacks = opts("fortifyOpts");
    expect(callbacks.getSave?.()).toBe(SAVE);
    callbacks.onSaveChanged?.(SAVE);
    expect(spies.onFortifyChanged).toHaveBeenCalledWith(SAVE);
    callbacks.onClose?.();
    expect(spies.onFortifyClosed).toHaveBeenCalled();

    overlays.openFortify();
    expect(state.lifecycle).toHaveLength(1);
  });

  it("opens the endless roster and starts it with the chosen setup", () => {
    const { overlays, spies } = setUp();
    overlays.openEndlessPanel();
    expect(state.lifecycle).toEqual(["endless"]);

    const callbacks = opts("endlessOpts");
    callbacks.onStart?.([], true);
    expect(spies.onStartEndless).toHaveBeenCalledWith([], true);
    callbacks.onEditLayout?.();
    expect(state.lifecycle).toEqual(["endless", "fortify"]);

    overlays.openEndlessPanel();
    expect(state.lifecycle).toHaveLength(2);
  });
});

describe("TownOverlays panels", () => {
  it("builds the save menu once and reopens after close", () => {
    const { overlays } = setUp();
    overlays.openSaveMenuPanel();
    const panel = lastPanel("saveMenu");
    overlays.openSaveMenuPanel();
    expect(state.created).toHaveLength(1);

    panel.close();
    expect(overlays.saveMenuPanel).toBeNull();
    overlays.openSaveMenuPanel();
    expect(state.created.filter((c) => c.kind === "saveMenu")).toHaveLength(1);
    expect(panel.reopened).toBe(1);
  });

  it("forwards load and new-save and tears the kept panel down", () => {
    const { overlays, spies } = setUp();
    overlays.openSaveMenuPanel();
    const panel = lastPanel("saveMenu");
    const [, getSave, onLoad, onNew] = panel.args as unknown as [
      unknown,
      () => SaveGame,
      (save: SaveGame, slot: number) => void,
      (slot: number) => void,
    ];
    expect(getSave()).toBe(SAVE);
    onLoad(SAVE, 4);
    expect(spies.onLoadSaveSlot).toHaveBeenCalledWith(SAVE, 4);
    expect(overlays.saveMenuPanel).toBeNull();
    expect(state.destroyed).toContain("saveMenu");

    overlays.openSaveMenuPanel();
    const again = lastPanel("saveMenu");
    onNew(2);
    expect(spies.onStartNewSaveSlot).toHaveBeenCalledWith(2);
    expect(state.destroyed.filter((k) => k === "saveMenu")).toHaveLength(2);
    expect(overlays.saveMenuPanel).toBeNull();
    expect(again).not.toBe(panel);
  });

  it("skips shop interior when the gear panel is already open", () => {
    const { overlays } = setUp();
    overlays.openGearPanel();
    state.lifecycle.length = 0;
    overlays.openShopInterior("trader");
    expect(state.lifecycle).not.toContain("shopInterior");
  });

  it("opens the shop interior scene with stock and gear callbacks", () => {
    const { overlays, spies } = setUp();
    overlays.openShopInterior("blacksmith");
    const opts = (
      state as unknown as {
        shopInteriorOpts: {
          onGearChanged: (save: SaveGame) => void;
          onShopStockChanged: (save: SaveGame) => void;
        };
      }
    ).shopInteriorOpts;
    opts.onGearChanged(SAVE);
    opts.onShopStockChanged(SAVE);
    expect(spies.onGearChanged).toHaveBeenCalledWith(SAVE);
    expect(spies.onShopStockChanged).toHaveBeenCalledWith(SAVE);
    expect(state.lifecycle).toContain("shopInterior");
  });

  it("builds the inventory, and closing it clears the reference", () => {
    const { overlays, spies } = setUp();
    overlays.openGearPanel();
    const panel = lastPanel("inventory");
    expect(overlays.gearPanel).toBe(panel as never);
    overlays.openGearPanel();
    expect(state.created).toHaveLength(1);

    const [, getSave, onGearChanged, onClose] = panel.args as unknown as [
      unknown,
      () => SaveGame,
      (save: SaveGame) => void,
      () => void,
      unknown,
    ];
    expect(getSave()).toBe(SAVE);
    onGearChanged(SAVE);
    expect(spies.onGearChanged).toHaveBeenCalledWith(SAVE);
    onClose();
    expect(overlays.gearPanel).toBeNull();
  });

  it("stocks a shop once, then reopens the built panel", () => {
    state.stockChanges = true;
    const { overlays, spies } = setUp();
    overlays.openGearPanel("blacksmith");
    expect(state.created.map((c) => c.kind)).toEqual(["shop"]);
    // A refill is persisted on its own path, not as a gear change.
    expect(spies.onShopStockChanged).toHaveBeenCalledTimes(1);
    expect(spies.onGearChanged).not.toHaveBeenCalled();

    const panel = lastPanel("shop") as Panel & { reopened: number };
    // ShopPanel(scene, getSave, onGearChanged, onClose, ctx).
    const [, getSave, onGearChanged, onClose] = panel.args as unknown as [
      unknown,
      () => SaveGame,
      (save: SaveGame) => void,
      () => void,
      unknown,
    ];
    expect(getSave()).toBe(SAVE);
    onGearChanged(SAVE);
    expect(spies.onGearChanged).toHaveBeenCalledWith(SAVE);
    onClose();
    expect(overlays.gearPanel).toBeNull();

    overlays.openGearPanel("blacksmith");
    expect(state.created).toHaveLength(1);
    expect(panel.reopened).toBe(1);
    expect(overlays.gearPanel).toBe(panel as never);
  });

  it("does not persist when the shop stock is unchanged", () => {
    const { overlays, spies } = setUp();
    overlays.openGearPanel("trader");
    expect(spies.onGearChanged).not.toHaveBeenCalled();
    expect(spies.onShopStockChanged).not.toHaveBeenCalled();
  });

  it("reuses the inventory panel after closing it, rebuilding nothing", () => {
    const { overlays } = setUp();
    overlays.openGearPanel();
    const panel = lastPanel("inventory");
    const [, , , onClose] = panel.args as unknown as [
      unknown,
      () => SaveGame,
      (save: SaveGame) => void,
      () => void,
      unknown,
    ];

    onClose();
    expect(overlays.gearPanel).toBeNull();

    overlays.openGearPanel();
    // The kept panel is shown again: no second InventoryPanel is constructed.
    expect(state.created).toHaveLength(1);
    expect(panel.reopened).toBe(1);
    expect(overlays.gearPanel).toBe(panel as never);
  });

  it("opens the day planner once, wires its callbacks and merges its targets", () => {
    const { overlays, spies } = setUp();
    overlays.openDayPlannerPanel();
    overlays.openDayPlannerPanel();
    expect(state.created.map((c) => c.kind)).toEqual(["dayPlanner"]);
    const panel = lastPanel("dayPlanner");
    const [
      ,
      getSave,
      onSaveChange,
      onDismiss,
      onStartNight,
      onResume,
      onStartAdventure,
      plannerOpts,
    ] = panel.args as unknown as [
      unknown,
      () => SaveGame,
      (save: SaveGame) => void,
      () => void,
      () => void,
      (id: string) => void,
      (id: string) => void,
      { quests?: unknown; onTalentLecture?: () => void },
    ];
    expect(getSave()).toBe(SAVE);
    onSaveChange(SAVE);
    expect(spies.onDayChanged).toHaveBeenCalledWith(SAVE);
    onStartNight();
    expect(spies.onStartNight).toHaveBeenCalledTimes(1);
    onResume("hunt");
    onStartAdventure("hunt");
    expect(spies.onStartAdventure).toHaveBeenCalledTimes(2);
    onResume("reverse_siege");
    expect(spies.onStartDefense).toHaveBeenCalledTimes(1);
    expect(plannerOpts.quests).toEqual({ quests: [] });
    plannerOpts.onTalentLecture?.();
    expect(state.created.map((c) => c.kind)).toContain("talent");
    expect(overlays.dayPlanner).toBe(panel as never);

    const out: Record<string, { x: number; y: number }> = {};
    overlays.collectE2eTapTargets(out);
    expect(out["dayPlanner-close"]).toEqual({ x: 1, y: 2 });

    onDismiss();
    expect(overlays.dayPlanner).toBeNull();
    overlays.openDayPlannerPanel();
    expect(state.created.filter((c) => c.kind === "dayPlanner")).toHaveLength(
      2,
    );
  });

  it("turns in an evening quest through the planner callback", () => {
    state.quests = normalizeQuests({
      quests: [
        {
          id: "q_turnin",
          label: "Turn In",
          giver: "giver",
          nightMin: 1,
          expiresAtNight: 10,
          prerequisiteQuestIds: [],
          requiresFlags: [],
          activate: "side",
          steps: [
            {
              id: "s1",
              kind: "eveningTurnIn",
              segments: ["evening"],
              rewards: [{ kind: "gold", amount: 10 }],
            },
          ],
        },
      ],
    });
    const save = {
      ...SAVE,
      night: 2,
      gold: 100,
      flags: [],
      day: { segment: "evening", spent: [] },
      quests: {
        progress: {
          q_turnin: { status: "active", stepIndex: 0, startedNight: 2 },
        },
      },
    } as unknown as SaveGame;
    const { host, spies } = makeHost(save);
    const scene = fakeScene();
    const overlays = new TownOverlays(asScene(scene), host);
    overlays.openDayPlannerPanel();
    const plannerOpts = lastPanel("dayPlanner").args[7] as {
      onQuestTurnIn?: (questId: string) => void;
    };
    plannerOpts.onQuestTurnIn?.("q_turnin");
    expect(spies.onDayChanged).toHaveBeenCalledWith(
      expect.objectContaining({
        gold: 110,
        quests: {
          progress: {
            q_turnin: {
              status: "completed",
              stepIndex: 1,
              startedNight: 2,
            },
          },
        },
      }),
    );
  });

  it("builds the talent tree and the Traitwright's Hall once each", () => {
    const { overlays, spies } = setUp();
    overlays.openTalentPanel();
    overlays.openTalentPanel();
    overlays.openTraitwrightPanel();
    overlays.openTraitwrightPanel();
    expect(state.created.map((c) => c.kind)).toEqual(["talent", "traitwright"]);

    const [, , talentChanged, talentClose] = lastPanel("talent")
      .args as unknown as [
      unknown,
      () => SaveGame,
      (save: SaveGame) => void,
      () => void,
    ];
    talentChanged(SAVE);
    expect(spies.onGearChanged).toHaveBeenCalledWith(SAVE);
    talentClose();
    expect(overlays.talentPanel).toBeNull();
    overlays.openTalentPanel();
    expect(state.created.filter((c) => c.kind === "talent")).toHaveLength(1);
    expect(lastPanel("talent").reopened).toBe(1);

    const traitArgs = lastPanel("traitwright").args;
    (traitArgs[2] as (s: SaveGame) => void)(SAVE);
    expect(spies.onGearChanged).toHaveBeenCalledTimes(2);
    (traitArgs[3] as () => void)();
    expect(overlays.traitwrightPanel).toBeNull();
  });
});

describe("TownOverlays debug and night transitions", () => {
  it("launches the debug menu immediately when the town is ready", () => {
    const { overlays } = setUp();
    overlays.launchDebugMenu();
    expect(state.open.debugLaunches).toBe(1);
  });

  it("waits for the prefetch before launching the debug menu", async () => {
    state.ready = false;
    const { overlays } = setUp();
    overlays.launchDebugMenu();
    expect(state.open.debugLaunches).toBe(0);
    state.reachable.shift()?.();
    await Promise.resolve();
    expect(state.open.debugLaunches).toBe(1);
  });

  // The debug menu's chunk is fetched by the same prefetch, and this used to
  // swallow its failure: the Debug tap was the same silent no-op as the Yard.
  it("reports a failed prefetch instead of swallowing the debug tap", async () => {
    state.ready = false;
    const { overlays } = setUp();
    overlays.launchDebugMenu();

    state.reachableFails.shift()?.(new Error("DebugMenu chunk 404"));
    await Promise.resolve();
    await Promise.resolve();

    expect(state.open.debugLaunches).toBe(0);
    expect(state.open.fatal).toBe(1);
    expect(state.fatalOpts[0]).toEqual(
      expect.objectContaining({
        title: "Could not open the debug menu",
        onRetry: expect.any(Function),
        onClose: expect.any(Function),
      }),
    );

    // Retry fetches the chunk again: the failed load is not memoised. Its
    // resolver is the newest attempt in the queue (the first one still sits at
    // the front, already rejected).
    state.fatalOpts[0]!.onRetry?.();
    state.reachable.pop()?.();
    await Promise.resolve();
    await Promise.resolve();
    expect(state.open.debugLaunches).toBe(1);
  });

  it("stays quiet when a night starts before the prefetch fails", async () => {
    state.ready = false;
    const { scene, overlays } = setUp();
    overlays.launchDebugMenu();

    scene.sys.isActive = () => false;
    state.reachableFails.shift()?.(new Error("offline"));
    await Promise.resolve();
    await Promise.resolve();

    // The report is a modal over Town: it must not land on the night.
    expect(state.open.fatal).toBe(0);
  });

  it("drops a pending debug launch when a night starts first", async () => {
    state.ready = false;
    const { scene, overlays } = setUp();
    overlays.launchDebugMenu();
    expect(state.open.debugLaunches).toBe(0);
    // The night starts while the prefetch is still running. Town stops, and the
    // prefetch settles once Defense takes the deferred art over: the overlay
    // must not open on top of the run.
    scene.sys.isActive = () => false;
    state.reachable.shift()?.();
    await Promise.resolve();
    await Promise.resolve();
    expect(state.open.debugLaunches).toBe(0);
  });

  it("runs the night straight away once the assets are ready", () => {
    const { overlays } = setUp();
    const run = vi.fn();
    overlays.transitionToDefense(run);
    expect(run).toHaveBeenCalled();
  });

  it("shows the loading overlay until the night assets arrive", async () => {
    state.ready = false;
    const { overlays } = setUp();
    const run = vi.fn();
    overlays.transitionToDefense(run);
    expect(state.created.map((c) => c.kind)).toEqual(["loadingOverlay"]);
    expect(run).not.toHaveBeenCalled();

    state.night?.resolve();
    await Promise.resolve();
    await Promise.resolve();

    expect(state.destroyed).toContain("loadingOverlay");
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("reports a fatal load failure and retries through its callback", async () => {
    state.ready = false;
    const { overlays } = setUp();
    const run = vi.fn();
    overlays.transitionToDefense(run);

    state.night?.reject(new Error("offline"));
    await Promise.resolve();
    await Promise.resolve();

    expect(state.open.fatal).toBe(1);
    expect(run).not.toHaveBeenCalled();
    expect(state.destroyed).toContain("loadingOverlay");

    state.fatalOpts.at(-1)?.onRetry?.();
    state.night?.resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(run).toHaveBeenCalledTimes(1);
  });
});

describe("TownOverlays teardown and e2e targets", () => {
  it("destroys every panel it built", () => {
    const { overlays } = setUp();
    overlays.openSpellSortPanel();
    overlays.openSaveMenuPanel();
    overlays.openGearPanel();
    // Only one gear panel is open at a time: close the inventory first.
    const [, , , closeInventory] = lastPanel("inventory").args as unknown as [
      unknown,
      () => SaveGame,
      (s: SaveGame) => void,
      () => void,
      unknown,
    ];
    closeInventory();
    overlays.openGearPanel("blacksmith");
    overlays.openTalentPanel();
    overlays.openTraitwrightPanel();
    overlays.openDayPlannerPanel();

    overlays.teardown();

    // The shop is held twice (cached + open), so every panel still open is
    // destroyed at least once.
    for (const kind of [
      "spellSort",
      "saveMenu",
      "inventory",
      "shop",
      "talent",
      "traitwright",
      "dayPlanner",
    ]) {
      expect(state.destroyed).toContain(kind);
    }
    expect(overlays.gearPanel).toBeNull();
    expect(overlays.talentPanel).toBeNull();
    expect(overlays.traitwrightPanel).toBeNull();
    expect(overlays.dayPlanner).toBeNull();
    expect(overlays.saveMenuPanel).toBeNull();
    expect(overlays.spellSortPanel).toBeNull();
  });

  it("opens one day shop panel from the planner, wires it and tears it down", () => {
    state.dayShops = { shops: [{ id: "shop-itinerant" }] };
    const { overlays, spies } = setUp();
    overlays.openDayPlannerPanel();
    const planner = lastPanel("dayPlanner");
    const extra = planner.args[7] as {
      onOpenShopSession: (shopId: string) => void;
    };
    extra.onOpenShopSession("shop-itinerant");
    expect(state.created.filter((c) => c.kind === "dayShop")).toHaveLength(1);

    // A second tap while open builds nothing new.
    overlays.openDayShopPanel("shop-itinerant");
    expect(state.created.filter((c) => c.kind === "dayShop")).toHaveLength(1);
    const panel = lastPanel("dayShop");
    const hooks = panel.args[1] as {
      getSave: () => SaveGame;
      onSaveChange: (save: SaveGame) => void;
      onDismiss: () => void;
    };
    expect(hooks.getSave()).toBe(SAVE);
    hooks.onSaveChange(SAVE);
    expect(spies.onGearChanged).toHaveBeenCalledWith(SAVE);

    const out: Record<string, { x: number; y: number }> = {};
    overlays.collectE2eTapTargets(out);
    expect(out["dayShop-close"]).toEqual({ x: 1, y: 2 });

    hooks.onDismiss();
    expect(overlays.dayShopPanel).toBeNull();
    overlays.openDayShopPanel("missing");
    expect(state.created.filter((c) => c.kind === "dayShop")).toHaveLength(1);

    overlays.openDayShopPanel("shop-itinerant");
    expect(overlays.dayShopPanel).not.toBeNull();
    overlays.teardown();
    expect(state.destroyed).toContain("dayShop");
  });

  it("merges each open panel's tap targets", () => {
    const { overlays } = setUp();
    const out: Record<string, { x: number; y: number }> = {};
    overlays.collectE2eTapTargets(out);
    expect(out).toEqual({});

    overlays.openSpellSortPanel();
    overlays.openTalentPanel();
    overlays.collectE2eTapTargets(out);
    expect(out).toEqual({
      "spellSort-close": { x: 1, y: 2 },
      "talent-close": { x: 1, y: 2 },
    });

    // The Traitwright is a gear panel too: its tabs must be tappable in e2e.
    overlays.openTraitwrightPanel();
    overlays.collectE2eTapTargets(out);
    expect(out["traitwright-close"]).toEqual({ x: 1, y: 2 });
  });

  it("opens the settings overlay once, wires dismiss and tears it down", () => {
    const { overlays } = setUp();
    overlays.openSettingsPanel();
    overlays.openSettingsPanel();
    expect(state.created.filter((c) => c.kind === "settings")).toHaveLength(1);
    const panel = lastPanel("settings");
    const out: Record<string, { x: number; y: number }> = {};
    overlays.collectE2eTapTargets(out);
    expect(out["settings-close"]).toEqual({ x: 1, y: 2 });
    (panel.args[1] as () => void)();
    expect(overlays.settingsPanel).toBeNull();
    overlays.openSettingsPanel();
    expect(state.created.filter((c) => c.kind === "settings")).toHaveLength(2);
    overlays.teardown();
    expect(state.destroyed).toContain("settings");
    expect(overlays.settingsPanel).toBeNull();
  });

  it("opens only one wall upgrade sheet at a time", () => {
    const { overlays } = setUp();
    overlays.openWallUpgrade();
    overlays.openWallUpgrade();
    const built = state.created.filter((c) => c.kind === "wallUpgrade");
    expect(built).toHaveLength(1);
    const panel = lastPanel("wallUpgrade");
    const out: Record<string, { x: number; y: number }> = {};
    overlays.collectE2eTapTargets(out);
    expect(out["wallUpgrade-close"]).toEqual({ x: 1, y: 2 });
    // A dismissed sheet clears itself, so the next tap builds a fresh one.
    (panel.args[1] as { onDismiss: () => void }).onDismiss();
    overlays.openWallUpgrade();
    expect(state.created.filter((c) => c.kind === "wallUpgrade")).toHaveLength(
      2,
    );
  });

  it("has no touch-debug rects of its own", () => {
    const { overlays } = setUp();
    expect(overlays.collectTouchDebugScreenRects()).toEqual([]);
  });
});
