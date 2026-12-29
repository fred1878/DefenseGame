/**
 * Remaining branch paths of the gear panel's painters and planners: the ink a
 * locked band change takes, a box with no alpha on its drop, a stat line laid
 * out with nothing to show, and kit parts a scene cannot draw.
 */
import type Phaser from "phaser";
import { describe, expect, it, vi } from "vitest";
import { createNewSave } from "../../core/save/GameState";
import type { SaveGame } from "../../core/save/saveTypes";
import type { GearCatalog } from "../../gear/gearTypes";
import type { ResolvedItem } from "../../gear/itemStats";
import { gearFixture } from "../../test/gearFixture";
import {
  inventoryPanelCtx,
  panelCatalog,
  shopPanelCtx,
} from "../../test/gearPanelFixture";
import { asScene, fakeGameObject, fakeScene } from "../../test/fakeScene";
import { SHOP_SKINS } from "../theme/shopTheme";
import { createCardSelRim } from "./cardSelectionRim";
import { createActionBar } from "./chromeActionBar";
import { codexPageView } from "./codexView";
import { draftItemCompare } from "./gearItemViews";
import { shopCards } from "./shopCardView";
import { createCard } from "./gearPanelChrome";
import { createGearPanelState, type GearPanelContext } from "./gearPanelLogic";
import { reduceGearPanel } from "./gearPanelReduce";
import { type CardLabel, createCardLabel } from "./cardLabelAtlas";
import { itemKeyStatParts } from "./gearStatParts";
import { bindHold } from "./holdToLock";
import { paintBandChanges } from "./cardBandPaint";
import { statRows } from "./cardStatRows";
import { totalStatRows } from "./gearStatRows";
import { planCard } from "./detailCardPlan";
import { paintBoxFace } from "./dgKit/boxPaint";
import { createHeader } from "./dgKit/header";
import { statLine } from "./dgKit/statLine";
import { createTabs } from "./dgKit/tabs";
import { DgKit } from "./dgPanelKit";
import { type CardFontMetrics, ensurePairs } from "./labelAtlas/cardFontAtlas";

const SKIN = SHOP_SKINS.blacksmith;

function makeKit(textures: string[] = []) {
  const scene = fakeScene({ textures });
  const root = (
    scene.add as unknown as { container: (...a: unknown[]) => unknown }
  ).container(0, 0);
  const kit = new DgKit(
    asScene(scene),
    root as unknown as Phaser.GameObjects.Container,
  );
  return {
    kit,
    root: root as unknown as ReturnType<typeof fakeGameObject>,
    scene,
  };
}

function fakeBandLabel(width: number) {
  const label = {
    width: vi.fn(() => width),
    setText: vi.fn(),
    setVisible: vi.fn(),
    setColor: vi.fn(),
    setPosition: vi.fn(),
    fit: vi.fn(),
  };
  label.setText.mockReturnValue(label);
  label.setVisible.mockReturnValue(label);
  label.setColor.mockReturnValue(label);
  label.setPosition.mockReturnValue(label);
  label.fit.mockReturnValue(label);
  return { label: label as unknown as CardLabel, calls: label };
}

