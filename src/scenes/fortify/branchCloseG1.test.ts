import type Phaser from "phaser";
import { describe, expect, it, vi } from "vitest";
import { createNewSave } from "../../core/save/GameState";
import type { SaveGame } from "../../core/save/saveTypes";
import { setDataStore } from "../../core/registryKeys";
import {
  asScene,
  type FakeGameObject,
  fakeGameObject,
  fakeScene,
} from "../../test/fakeScene";
import {
  structuresFixture,
  useStructuresFixture,
} from "../../test/structuresFixture";
import { FortifyController } from "../../structures/fortifyController";
import {
  getStructuresConfig,
  setStructuresConfig,
} from "../../structures/structuresConfig";
import type { PlacedStructure } from "../../structures/structureTypes";
import type { Button } from "../../ui/gearPanel/dgPanelKit";
import { paintRangePreview } from "./fortifyFieldPaint";
import {
  FortifyLayoutsManager,
  type FortifyLayoutsHost,
  type GuardLayer,
} from "./FortifyLayoutsManager";
import { FortifyLayoutsPanel } from "./FortifyLayoutsPanel";
import {
  FortifyUi,
  fortifyLayout,
  type FortifyUiHandlers,
  type FortifyUiView,
} from "./FortifyUi";
import {
  fortifyCardView,
  fortifyInspectorHint,
  fortifyUiView,
} from "./fortifySceneView";
import { syncStructureArt } from "./fortifyStructureArt";

useStructuresFixture();

const cfg = () => getStructuresConfig();

function saveWithLayouts(ids: string[]): SaveGame {
  const save = createNewSave();
  return {
    ...save,
    gold: 500,
    buildings: { ...save.buildings, yard: 1 },
    defense: {
      ...save.defense,
      layouts: ids.map((id) => ({ id, name: id, structures: [] })),
    },
  };
}

function managerFixture(
  save: SaveGame,
  activeId: string | null,
): {
  manager: FortifyLayoutsManager;
  host: FortifyLayoutsHost;
  getSave: () => SaveGame;
  getActive: () => string | null;
  scene: ReturnType<typeof fakeScene>;
} {
  const scene = fakeScene();
  (scene.time as unknown as { addEvent: unknown }).addEvent = vi.fn(() => ({
    remove: vi.fn(),
  }));
  let current = save;
  let active = activeId;
  const host: FortifyLayoutsHost = {
    save: () => current,
    commit: vi.fn((next: SaveGame) => {
      current = next;
    }),
    activeId: () => active,
    setActiveId: (id) => {
      active = id;
    },
    openInEditor: vi.fn((id: string) => {
      active = id;
    }),
    resetEditor: vi.fn(),
    setOverlayOpen: vi.fn(),
  };
  const guard: GuardLayer = (fn) => fn;
  const manager = new FortifyLayoutsManager(
    asScene(scene),
    host,
    () => undefined,
    guard,
  );
  return {
    manager,
    host,
    getSave: () => current,
    getActive: () => active,
    scene,
  };
}

function uiView(over: Partial<FortifyUiView> = {}): FortifyUiView {
  return {
    gold: 100,
    yardLevel: 1,
    yardMax: 3,
    yardUpgradeCost: 20,
    used: 0,
    cap: 8,
    stone: 0,
    mortar: 0,
    resin: 0,
    trapChargeDiscount: false,
    routeMode: "on",
    palette: [{ typeId: "palisade", cost: 8, armed: false }],
    card: null,
    repairCost: 0,
    wearCost: 0,
    sandbox: null,
    hint: "",
    ...over,
  };
}

function uiHandlers(): FortifyUiHandlers {
  return {
    onClose: vi.fn(),
    onUpgradeYard: vi.fn(),
    onArm: vi.fn(),
    onSell: vi.fn(),
    onDone: vi.fn(),
    onRepairAll: vi.fn(),
    onRepair: vi.fn(),
    onRebuild: vi.fn(),
    onUpgrade: vi.fn(),
    onToggleMode: vi.fn(),
    onCycleRoute: vi.fn(),
    onLayouts: vi.fn(),
    onCopyBase: vi.fn(),
    onClearLayout: vi.fn(),
    onSpendStone: vi.fn(),
    onSpendMortar: vi.fn(),
    onSpendResin: vi.fn(),
  };
}

