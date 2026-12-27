import type Phaser from "phaser";
import { afterEach, describe, expect, it, vi } from "vitest";
import { resolveItem } from "../../gear/itemStats";
import type { GearCatalog, ItemInstance } from "../../gear/gearTypes";
import { asScene, fakeScene } from "../../test/fakeScene";
import {
  owned,
  panelCatalog,
  panelSave,
  shopPanelCtx,
} from "../../test/gearPanelFixture";
import { createActionBar } from "./chromeActionBar";
import { createCardLabel } from "./cardLabelAtlas";
import { createDetailBox } from "./gearPanelDetail";
import { createGearPanelState } from "./gearPanelLogic";
import { itemKeyStatParts } from "./gearStatParts";
import { DgKit, fitText, statLine } from "./dgPanelKit";
import { ensureCardLabelFont } from "./labelAtlas/cardFontAtlas";
import { requestCards } from "./requestPanelLogic";
import { sellVerdict } from "./shopCardVerdict";
import { emptyDetail, shopCards } from "./shopPanelView";
import { createShopUpgradeSheet } from "./shopUpgradeSheet";
import { shopSkin } from "../theme/shopTheme";

const NAME = { size: 15, bold: true, color: "#93c5fd" } as const;

function makeKit(bitmapFont = false) {
  const scene = fakeScene({ bitmapFont });
  const root = (
    scene.add as unknown as {
      container: (...args: unknown[]) => unknown;
    }
  ).container(0, 0);
  const kit = new DgKit(
    asScene(scene),
    root as unknown as Phaser.GameObjects.Container,
  );
  return { scene, kit };
}

type Ctx = {
  font: string;
  fillStyle: string;
  textBaseline: string;
  fillText: () => void;
  measureText: (s: string) => {
    width: number;
    fontBoundingBoxAscent?: number;
    fontBoundingBoxDescent?: number;
  };
};

/** A 2D context that measures one em per glyph, or `width` for every glyph. */
function makeCtx(width?: number): Ctx {
  const px = (font: string) =>
    Number(/(\d+(?:\.\d+)?)px/.exec(font)?.[1] ?? 16);
  const ctx: Ctx = {
    font: "",
    fillStyle: "",
    textBaseline: "",
    fillText: () => undefined,
    measureText: (s: string) => ({
      width: width ?? [...s].length * px(ctx.font),
      fontBoundingBoxAscent: 0,
      fontBoundingBoxDescent: 0,
    }),
  };
  return ctx;
}

/** Install a document whose canvases hand out `context(nth)`. */
function installDocument(
  context: (nth: number) => Ctx | null = () => makeCtx(),
) {
  const g = globalThis as { document?: unknown };
  const before = g.document;
  let made = 0;
  g.document = {
    fonts: { check: () => true, load: () => Promise.resolve([]) },
    createElement: () => {
      const nth = made++;
      return {
        width: 0,
        height: 0,
        getContext: () => context(nth),
      };
    },
  };
  return {
    restore: () => {
      if (before === undefined) delete g.document;
      else g.document = before;
    },
  };
}

afterEach(() => {
  delete (globalThis as { document?: unknown }).document;
});

describe("action bar and button guards", () => {
  it("drops a tap on a slot that shows no action", () => {
    const { kit } = makeKit();
    const onAction = vi.fn();
    const bar = createActionBar(kit, 900, 44, onAction);
    // The second slot is empty until `show` names two actions.
    bar.buttons[1]!.tap.zone.emit("pointerup");
    expect(onAction).not.toHaveBeenCalled();
    bar.show([
      { id: "buy", label: "BUY", icon: "coins", style: "buy", enabled: true },
    ]);
    bar.buttons[0]!.tap.zone.emit("pointerup");
    expect(onAction).toHaveBeenCalledWith("buy");
  });

  it("ignores a tap on a disabled or hidden button", () => {
    const { kit } = makeKit();
    const onTap = vi.fn();
    const btn = kit.button(0, 0, 60, 24, "GO", "neutral", null, onTap);
    // `set` also parks the hit zone, so flip the flag the button's own guard
    // reads: the zone stays armed and the guard has to drop the tap.
    // `set` also parks the hit zone, so re-arm it and flip the flag the
    // button's own guard reads: the zone must still drop the tap.
    btn.set({ enabled: false });
    btn.tap.setEnabled(true);
    btn.tap.zone.emit("pointerup");
    expect(onTap).not.toHaveBeenCalled();
    btn.set({ enabled: true, visible: false });
    btn.tap.zone.emit("pointerup");
    expect(onTap).not.toHaveBeenCalled();
    btn.set({ visible: true });
    btn.tap.zone.emit("pointerup");
    expect(onTap).toHaveBeenCalledTimes(1);
  });

  it("steps a stat line whose last part is a dangling separator", () => {
    const { kit } = makeKit();
    const line = statLine(kit, 12);
    line.layout([{ text: "Armour" }, { text: " · " }], 10, 10, 400, "#ffffff");
    expect(line.runs).toHaveLength(2);
    expect(line.runs[1]!.obj.visible).toBe(false);
  });
});