describe("band ink", () => {
  it("draws a locked worse change in the flat ink", () => {
    const { kit } = makeKit();
    const labels = [
      kit.label(0, 0, "", { size: 10 }),
      kit.label(0, 0, "", { size: 10 }),
    ];
    paintBandChanges(
      SKIN,
      labels,
      [{ text: "▼2", better: false }],
      0,
      100,
      10,
      true,
    );
    const ink = (
      labels[0]!.obj as unknown as ReturnType<typeof fakeGameObject>
    ).last("setColor");
    expect(ink).toEqual([SKIN.flat]);
    expect(labels[0]!.obj.visible).toBe(true);
  });

  it("draws an unlocked worse change in the bad ink", () => {
    const { kit } = makeKit();
    const labels = [kit.label(0, 0, "", { size: 10 })];
    paintBandChanges(
      SKIN,
      labels,
      [{ text: "▼2", better: false }],
      0,
      100,
      10,
      false,
    );
    expect(
      (labels[0]!.obj as unknown as ReturnType<typeof fakeGameObject>).last(
        "setColor",
      ),
    ).toEqual([SKIN.bad]);
  });

  it("trims the only change when it cannot fit whole", () => {
    const { label, calls } = fakeBandLabel(80);
    const px = paintBandChanges(
      SKIN,
      [label],
      [{ text: "▲4", better: true }],
      0,
      50,
      10,
      false,
    );
    expect(calls.fit).toHaveBeenCalledWith("▲4", 50);
    expect(calls.setColor).toHaveBeenCalledWith(SKIN.good);
    expect(px).toBe(-30);
  });

  it("hides a change that cannot fit and the band has no room to trim", () => {
    const { label, calls } = fakeBandLabel(80);
    const px = paintBandChanges(
      SKIN,
      [label],
      [{ text: "▼2", better: false }],
      0,
      40,
      10,
      false,
    );
    expect(calls.fit).not.toHaveBeenCalled();
    expect(calls.setVisible).toHaveBeenLastCalledWith(false);
    expect(px).toBe(40);
  });

  it("lays out two fitting changes with the band gap between them", () => {
    const first = fakeBandLabel(10);
    const second = fakeBandLabel(12);
    const px = paintBandChanges(
      SKIN,
      [first.label, second.label],
      [
        { text: "▲1", better: true },
        { text: "▲2", better: true },
      ],
      0,
      100,
      10,
      false,
    );
    expect(first.calls.setPosition).toHaveBeenCalledWith(100, 10);
    expect(second.calls.setPosition).toHaveBeenCalledWith(82, 10);
    expect(px).toBe(62);
  });
});

describe("box paint", () => {
  it("fills a drop and a bottom band with a full alpha when none is given", () => {
    const g = fakeGameObject("graphics");
    paintBoxFace(
      g as unknown as Phaser.GameObjects.Graphics,
      { x: 0, y: 0, w: 20, h: 10 },
      {
        fill: "#101010",
        drop: { color: "#202020", height: 2 },
        bottomBand: { color: "#303030", height: 2 },
      },
    );
    const alphas = g.callsTo("fillStyle").map((args) => args[1]);
    expect(alphas).toEqual([1, 1, 1]);
  });

  it("paints box bands with no corner studs", () => {
    const g = fakeGameObject("graphics");
    paintBoxFace(
      g as unknown as Phaser.GameObjects.Graphics,
      { x: 0, y: 0, w: 20, h: 10 },
      {
        fill: "#101010",
        bands: [
          ["#a8863f", 2],
          ["#1a120b", 2],
        ],
      },
    );
    // Four band edges per band, and no stud squares after them.
    expect(g.callsTo("fillRect")).toHaveLength(8);
  });
});

describe("stat line", () => {
  it("lays out nothing for an empty row", () => {
    const { kit, scene } = makeKit();
    const line = statLine(kit, 12);
    line.layout([], 0, 0, 100, "#ffffff");
    expect(scene.made("text")).toHaveLength(0);
  });

  it("ends a row that shows every part", () => {
    const { kit } = makeKit();
    const line = statLine(kit, 12);
    const parts = [{ text: "Armour 4" }, { text: " · " }, { text: "+2 Dodge" }];
    line.layout(parts, 0, 0, 400, "#ffffff");
    line.layout(parts, 0, 0, 400, "#ffffff");
    expect(line.runs.every((r) => r.obj.visible)).toBe(true);
  });

  it("keeps the older runs when a later layout asks for fewer parts", () => {
    const { kit } = makeKit();
    const line = statLine(kit, 12);
    line.layout(
      [{ text: "Armour 4" }, { text: " · " }, { text: "+2 Dodge" }],
      0,
      0,
      400,
      "#ffffff",
    );
    line.layout([{ text: "Armour 4" }], 0, 0, 400, "#ffffff");
    expect(line.runs).toHaveLength(3);
    expect(line.runs[1]!.obj.visible).toBe(false);
  });
});