describe("FortifyLayoutsManager edge branches", () => {
  it("does not open without an active layout, and opens only once", () => {
    const f = managerFixture(saveWithLayouts(["l1"]), null);
    f.manager.open();
    expect(f.manager.isOpen()).toBe(false);
    f.host.setActiveId("l1");
    f.manager.open();
    expect(f.manager.isOpen()).toBe(true);
    f.manager.open();
    expect(f.manager.isOpen()).toBe(true);
    f.manager.close();
  });

  it("hides the editor chrome while the panel is open and restores it on close", () => {
    const f = managerFixture(saveWithLayouts(["l1"]), "l1");
    const overlay = vi.mocked(f.host.setOverlayOpen);
    f.manager.open();
    expect(overlay).toHaveBeenLastCalledWith(true);
    f.manager.close();
    expect(overlay).toHaveBeenLastCalledWith(false);

    // Deleting the last layout closes the panel silently and still restores it.
    f.manager.open();
    expect(overlay).toHaveBeenLastCalledWith(true);
    const inner = f.manager as unknown as { remove(): void };
    inner.remove();
    overlay.mockClear();
    inner.remove();
    expect(overlay).toHaveBeenLastCalledWith(false);
  });

  it("ignores edit, rename, duplicate and delete without a selection", () => {
    const f = managerFixture(saveWithLayouts(["l1"]), null);
    const inner = f.manager as unknown as {
      edit(): void;
      renameSelected(): void;
      duplicate(): void;
      remove(): void;
    };
    inner.edit();
    inner.renameSelected();
    inner.duplicate();
    inner.remove();
    expect(f.host.openInEditor).not.toHaveBeenCalled();
    expect(f.manager.isRenaming()).toBe(false);
  });

  it("ignores edit for a missing layout", () => {
    const f = managerFixture(saveWithLayouts(["l1"]), "missing");
    f.manager.open();
    (f.manager as unknown as { edit(): void }).edit();
    expect(f.host.openInEditor).not.toHaveBeenCalled();
    f.manager.close();
  });

  it("opens rename once and ignores a second request", () => {
    const f = managerFixture(saveWithLayouts(["l1"]), "l1");
    f.manager.open();
    const inner = f.manager as unknown as { renameSelected(): void };
    inner.renameSelected();
    expect(f.manager.isRenaming()).toBe(true);
    inner.renameSelected();
    expect(f.manager.isRenaming()).toBe(true);
    f.manager.close();
  });

  it("reports a failed create without committing", () => {
    const original = cfg();
    setStructuresConfig(structuresFixture({ maxSavedLayouts: 1 }));
    try {
      const f = managerFixture(saveWithLayouts(["l1"]), "l1");
      f.manager.open();
      (f.manager as unknown as { createNew(): void }).createNew();
      expect(f.host.commit).not.toHaveBeenCalled();
      expect(f.getSave().defense.layouts).toHaveLength(1);
      f.manager.close();
    } finally {
      setStructuresConfig(original);
    }
  });

  it("deletes the last layout and falls back to the base", () => {
    const f = managerFixture(saveWithLayouts(["l1"]), "l1");
    f.manager.open();
    const inner = f.manager as unknown as { remove(): void };
    inner.remove();
    inner.remove();
    expect(f.getSave().defense.layouts).toEqual([]);
    expect(f.getActive()).toBeNull();
    expect(f.manager.isOpen()).toBe(false);
  });

  it("keeps a failed delete open and leaves the selection alone", () => {
    const f = managerFixture(saveWithLayouts(["l1"]), "missing");
    f.manager.open();
    const inner = f.manager as unknown as { remove(): void };
    inner.remove();
    inner.remove();
    expect(f.manager.isOpen()).toBe(true);
    expect(f.getSave().defense.layouts).toHaveLength(1);
  });

  it("switches to the next layout after deleting the active one", () => {
    const f = managerFixture(saveWithLayouts(["l1", "l2"]), "l1");
    f.manager.open();
    const inner = f.manager as unknown as { remove(): void };
    inner.remove();
    inner.remove();
    expect(f.getSave().defense.layouts.map((l) => l.id)).toEqual(["l2"]);
    expect(f.getActive()).toBe("l2");
  });

  it("leaves an existing active layout alone, and handles a null active id", () => {
    const f = managerFixture(saveWithLayouts(["l1", "l2"]), "l1");
    const inner = f.manager as unknown as { afterActiveLayoutRemoved(): void };
    inner.afterActiveLayoutRemoved();
    expect(f.getActive()).toBe("l1");
    f.host.setActiveId(null);
    inner.afterActiveLayoutRemoved();
    expect(f.getActive()).toBe("l1");
  });
});