describe("card label guards", () => {
  it("keeps a canvas Text when there is no document", () => {
    // No `document.fonts` means nothing to wait for, but there is also no
    // canvas to bake: the label falls back instead of throwing.
    delete (globalThis as { document?: unknown }).document;
    const { kit } = makeKit(true);
    expect(createCardLabel(kit, 0, 0, "Sword", NAME).bitmap).toBe(false);
  });

  it("skips every zero-width glyph when it adds the frames", () => {
    const doc = installDocument(() => makeCtx(0));
    try {
      const { kit } = makeKit(true);
      expect(createCardLabel(kit, 0, 0, "Sword", NAME).bitmap).toBe(true);
    } finally {
      doc.restore();
    }
  });

  it("measures a pair with an unknown glyph as zero", () => {
    const doc = installDocument();
    try {
      const { scene } = makeKit(true);
      const metrics = ensureCardLabelFont(asScene(scene), NAME);
      expect(metrics).not.toBeNull();
      expect(metrics!.measurePair!(0xffff, 0xfffe)).toBe(0);
    } finally {
      doc.restore();
    }
  });

  it("falls back to a canvas Text when the bitmap text cannot take a tint", () => {
    const doc = installDocument();
    try {
      const { scene, kit } = makeKit(true);
      const add = scene.add as unknown as Record<
        string,
        (...args: unknown[]) => unknown
      >;
      // The scene's `add` is a proxy that answers every name, so replace it.
      (scene as unknown as { add: unknown }).add = {
        bitmapText: () => ({
          setText: () => undefined,
          setOrigin: () => undefined,
          setVisible: () => undefined,
          setAlpha: () => undefined,
          setPosition: () => undefined,
          setFontSize: () => undefined,
          setLetterSpacing: () => undefined,
          setFont: () => undefined,
          destroy: () => undefined,
          x: 0,
          y: 0,
          width: 0,
          height: 0,
          visible: true,
        }),
        text: add.text,
      };
      expect(createCardLabel(kit, 0, 0, "Sword", NAME).bitmap).toBe(false);
    } finally {
      doc.restore();
    }
  });

  it("keeps a label's own size when asked for it again", () => {
    const { kit } = makeKit();
    const label = createCardLabel(kit, 0, 0, "Sword", { ...NAME, size: 12 });
    const t = label.obj as unknown as {
      style?: { fontSize?: string };
      last: (m: string) => unknown;
    };
    t.style = { fontSize: "12px" };
    label.setSize(12);
    expect(t.last("setFontSize")).toBeUndefined();
    label.setSize(14);
    expect(t.last("setFontSize")).toEqual([14]);
  });

  it("centres a bitmap label asked for one origin value", () => {
    const doc = installDocument();
    try {
      const { kit } = makeKit(true);
      const label = createCardLabel(kit, 0, 0, "Sword", NAME);
      label.setOrigin(5);
      const obj = label.obj as unknown as { last: (m: string) => unknown };
      expect(obj.last("setOrigin")).toEqual([5, 5]);
    } finally {
      doc.restore();
    }
  });

  it("keeps the atlas face when the bold one cannot be built", () => {
    const doc = installDocument();
    try {
      const { scene, kit } = makeKit(true);
      // A regular-face size no other label baked, so the bold face really has
      // to be built.
      const label = createCardLabel(kit, 0, 0, "Sword", {
        size: 21,
        color: "#93c5fd",
      });
      const textures = scene.textures as unknown as {
        addCanvas: (...args: unknown[]) => unknown;
      };
      const bake = textures.addCanvas;
      textures.addCanvas = () => null;
      label.setFontStyle("bold");
      expect(label.bitmap).toBe(true);
      const obj = label.obj as unknown as { last: (m: string) => unknown };
      expect(obj.last("setFont")).toBeUndefined();
      // A face that can be built switches the label to it.
      textures.addCanvas = bake;
      const other = createCardLabel(kit, 0, 0, "Sword", {
        size: 22,
        color: "#93c5fd",
      });
      other.setFontStyle("bold");
      expect(
        (other.obj as unknown as { last: (m: string) => unknown }).last(
          "setFont",
        ),
      ).toBeDefined();
    } finally {
      doc.restore();
    }
  });

  it("moves a bare ellipsis into the place of the separator before it", () => {
    const doc = installDocument();
    try {
      const { kit } = makeKit(true);
      const line = statLine(kit, 12);
      line.layout(
        [{ text: "A" }, { text: " · " }, { text: "BBBBB" }],
        0,
        0,
        56,
        "#ffffff",
      );
      expect(line.runs[2]!.text).toBe("…");
      expect(line.runs[1]!.visible).toBe(false);
      expect(line.runs[2]!.x).toBe(line.runs[0]!.x + line.runs[0]!.width());
    } finally {
      doc.restore();
    }
  });

  it("marks a wrapped line whose own word overflows", () => {
    const { kit } = makeKit();
    const label = createCardLabel(kit, 0, 0, "", {
      size: 12,
      color: "#ffffff",
    });
    const live = label.obj as unknown as {
      style: { fontSize: number; fontFamily: string };
      context: { measureText: (s: string) => { width: number } };
    };
    live.style = { fontSize: 12, fontFamily: "Pixelify Sans" };
    live.context = {
      measureText: (s: string) => ({ width: [...s].length * 10 }),
    };
    // 50 px fits five characters: a ten-letter word has to end in "…".
    expect(label.wrap("aaaaaaaaaa bb", 50, 2)).toBe(false);
    expect(label.text).toContain("…");
  });

  it("leaves text with no font family alone", () => {
    const { scene } = makeKit();
    const t = scene.add.text!(0, 0, "", {});
    const live = t as unknown as {
      style: { fontSize: number; fontFamily?: string };
      context: { measureText: () => { width: number } };
      text: string;
    };
    live.style = { fontSize: 12, fontFamily: "Pixelify Sans" };
    live.context = { measureText: () => ({ width: 10 }) };
    // The first call records the fit; the second compares its font, which the
    // style may have lost in between (a rebuilt Text, a cleared face).
    fitText(t as unknown as Phaser.GameObjects.Text, "abc", 100);
    delete live.style.fontFamily;
    expect(fitText(t as unknown as Phaser.GameObjects.Text, "abc", 100)).toBe(
      "abc",
    );
  });
});