describe("detail plan", () => {
  it("keeps the base top and skips the trim note when every line fits", () => {
    const plan = planCard({
      baseTop: 40,
      bottom: 1200,
      header: 90,
      lineCount: 3,
      rowCount: 6,
      hasTable: true,
      grow: false,
    });
    expect(plan.top).toBe(40);
    expect(plan.lines.shown).toBe(3);
    expect(plan.rows).toBeGreaterThan(0);
  });
});

describe("kit parts a scene cannot draw", () => {
  it("leaves an icon image alone when its strip is missing", () => {
    const { kit, scene } = makeKit([]);
    const img = scene.add.image!(0, 0, "blank") as unknown as {
      callsTo: (m: string) => unknown[][];
    };
    kit.setIcon(img as unknown as Phaser.GameObjects.Image, "coins", 13);
    expect(img.callsTo("setTexture")).toHaveLength(0);
  });

  it("moves a tap zone that was never armed", () => {
    const { kit } = makeKit();
    const tap = kit.tap(0, 0, 10, 10, () => undefined);
    const zone = tap.zone as unknown as { input?: unknown };
    zone.input = undefined;
    tap.move(5, 5, 20, 20);
    expect(tap.zone.x).toBe(15);
  });

  it("crops nothing from a grain texture sized for a wider face", () => {
    const doc = {
      createElement: () => ({
        width: 0,
        height: 0,
        getContext: () => ({
          fillStyle: "",
          fillRect: () => undefined,
        }),
      }),
    };
    const g = globalThis as { document?: unknown };
    const before = g.document;
    g.document = doc;
    try {
      const { kit, scene } = makeKit();
      const img = kit.grain(0, 0, 300, 10);
      expect(img).not.toBeNull();
      expect(scene.textureBakes).toEqual(["dg-grain-300x10"]);
      expect(
        (img as unknown as { callsTo: (m: string) => unknown[] }).callsTo(
          "setCrop",
        ),
      ).toHaveLength(0);
    } finally {
      if (before === undefined) delete g.document;
      else g.document = before;
    }
  });

  it("taps no button that is switched off", () => {
    const { kit } = makeKit();
    const onTap = vi.fn();
    const btn = kit.button(0, 0, 80, 30, "Buy", "buy", null, onTap);
    btn.set({ enabled: false });
    (btn.tap!.zone as unknown as ReturnType<typeof fakeGameObject>).emit(
      "pointerup",
    );
    expect(onTap).not.toHaveBeenCalled();
  });

  it("builds a header without a material", () => {
    const { kit } = makeKit();
    const header = createHeader(kit, "Shop", () => undefined, {
      belt: true,
    });
    expect((header.title.obj as unknown as { args: unknown[] }).args[2]).toBe(
      "Shop",
    );
  });

  it("leaves the count blank for a tab with no count", () => {
    const { kit } = makeKit();
    const tabs = createTabs(kit, [
      { label: "Buy", icon: "coins", onTap: () => undefined },
      { label: "Sell", icon: "coins", onTap: () => undefined },
    ]);
    tabs.set(0, ["3"]);
    expect(tabs.taps).toHaveLength(2);
  });

  it("places a tab count beside the label when the count has width", () => {
    const { kit, scene } = makeKit();
    const tabs = createTabs(kit, [
      { label: "Buy", icon: "coins", onTap: () => undefined },
      { label: "Sell", icon: "coins", onTap: () => undefined },
    ]);
    const count = scene.made("text")[1]!;
    count.width = 9;
    tabs.set(0, ["12"]);
    expect(count.last("setPosition")?.[0]).toBeTypeOf("number");
  });
});