describe("FortifyLayoutsPanel edge branches", () => {
  it("ignores an unknown button and dims disabled buttons", () => {
    const scene = fakeScene();
    const panel = new FortifyLayoutsPanel(
      asScene(scene),
      {
        onSelect: vi.fn(),
        onEdit: vi.fn(),
        onNew: vi.fn(),
        onRename: vi.fn(),
        onDuplicate: vi.fn(),
        onDelete: vi.fn(),
        onClearAll: vi.fn(),
        onClose: vi.fn(),
      },
      () => undefined,
    );
    panel.update({
      rows: [],
      max: 8,
      activeId: null,
      selectedId: null,
      confirmDelete: false,
      message: "",
    });
    const inner = panel as unknown as {
      enable(id: string, on: boolean): void;
      buttons: Record<
        string,
        { label: { obj: { callsTo(method: string): unknown[][] } } }
      >;
    };
    inner.enable("missing", true);
    expect(inner.buttons.edit?.label.obj.callsTo("setAlpha")).toContainEqual([
      0.4,
    ]);
    panel.destroy();
  });
});

describe("FortifyUi route toggle", () => {
  it("shows the current mode beside the hint and calls its handler", () => {
    const scene = fakeScene();
    const handlers = uiHandlers();
    const roots: Phaser.GameObjects.GameObject[] = [];
    const ui = new FortifyUi(asScene(scene), cfg(), handlers, (go) =>
      roots.push(go),
    );
    const inner = ui as unknown as {
      root: Phaser.GameObjects.Container;
      routeBtn: Button;
      hintText: Phaser.GameObjects.Text;
    };
    for (const [routeMode, label] of [
      ["on", "Routes: On"],
      ["off", "Routes: Off"],
      ["targets", "Targets only"],
    ] as const) {
      ui.update(uiView({ routeMode, hint: "Blocked by a rock" }));
      expect(inner.routeBtn.label.text).toBe(label);
      expect(
        (inner.hintText as unknown as FakeGameObject).callsTo("setText").at(-1),
      ).toEqual(["Blocked by a rock"]);
      const target = ui.tapTargets().route!;
      expect(target.y).toBeGreaterThan(
        fortifyLayout().viewportY + fortifyLayout().viewportH,
      );
      inner.routeBtn.tap.zone.emit("pointerup");
    }
    expect(handlers.onCycleRoute).toHaveBeenCalledTimes(3);
    expect(roots).toEqual([inner.root]);
    expect(inner.routeBtn.box.g.parentContainer).toBe(inner.root);
    ui.destroy();
  });
});