type Step = { text: string };

describe("card and detail guards", () => {
  it("draws a ramp affix on the card", () => {
    const catalog: GearCatalog = {
      ...panelCatalog,
      affixes: {
        ...panelCatalog.affixes,
        climbing: {
          id: "climbing",
          label: "Climbing",
          position: "suffix",
          types: ["helm"],
          weight: 1,
          effect: {
            stat: "maxHp",
            ramp: {
              source: "consecutiveHit",
              perStack: 1,
              maxStacks: 4,
              decayMs: 4000,
            },
          },
          tiers: [{ minItemLevel: 1, min: 1, max: 1 }],
        } as never,
      },
    };
    const item: ItemInstance = owned(1, "iron_helm", {
      rarity: "magic",
      itemLevel: 5,
      affixes: [{ id: "climbing", value: 1 }],
    });
    const parts = itemKeyStatParts(catalog, resolveItem(catalog, item)!);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.some((p) => p.text.length > 0)).toBe(true);
  });

  it("ends a detail line whose first run used every pixel", () => {
    const { scene, kit } = makeKit();
    const add = scene.add as unknown as Record<
      string,
      (...args: unknown[]) => unknown
    >;
    // A stand-in Text reports no width, so every painted run is as wide as the
    // card: the second segment can never start.
    (scene as unknown as { add: unknown }).add = new Proxy(
      {},
      {
        get(_t, name: string) {
          if (name !== "text") return add[name];
          return (...args: unknown[]) => {
            const t = add.text!(...args) as {
              text: string;
              width: number;
              last: (m: string) => unknown[];
            };
            // The stand-in only records `setText`, so give it the text it was
            // last painted with and a width the paint reads back. The width is
            // the column's own (508 - 36): one full run reaches the right edge.
            Object.defineProperty(t, "text", {
              get: () =>
                (t.last("setText")?.[0] as string | undefined) ??
                String((args as unknown[])[2] ?? ""),
              configurable: true,
            });
            t.width = 472;
            return t;
          };
        },
      },
    );
    const detail = createDetailBox(kit, 500, 900, null);
    const cut = emptyDetail();
    cut.name = "Blade";
    const segments: Step[] = [
      { text: "first run" },
      { text: "the next run cannot fit" },
      { text: "and neither can this one" },
    ];
    cut.lines = [{ text: "segments", tag: "", iconColor: "", segments }];
    detail.show(cut, "");
    const shown = scene
      .made("text")
      .map(
        (t) =>
          (t.last("setText")?.[0] as string | undefined) ??
          String((t as unknown as { args: unknown[] }).args[2] ?? ""),
      );
    expect(shown).not.toContain("the next run cannot fit");
  });

  it("gives a keep verdict to a better bag piece", () => {
    const ctx = shopPanelCtx("trader");
    const save = panelSave(
      1,
      5000,
      [owned(1, "iron_helm"), owned(2, "leather_cap")],
      { helm: 2 },
    );
    const r = resolveItem(panelCatalog, save.gear.items[0]!)!;
    const verdict = sellVerdict(ctx, save, r, 1, {
      title: "Iron Helm",
      against: "Leather Cap",
      againstColor: "#ffffff",
      rows: [],
    });
    expect(verdict).toEqual({ action: "keep" });
  });
});