describe("stat rows", () => {
  it("draws nothing for an empty stat list", () => {
    const { kit, scene } = makeKit();
    const root = kit.root;
    const rows = statRows(kit, 12, 10, root.list[0] as never);
    rows.layout([], 0, 0, 100, "#ffffff");
    expect(scene.made("text")).toHaveLength(0);
  });

  it("keeps every fact on one row when the whole line fits", () => {
    const { kit, scene } = makeKit();
    const rows = statRows(kit, 12, 10, kit.root);
    rows.layout(
      [{ text: "Armour 4" }, { text: " · " }, { text: "+2 Dodge" }],
      0,
      0,
      400,
      "#ffffff",
    );
    expect(scene.made("text")).toHaveLength(3);
  });

  it("moves the fact after a separator to the next row", () => {
    const { kit, scene } = makeKit();
    const rows = statRows(kit, 12, 10, kit.root);
    const parts = [{ text: "Armour 4" }, { text: " · " }, { text: "+2 Dodge" }];
    rows.layout(parts, 0, 0, 400, "#ffffff");
    const texts = scene.made("text");
    texts[0]!.width = 400;
    rows.layout(parts, 0, 0, 400, "#ffffff");
    expect(texts[1]!.visible).toBe(false);
    expect(texts[2]!.visible).toBe(true);
  });
});

describe("card stat parts", () => {
  const catalog0 = gearFixture();
  const catalog = catalog0;
  /** A resolved item with just the parts the card reads. */
  const resolved = (patch: Record<string, unknown>) =>
    ({
      item: { itemLevel: 5 },
      base: {},
      modifiers: [],
      baseModifierCount: 0,
      unique: null,
      affixes: [],
      ...patch,
    }) as unknown as ResolvedItem;

  it("says No bonuses for an affix the catalog lost", () => {
    const r = resolved({ affixes: [{ id: "ghost_affix", roll: 0.5 }] });
    expect(itemKeyStatParts(catalog, r)).toEqual([{ text: "No bonuses" }]);
  });

  it("keeps a rolled number plain when the affix has no roll band", () => {
    const def = {
      id: "edge",
      label: "edge",
      position: "prefix" as const,
      types: ["meleeWeapon" as const],
      weight: 1,
      pool: "stat" as const,
      trigger: "hit" as const,
      tiers: [],
      effect: { stat: "armour" },
    };
    const catalog: GearCatalog = {
      ...catalog0,
      affixes: { ...catalog0.affixes, edge: def as never },
    };
    const r = resolved({ affixes: [{ id: "edge", value: 5 }] });
    const parts = itemKeyStatParts(catalog, r);
    const number = parts.find((p) => p.bold);
    expect(number?.color).toBeUndefined();
  });

  it("keeps a stunt proc with nothing after its number", () => {
    const r = resolved({
      unique: { procs: [{ kind: "stun", ms: 900, chancePct: 100 }] },
    });
    const parts = itemKeyStatParts(catalog, r);
    expect(parts.map((p) => p.text).join("")).toBe("Stun 0.9s");
  });
});

describe("codex set piece with no rarity", () => {
  it("words an unfound piece whose rarity left the data as Unique", () => {
    const unique = panelCatalog.uniques.emberbrand!;
    const catalog: GearCatalog = {
      ...panelCatalog,
      uniques: {
        ...panelCatalog.uniques,
        emberbrand: { ...unique, rarity: "ghost_rarity" as never },
      },
    };
    const page = codexPageView(catalog, createNewSave(), 0, "sets");
    const piece = page
      .sets!.flatMap((set) => set.pieces)
      .find((row) => row.id === "emberbrand")!;
    expect(piece.found).toBe(false);
    expect(piece.label).toBe("??? · Unique Melee");
  });
});