describe("FortifyUi edge branches", () => {
  it("cuts a long sandbox name, toggles mode and arms the active palette card", () => {
    const scene = fakeScene();
    const handlers = uiHandlers();
    const ui = new FortifyUi(asScene(scene), cfg(), handlers, () => undefined);
    ui.update(uiView());
    const tabs = (
      ui as unknown as {
        tabs: { taps: Array<{ zone: Phaser.GameObjects.Rectangle }> };
      }
    ).tabs;
    tabs.taps[0]!.zone.emit("pointerup");
    expect(handlers.onToggleMode).not.toHaveBeenCalled();
    tabs.taps[1]!.zone.emit("pointerup");
    expect(handlers.onToggleMode).toHaveBeenCalledTimes(1);

    ui.update(
      uiView({
        sandbox: { name: "A very long sandbox layout name" },
        palette: [
          { typeId: "palisade", cost: 8, armed: false },
          { typeId: "wall", cost: 13, armed: true },
        ],
      }),
    );
    const cards = (
      ui as unknown as {
        paletteCards: Array<{ tap: { zone: Phaser.GameObjects.Rectangle } }>;
      }
    ).paletteCards;
    cards[0]!.tap.zone.emit("pointerup");
    cards[1]!.tap.zone.emit("pointerup");
    expect(handlers.onArm).toHaveBeenNthCalledWith(1, "palisade");
    expect(handlers.onArm).toHaveBeenNthCalledWith(2, null);
    ui.destroy();
  });

  it("hides the editor chrome and shows it again", () => {
    const scene = fakeScene();
    const ui = new FortifyUi(
      asScene(scene),
      cfg(),
      uiHandlers(),
      () => undefined,
    );
    const root = (ui as unknown as { root: { visible: boolean } }).root;
    expect(root.visible).toBe(true);
    ui.setChromeVisible(false);
    expect(root.visible).toBe(false);
    ui.setChromeVisible(true);
    expect(root.visible).toBe(true);
    ui.destroy();
  });

  it("shows cap-spend buttons only for carried materials and calls their handlers", () => {
    const scene = fakeScene();
    const handlers = uiHandlers();
    const ui = new FortifyUi(asScene(scene), cfg(), handlers, () => undefined);
    ui.update(uiView({ stone: 2, mortar: 1, resin: 1 }));
    const targets = ui.tapTargets();
    expect(targets.stone).toBeDefined();
    expect(targets.mortar).toBeDefined();
    expect(targets.resin).toBeDefined();
    const inner = ui as unknown as {
      stoneCapBtn: { tap: { zone: Phaser.GameObjects.Rectangle } };
      mortarCapBtn: { tap: { zone: Phaser.GameObjects.Rectangle } };
      resinCapBtn: { tap: { zone: Phaser.GameObjects.Rectangle } };
    };
    inner.stoneCapBtn.tap.zone.emit("pointerup");
    inner.mortarCapBtn.tap.zone.emit("pointerup");
    inner.resinCapBtn.tap.zone.emit("pointerup");
    expect(handlers.onSpendStone).toHaveBeenCalledTimes(1);
    expect(handlers.onSpendMortar).toHaveBeenCalledTimes(1);
    expect(handlers.onSpendResin).toHaveBeenCalledTimes(1);
    ui.update(uiView({ stone: 0, mortar: 0, resin: 0 }));
    expect(ui.tapTargets().stone).toBeUndefined();
    expect(ui.tapTargets().mortar).toBeUndefined();
    expect(ui.tapTargets().resin).toBeUndefined();
    ui.update(
      uiView({
        stone: 1,
        mortar: 1,
        resin: 1,
        sandbox: { name: "S" },
      }),
    );
    expect(ui.tapTargets().stone).toBeUndefined();
    expect(ui.tapTargets().mortar).toBeUndefined();
    expect(ui.tapTargets().resin).toBeUndefined();
    ui.update(uiView({ resin: 1, trapChargeDiscount: true }));
    expect(ui.tapTargets().resin).toBeUndefined();
    ui.destroy();
  });

  it("uses sandbox labels for a free card and a free upgrade", () => {
    const scene = fakeScene();
    const ui = new FortifyUi(
      asScene(scene),
      cfg(),
      uiHandlers(),
      () => undefined,
    );
    ui.update(
      uiView({
        sandbox: { name: "Sandbox" },
        card: {
          title: "Palisade · L1",
          detail: "HP 120/120",
          refund: 0,
          hpRatio: 1,
          repairCost: 0,
          rebuildCost: null,
          upgrade: { cost: 20, toLevel: 2, locked: null },
        },
      }),
    );
    const inner = ui as unknown as {
      sellBtn: { label: { text: string } };
      upgradeBtn: { label: { text: string } };
    };
    expect(inner.sellBtn.label.text).toBe("Remove");
    expect(inner.upgradeBtn.label.text).toBe("To L2");
    ui.destroy();
  });
});