describe("shop view guards", () => {
  it("flags a card whose stock item rolled two perfect affixes", () => {
    const catalog: GearCatalog = {
      ...panelCatalog,
      affixes: {
        ...panelCatalog.affixes,
        hot: {
          id: "hot",
          label: "Hot",
          position: "suffix",
          types: ["helm"],
          weight: 1,
          effect: { stat: "maxHp" },
          tiers: [{ minItemLevel: 1, min: 4, max: 4 }],
        } as never,
      },
    };
    const save = panelSave();
    save.shops.trader = [
      {
        kind: "item",
        qty: 1,
        item: {
          baseId: "iron_helm",
          rarity: "magic",
          itemLevel: 5,
          affixes: [
            { id: "vital", value: 4 },
            { id: "hot", value: 4 },
          ],
        },
      },
    ];
    const ctx = { ...shopPanelCtx("trader", true), catalog };
    const cards = shopCards(ctx, save, createGearPanelState("shop"));
    expect(cards[0]?.glow).toBe(true);
  });

  it("says the trader pays less than the bag when it does", () => {
    const ctx = shopPanelCtx("trader");
    const shop = ctx.shop!;
    const cheap = {
      ...ctx,
      shop: {
        ...shop,
        ctx: {
          ...shop.ctx,
          shops: {
            ...shop.ctx.shops,
            trader: {
              ...shop.ctx.shops.trader,
              requests: { ...shop.ctx.shops.trader.requests, payoutPct: 5 },
            },
          },
        },
      },
    };
    const save = panelSave(1, 100, [
      owned(1, "iron_helm", { rarity: "magic", itemLevel: 5 }),
    ]);
    save.shops.requests = [
      { kind: "type", itemType: "helm", minRarity: "magic" },
    ];
    const cards = requestCards(cheap, save, createGearPanelState("shop"));
    expect(cards[0]?.band?.changes[0]?.text.startsWith("▼")).toBe(true);
  });

  it("lists a level that changes nothing and a missing price", () => {
    const scene = fakeScene();
    const root = scene.add.container!(0, 0) as unknown as {
      list: unknown[];
      input: unknown;
    };
    const sheet = createShopUpgradeSheet(
      asScene(scene),
      shopSkin("trader"),
      { confirm: () => undefined, close: () => undefined },
      root as never,
    );
    const view = {
      title: "Test Market",
      level: 0,
      maxLevel: 3,
      cost: 120,
      maxed: false,
      affordable: true,
      rows: [] as { label: string; now: string; next: string }[],
      roast: "Soon.",
    };
    sheet.open(view);
    const texts = () =>
      scene
        .made("text")
        .map(
          (t) =>
            (t.last("setText")?.[0] as string | undefined) ??
            String((t as unknown as { args: unknown[] }).args[2] ?? ""),
        );
    expect(texts()).toContain("This level changes nothing");
    sheet.open({ ...view, cost: undefined as unknown as number });
    expect(texts().some((t) => t.includes("UPGRADE · 0g"))).toBe(true);
    sheet.open({ ...view, maxed: true, cost: null });
    expect(texts()).toContain("MAX LEVEL");
    sheet.destroy();
  });
});