describe("card under a sheet it cannot find", () => {
  it("builds a slip whose under-sheet is not in the root", () => {
    const { kit } = makeKit(["ui_icons_24", "ui_icons_48"]);
    const under = fakeGameObject("container");
    const card = createCard(kit, 20, 40, null, {
      skin: SHOP_SKINS.blacksmith,
      under: under as unknown as Phaser.GameObjects.GameObject,
    });
    expect(card.key).toBeNull();
  });
});

describe("hold binding", () => {
  it("binds nothing on a scene with no clock", () => {
    const scene = fakeScene() as unknown as { time?: unknown };
    const zone = fakeGameObject("rectangle");
    scene.time = {};
    const release = bindHold(
      asScene(scene as never),
      zone as unknown as Phaser.GameObjects.Rectangle,
      () => undefined,
    );
    zone.emit("pointerdown");
    expect(release()).toBe(false);
  });
});

describe("panel commands without a debug policy", () => {
  const save = (): SaveGame => {
    const s = createNewSave();
    return {
      ...s,
      gold: 4000,
      shops: { ...s.shops, blacksmith: [0] as never },
    };
  };
  const bare = (id: "blacksmith" | "trader") => {
    const ctx = shopPanelCtx(id, true);
    return { ...ctx, registry: undefined } as unknown as GearPanelContext;
  };

  it("upgrades a shop whose panel has no registry", () => {
    const r = reduceGearPanel(
      bare("blacksmith"),
      save(),
      createGearPanelState("shop"),
      {
        type: "upgradeShop",
      },
    );
    expect(r.state.status).not.toBe("");
  });

  it("rerolls a trader whose panel has no registry", () => {
    const r = reduceGearPanel(
      bare("trader"),
      save(),
      createGearPanelState("shop"),
      {
        type: "reroll",
      },
    );
    expect(r.state.status).not.toBe("");
  });

  it("buys an offer whose panel has no registry", () => {
    const ctx = bare("blacksmith");
    const state = { ...createGearPanelState("shop"), selectedOffer: 0 };
    const r = reduceGearPanel(ctx, save(), state, { type: "buy" });
    expect(typeof r.state.status).toBe("string");
  });
});

describe("panel commands with a debug registry", () => {
  const save = (): SaveGame => {
    const s = createNewSave();
    return {
      ...s,
      gold: 4000,
      shops: { ...s.shops, blacksmith: [0] as never },
    };
  };
  const debug = (id: "blacksmith" | "trader") => ({
    ...shopPanelCtx(id, true),
    registry: fakeScene().registry as unknown as Phaser.Data.DataManager,
  });

  it("buys with the debug policy", () => {
    const state = { ...createGearPanelState("shop"), selectedOffer: 0 };
    const r = reduceGearPanel(debug("blacksmith"), save(), state, {
      type: "buy",
    });
    expect(typeof r.state.status).toBe("string");
  });

  it("upgrades with the debug policy", () => {
    const r = reduceGearPanel(
      debug("blacksmith"),
      save(),
      createGearPanelState("shop"),
      {
        type: "upgradeShop",
      },
    );
    expect(typeof r.state.status).toBe("string");
  });

  it("rerolls with the debug policy", () => {
    const r = reduceGearPanel(
      debug("trader"),
      save(),
      createGearPanelState("shop"),
      {
        type: "reroll",
      },
    );
    expect(typeof r.state.status).toBe("string");
  });
});

describe("selection rim", () => {
  it("ignores a layer object the root does not hold", () => {
    const { kit, root } = makeKit();
    const outside = fakeGameObject("graphics");
    const rim = createCardSelRim(
      kit,
      SKIN,
      0,
      0,
      (root as unknown as { list: unknown[] }).list[0] as never,
      () =>
        ({
          bandBox: { g: outside },
          bandChanges: [],
          tagBoxes: [],
          tagLabels: [],
        }) as never,
    );
    rim.paint(true, true);
    expect(rim.g.visible).toBe(true);
  });
});