describe("fortifySceneView edge branches", () => {
  it("falls back when the yard building or its next cost is missing", () => {
    const scene = fakeScene();
    const save = createNewSave();
    const ctl = new FortifyController(cfg(), save, () => undefined);
    setDataStore(
      scene.registry as unknown as Parameters<typeof setDataStore>[0],
      { buildings: {} } as never,
    );
    const noYard = fortifyUiView({
      routeMode: "on",
      ctl,
      registry: scene.registry as unknown as Phaser.Data.DataManager,
      sandbox: null,
      hint: "",
    });
    expect(noYard.yardMax).toBe(0);
    expect(noYard.yardUpgradeCost).toBeNull();
    expect(noYard.resin).toBe(0);
    expect(noYard.trapChargeDiscount).toBe(false);

    setDataStore(
      scene.registry as unknown as Parameters<typeof setDataStore>[0],
      {
        buildings: {
          yard: { maxLevel: 3, costByLevel: [], effect: "" },
        },
      } as never,
    );
    const noCost = fortifyUiView({
      routeMode: "on",
      ctl,
      registry: scene.registry as unknown as Phaser.Data.DataManager,
      sandbox: null,
      hint: "",
    });
    expect(noCost.yardUpgradeCost).toBeNull();
    expect(noCost.stone).toBe(0);
    expect(noCost.mortar).toBe(0);

    const stocked = new FortifyController(
      cfg(),
      {
        ...save,
        materials: { stone: 2, mortar: 3, resin: 2 },
        caps: { trapChargeDiscount: true },
      },
      () => undefined,
    );
    const view = fortifyUiView({
      routeMode: "on",
      ctl: stocked,
      registry: scene.registry as unknown as Phaser.Data.DataManager,
      sandbox: null,
      hint: "",
    });
    expect(view.stone).toBe(2);
    expect(view.mortar).toBe(3);
    expect(view.resin).toBe(2);
    expect(view.trapChargeDiscount).toBe(true);
  });

  it("uses free sandbox prices and fills missing charges and cooldown", () => {
    const save = createNewSave();
    const structures: PlacedStructure[] = [
      {
        uid: "t1",
        typeId: "spike_trap",
        tileX: 0,
        tileY: 6,
        level: 1,
        hp: 0,
      },
    ];
    const ctl = new FortifyController(
      cfg(),
      { ...save, defense: { ...save.defense, structures } },
      () => undefined,
    );
    ctl.select("t1");
    const trap = ctl.selected()!;
    const free = fortifyCardView(ctl, trap, true);
    expect(free.refund).toBe(0);
    expect(free.repairCost).toBe(0);
    expect(free.detail).toContain("Uses 12/12");

    const base = cfg();
    const custom = {
      ...base,
      types: {
        ...base.types,
        arrow_turret: {
          ...base.types.arrow_turret,
          levels: base.types.arrow_turret.levels.map((level) => ({
            ...level,
            cooldownMs: undefined,
          })),
        },
      },
    };
    setStructuresConfig(custom);
    try {
      const turret: PlacedStructure = {
        uid: "a1",
        typeId: "arrow_turret",
        tileX: 1,
        tileY: 6,
        level: 1,
        hp: 90,
      };
      const turretCtl = new FortifyController(
        custom,
        { ...save, defense: { ...save.defense, structures: [turret] } },
        () => undefined,
      );
      turretCtl.select("a1");
      expect(fortifyCardView(turretCtl, turret, false).detail).toContain("dps");
    } finally {
      setStructuresConfig(base);
    }
  });
});

describe("fortify inspector hint", () => {
  it("shows tonight's repair quote only after an inspection", () => {
    const save = createNewSave();
    expect(fortifyInspectorHint(save, 12, false)).toBe("");
    expect(
      fortifyInspectorHint(
        { ...save, flags: ["activity_fortify_inspected"] },
        12,
        true,
      ),
    ).toBe("");
    expect(
      fortifyInspectorHint(
        { ...save, flags: ["activity_fortify_inspected"] },
        12,
        false,
      ),
    ).toBe("Inspector: repairs cost 12g tonight");
    expect(
      fortifyInspectorHint(
        { ...save, flags: ["activity_fortify_inspected"] },
        0,
        false,
      ),
    ).toBe("Inspector: the yard is sound");
  });
});

describe("fortify paint and art edge branches", () => {
  it("draws a blast without a minimum range", () => {
    const base = cfg();
    const custom = {
      ...base,
      types: {
        ...base.types,
        catapult: {
          ...base.types.catapult,
          levels: base.types.catapult.levels.map((level) => ({
            ...level,
            minRangeWu: undefined,
          })),
        },
      },
    };
    setStructuresConfig(custom);
    try {
      const g = fakeGameObject("graphics");
      paintRangePreview(g as unknown as Phaser.GameObjects.Graphics, {
        registry: {
          get: () => undefined,
        } as unknown as Phaser.Data.DataManager,
        typeId: "catapult",
        level: 1,
        tile: { tileX: 6, tileY: 12 },
      });
      expect(g.callsTo("strokeCircle")).toHaveLength(2);
    } finally {
      setStructuresConfig(base);
    }
  });

  it("dims the structure that is being moved", () => {
    const scene = fakeScene();
    const layer = scene.add.layer!();
    const art = new Map();
    const structure: PlacedStructure = {
      uid: "s1",
      typeId: "palisade",
      tileX: 1,
      tileY: 6,
      level: 1,
      hp: 120,
    };
    syncStructureArt(
      asScene(scene),
      layer as unknown as Phaser.GameObjects.Layer,
      art,
      {
        cfg: cfg(),
        registry: scene.registry as unknown as Phaser.Data.DataManager,
        structures: [structure],
        movingUid: "s1",
      },
    );
    expect(art.get("s1")?.alpha).toBe(0.45);
  });
});