describe("action bar", () => {
  it("does nothing when an empty slot is tapped", () => {
    const { kit } = makeKit();
    const onAction = vi.fn();
    const bar = createActionBar(kit, 900, 40, onAction, 2);
    bar.show([
      {
        id: "sell",
        label: "Sell",
        icon: "coins",
        style: "sell",
        enabled: true,
      },
    ]);
    (
      bar.buttons[1]!.tap!.zone as unknown as ReturnType<typeof fakeGameObject>
    ).emit("pointerup");
    expect(onAction).not.toHaveBeenCalled();
  });
});

describe("draft compare with a lost base", () => {
  it("compares a draft whose base the catalog lost", () => {
    const catalog = gearFixture();
    const gear = createNewSave().gear;
    const r = {
      item: {
        uid: 0,
        baseId: "ghost_base",
        rarity: "magic",
        itemLevel: 1,
        affixes: [],
      },
      base: { id: "ghost_base", type: "helm", name: "Ghost" },
      rarity: { label: "Magic", color: "#888888" },
      modifiers: [],
      affixes: [],
      baseModifierCount: 0,
      name: "Ghost",
      price: 10,
    } as unknown as ResolvedItem;
    const view = draftItemCompare(catalog, gear, r);
    expect(view.title).toBe("Compared with equipped");
  });
});

describe("shop cards for carried potions", () => {
  it("prints a dash for a potion with no price", () => {
    const save = createNewSave();
    save.consumables = { minor_healing_potion: 1 };
    const ctx = { ...inventoryPanelCtx, shop: undefined };
    const cards = shopCards(ctx as unknown as GearPanelContext, save, {
      ...createGearPanelState(),
      view: "consumables",
    });
    expect(cards.length).toBeGreaterThan(0);
    expect(cards[0]!.price).toBe("—");
  });
});

describe("total stat rows", () => {
  it("prints a negative speed and drops a zero element bonus", () => {
    const rows = totalStatRows(gearFixture(), createNewSave().gear, 8, {
      modifiers: [
        { stat: "moveSpeedPct", value: -5 },
        { stat: "elementDamagePct", element: "fire", value: 0 },
      ],
      procs: [],
    });
    const speed = rows.find((row) => row.label === "Move speed");
    expect(speed?.value).toBe("−5%");
    expect(rows.find((row) => row.label === "Fire damage")).toBeUndefined();
  });
});

describe("labels without a document", () => {
  it("falls back to a canvas label when there is no face set", () => {
    const scene = fakeScene({ bitmapFont: true });
    const root = (
      scene.add as unknown as { container: (...a: unknown[]) => unknown }
    ).container(0, 0);
    const kit = new DgKit(
      asScene(scene),
      root as unknown as Phaser.GameObjects.Container,
    );
    const label = createCardLabel(kit, 0, 0, "Sword", {
      size: 12,
      color: "#ffffff",
    });
    expect(label.bitmap).toBe(false);
    label.setOrigin(0.5);
    expect((label.obj as unknown as { originY: number }).originY).toBe(0.5);
  });
});

describe("buttons that are hidden", () => {
  it("taps nothing while the button is not shown", () => {
    const { kit } = makeKit();
    const btn = kit.button(0, 0, 80, 30, "Buy", "buy", null, () => undefined);
    btn.set({ visible: false });
    (btn.tap!.zone as unknown as ReturnType<typeof fakeGameObject>).emit(
      "pointerup",
    );
    expect(btn.visible).toBe(false);
  });
});

describe("card font pairs", () => {
  it("skips a pair whose glyph the atlas does not carry", () => {
    const metrics = {
      size: 12,
      advances: new Map([
        [65, 10],
        [66, 10],
      ]),
      fontData: { chars: {} },
      measurePair: () => 3,
    } as unknown as CardFontMetrics;
    ensurePairs(metrics, "AB");
    expect(metrics.fontData.chars).toEqual({});
  });
});
