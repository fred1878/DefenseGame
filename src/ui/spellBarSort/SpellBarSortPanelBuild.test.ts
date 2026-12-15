import type Phaser from "phaser";
import { describe, expect, it, vi } from "vitest";
import { GAME } from "../../config";
import { PARCHMENT_GRAIN, PARCHMENT_TEXTURE } from "../../content/parchment";
import { type SpellBarPages, spellBarPages } from "../../content/spellBarPages";
import { getSpellCatalog, setSpellCatalog } from "../../content/spells";
import {
  asScene,
  fakeGameObject,
  fakeScene,
  type FakeGameObject,
  type FakeScene,
} from "../../test/fakeScene";
import { PARCHMENT } from "./spellBarParchment";
import {
  buildSpellBarSortPanelUi,
  fitSlotNameStrip,
  renderSpellPoolSchoolChips,
  type SpellPoolChipRow,
} from "./SpellBarSortPanelBuild";
import { spellCardModel } from "./SpellBarSortSpellCard";

function row(overrides: Partial<SpellPoolChipRow> = {}): SpellPoolChipRow {
  return {
    catalog: getSpellCatalog(),
    filter: "all",
    y: 100,
    onSelect: vi.fn(),
    ...overrides,
  };
}

function render(
  overrides: Partial<SpellPoolChipRow> = {},
  into?: { scene: FakeScene; layer: FakeGameObject },
) {
  const scene = into?.scene ?? fakeScene();
  const layer = into?.layer ?? fakeGameObject("container");
  renderSpellPoolSchoolChips(
    asScene(scene),
    layer as unknown as Phaser.GameObjects.Container,
    row(overrides),
  );
  const kids = layer.list as FakeGameObject[];
  return {
    scene,
    layer,
    labels: kids.filter((k) => k.kind === "text").map((k) => k.args[2]),
    pills: kids.filter((k) => k.kind === "rectangle"),
  };
}

describe("renderSpellPoolSchoolChips", () => {
  it("labels one chip per shipped school, All first", () => {
    const { labels, pills } = render();
    expect(labels).toEqual([
      "All",
      "Physical",
      "Fire",
      "Frost",
      "Lightning",
      "Shadow",
      "Healing",
    ]);
    expect(pills).toHaveLength(labels.length);
    for (const pill of pills) expect(pill.args[1]).toBe(100);
  });

  it("fills only the selected chip", () => {
    const { pills } = render({ filter: "frost" });
    const filled = pills.filter(
      (pill) => pill.args[4] === PARCHMENT.paperPanel,
    );
    expect(filled).toHaveLength(1);
    // Frost is the fourth chip (All, Physical, Fire, Frost).
    expect(pills.indexOf(filled[0]!)).toBe(3);
  });

  it("reports the chip that was pressed", () => {
    const onSelect = vi.fn();
    const { pills } = render({ onSelect });
    pills[2]!.emit("pointerdown");
    expect(onSelect).toHaveBeenCalledWith("fire");
  });

  it("keeps the row inside the game width", () => {
    const { pills } = render();
    for (const pill of pills) {
      const [x, , width] = pill.args as [number, number, number];
      expect(x - width / 2).toBeGreaterThanOrEqual(0);
      expect(x + width / 2).toBeLessThanOrEqual(GAME.width);
    }
  });

  it("destroys the previous row and draws the new one when rebuilt", () => {
    const { scene, layer, labels } = render();
    const drawn = scene.created.length;
    render({ filter: "fire" }, { scene, layer });
    expect(layer.last("removeAll")).toEqual([true]);
    expect(scene.created.length).toBeGreaterThan(drawn);
    expect((layer.list as FakeGameObject[]).length).toBeGreaterThan(
      labels.length,
    );
  });
});

describe("pool pagination", () => {
  /** The "Known spells (N)" container, where the page arrows live. */
  const poolHeader = (root: FakeGameObject) =>
    (root.list as FakeGameObject[]).find(
      (child) =>
        child.kind === "container" &&
        (child.list as FakeGameObject[]).some(
          (kid) =>
            kid.kind === "text" && String(kid.args[2]).startsWith("Known"),
        ),
    );

  /** Page arrows the header drew, if any. */
  const poolArrows = (root: FakeGameObject) => {
    const header = poolHeader(root);
    if (!header) return [];
    return (header.list as FakeGameObject[]).filter(
      (child) => child.kind === "rectangle" && child.interactive,
    );
  };

  /** Forty known spells: more than one pool page at the default four rows. */
  function longCatalog() {
    const template = getSpellCatalog().find((s) => (s.baseDamage ?? 0) > 0)!;
    return Array.from({ length: 40 }, (_, i) => ({
      ...template,
      id: `pool_spell_${i}`,
      name: `Pool Spell ${i}`,
    }));
  }

  function build(
    catalog: ReturnType<typeof getSpellCatalog>,
    bar?: SpellBarPages,
    textures: string[] = [],
  ) {
    const scene = fakeScene({ textures });
    if (textures.some((key) => key.includes("_tile"))) {
      // The grain is drawn through a canvas bake the fake texture manager lacks.
      Object.assign(scene.textures, {
        get: () => ({
          setFilter: () => undefined,
          getSourceImage: () => ({ width: 128, height: 128 }),
        }),
        createCanvas: () => ({
          getContext: () => ({ drawImage: () => undefined }),
          refresh: () => undefined,
        }),
      });
    }
    (scene.add as unknown as Record<string, unknown>).nineslice = vi.fn(() =>
      fakeGameObject("nineslice"),
    );
    const handlers = {
      onSlotTap: vi.fn(),
      onSlotLongPress: vi.fn(),
      onSlotPointerDown: vi.fn(),
      onPoolPointerDown: vi.fn(),
      onSchoolFilter: vi.fn(),
      onPageTap: vi.fn(),
      onPoolPage: vi.fn(),
      onClearAll: vi.fn(),
      onDone: vi.fn(),
    };
    const slots = catalog.slice(0, 8).map((s) => s.id);
    const root = fakeGameObject("container");
    const ui = buildSpellBarSortPanelUi(
      asScene(scene),
      root as unknown as Phaser.GameObjects.Container,
      bar ??
        ({
          pages: [
            {
              slots: [...slots, ...Array(8 - slots.length).fill(null)],
              autoCastSpellIds: [],
            },
          ],
          activePage: 0,
        } as unknown as SpellBarPages),
      handlers,
    );
    return { scene, root, ui, handlers };
  }

  it("grains the page when the paper tile is loaded", () => {
    const { scene } = build(getSpellCatalog(), undefined, [
      PARCHMENT_GRAIN.paper.key,
      PARCHMENT_GRAIN.chip.key,
      PARCHMENT_GRAIN.pool.key,
      PARCHMENT_GRAIN.tab.key,
    ]);
    const grains = scene.created.filter(
      (o) =>
        o.kind === "image" && String(o.args[2]).startsWith("ui_parch_grain_"),
    );
    expect(grains.length).toBeGreaterThan(0);
    for (const grain of grains) {
      expect(grain.last("setAlpha")).toEqual([expect.any(Number)]);
    }
  });

  it("gives every slot a hidden paper tag for its name", () => {
    const { ui } = build(getSpellCatalog());
    for (const view of ui.slotViews) {
      const nameStrip = view.nameStrip as unknown as FakeGameObject;
      expect(view.nameStrip.visible).toBe(false);
      expect(nameStrip.last("setStrokeStyle")).toEqual([
        1,
        PARCHMENT.paper3,
        0.45,
      ]);
    }
  });

  it("anchors the chips and pool to the card band, not to the card drawn", () => {
    const { ui } = build(getSpellCatalog());
    const chip = ui.chipCenterY();
    const pool = ui.poolTopY();
    const spell = getSpellCatalog().find((s) => (s.baseDamage ?? 0) > 0)!;
    ui.renderCard({
      spell,
      autoCast: false,
      model: spellCardModel(spell, {
        gear: { items: [], equipped: {}, nextUid: 1 },
        talents: { ranks: {}, earned: 0 },
      }),
      onClear: () => undefined,
    });
    // The band is reserved in the layout, so the card's own height (its rows,
    // its build box) cannot move what sits under it.
    expect(ui.chipCenterY()).toBe(chip);
    expect(ui.poolTopY()).toBe(pool);
  });

  it("marks auto-cast with the gilt parchment frame", () => {
    const catalog = getSpellCatalog();
    const id = catalog[0]!.id;
    const { ui } = build(
      catalog,
      spellBarPages({ slots: ["", id], autoCastSpellIds: [id] }),
      [
        PARCHMENT_TEXTURE.slot,
        PARCHMENT_TEXTURE.slotSelected,
        PARCHMENT_TEXTURE.slotAuto,
      ],
    );
    const selected = ui.slotViews[0]!.frameArt as unknown as FakeGameObject;
    const autoSlot = ui.slotViews[1]!.frameArt as unknown as FakeGameObject;
    const border = ui.slotViews[1]!.autoBorder as unknown as FakeGameObject;
    const idleBorder = ui.slotViews[0]!.autoBorder as unknown as FakeGameObject;
    expect(selected.last("setTexture")).toEqual([
      PARCHMENT_TEXTURE.slotSelected,
    ]);
    expect(autoSlot.last("setTexture")).toEqual([PARCHMENT_TEXTURE.slot]);
    expect(border.kind).toBe("nineslice");
    expect(border.args[2]).toBe(PARCHMENT_TEXTURE.slotAuto);
    expect(border.visible).toBe(true);
    expect(idleBorder.visible).toBe(false);
    ui.setSelectedSlot(1);
    expect(autoSlot.last("setTexture")).toEqual([
      PARCHMENT_TEXTURE.slotSelected,
    ]);
    expect(border.visible).toBe(true);
    ui.setAutoCastFlags([false, false]);
    expect(border.visible).toBe(false);
  });

  it("strokes a fallback border when the parchment frame is missing", () => {
    const catalog = getSpellCatalog();
    const id = catalog[0]!.id;
    const { ui } = build(
      catalog,
      spellBarPages({ slots: [id], autoCastSpellIds: [id] }),
    );
    const on = ui.slotViews[0]!.autoBorder as unknown as FakeGameObject;
    const off = ui.slotViews[1]!.autoBorder as unknown as FakeGameObject;
    expect(on.kind).toBe("rectangle");
    expect(on.visible).toBe(true);
    expect(off.visible).toBe(false);
    expect(on.last("setStrokeStyle")?.[1]).toBe(PARCHMENT.brass);
    ui.setAutoCastFlags([false, true]);
    expect(on.visible).toBe(false);
    expect(off.visible).toBe(true);
  });

  it("selects a slot by swapping in the wax frame", () => {
    const { scene, ui } = build(getSpellCatalog(), undefined, [
      PARCHMENT_TEXTURE.slot,
      PARCHMENT_TEXTURE.slotSelected,
    ]);
    const first = ui.slotViews[0]!.frameArt as unknown as FakeGameObject;
    const second = ui.slotViews[1]!.frameArt as unknown as FakeGameObject;
    expect(first.last("setTexture")).toEqual([PARCHMENT_TEXTURE.slotSelected]);
    ui.setSelectedSlot(1);
    expect(first.last("setTexture")).toEqual([PARCHMENT_TEXTURE.slot]);
    expect(second.last("setTexture")).toEqual([PARCHMENT_TEXTURE.slotSelected]);
    // The flat rectangle keeps its rest stroke; the frame art is the selection.
    const frame = ui.slotViews[0]!.frame as unknown as FakeGameObject;
    expect(frame.last("setStrokeStyle")).toEqual([1, PARCHMENT.paper3]);
    // The wax texture going missing must not swap the frame to a blank key.
    const callsBefore = second.callsTo("setTexture").length;
    scene.textures.exists = (key: string) => key !== PARCHMENT_TEXTURE.slot;
    ui.setSelectedSlot(0);
    expect(second.callsTo("setTexture")).toHaveLength(callsBefore);
    // Art without setTexture (a stub) is left alone.
    ui.slotViews[2]!.frameArt = {} as (typeof ui.slotViews)[2]["frameArt"];
    ui.setSelectedSlot(2);
  });

  it("fits and shows the name tag, and hides it when the slot empties", () => {
    const { ui } = build(getSpellCatalog());
    const view = ui.slotViews[0]!;
    const nameStrip = view.nameStrip as unknown as FakeGameObject;
    view.nameLabel.setVisible(true);
    fitSlotNameStrip(view, "Fire");
    expect(nameStrip.last("setVisible")).toEqual([true]);
    expect(nameStrip.last("setDisplaySize")).toBeDefined();
    fitSlotNameStrip(view, "");
    expect(nameStrip.last("setVisible")).toEqual([false]);
  });

  it("draws no tutorial line above the bar", () => {
    const { scene } = build(getSpellCatalog());
    const texts = scene.created
      .filter((o) => o.kind === "text")
      .map((o) => String(o.args[2]));
    const coaching =
      /^(Tap |Drag |Hold )|Press again|Enter returns|Esc to |win a night/i;
    expect(texts.some((t) => t.startsWith("Tap a slot"))).toBe(false);
    expect(texts.some((t) => coaching.test(t))).toBe(false);
  });

  it("labels every page tab with the mockup's Page numeral and a name", () => {
    const catalog = getSpellCatalog();
    const { scene } = build(
      catalog,
      spellBarPages({ slots: catalog.slice(0, 8).map((s) => s.id) }),
    );
    const texts = scene.created
      .filter((o) => o.kind === "text")
      .map((o) => String(o.args[2]));
    expect(texts).toEqual(
      expect.arrayContaining([
        "Page I",
        "Ember",
        "Page II",
        "Rime",
        "Page III",
        "Storm",
      ]),
    );
  });

  it("splits a long pool into pages with arrows for the rest", () => {
    const catalog = longCatalog();
    const previous = getSpellCatalog();
    setSpellCatalog(catalog);
    try {
      const { ui, handlers, root } = build(catalog);
      expect(ui.poolPage()).toBe(0);
      const firstPage = ui.poolChips().map((c) => c.spellId);
      expect(firstPage.length).toBeGreaterThan(0);
      expect(firstPage.length).toBeLessThan(catalog.length);

      ui.renderPool("all", 1);
      expect(ui.poolPage()).toBe(1);
      const secondPage = ui.poolChips().map((c) => c.spellId);
      expect(secondPage).not.toEqual(firstPage);
      expect(secondPage.filter((id) => firstPage.includes(id))).toEqual([]);

      // The header arrows call the panel's onPoolPage so it can keep state.
      // (The fake container never clears, so each render queues another pair.)
      const arrows = poolArrows(root);
      expect(arrows.length).toBeGreaterThan(0);
      expect(arrows.length % 2).toBe(0);
      for (const arrow of arrows.slice(-2)) arrow.emit("pointerdown");
      expect(handlers.onPoolPage).toHaveBeenCalledTimes(2);
    } finally {
      setSpellCatalog(previous);
    }
  });

  it("clamps the page when the filter or a redraw leaves fewer pages", () => {
    const catalog = longCatalog();
    const previous = getSpellCatalog();
    setSpellCatalog(catalog);
    try {
      const { ui, root } = build(catalog);
      ui.renderPool("all", 1);
      expect(ui.poolPage()).toBe(1);

      // Past the last page (a filter or redraw can leave fewer pages): clamp.
      ui.renderPool("all", 99);
      expect(ui.poolPage()).toBe(1);
      expect(ui.poolChips().length).toBeGreaterThan(0);

      // Before the first page: clamp.
      ui.renderPool("all", -4);
      expect(ui.poolPage()).toBe(0);

      // A filter with nothing in it has one empty page and draws no arrows.
      const arrowsBefore = poolArrows(root).length;
      ui.renderPool("heal", 1);
      expect(ui.poolPage()).toBe(0);
      expect(ui.poolChips()).toEqual([]);
      expect(poolArrows(root)).toHaveLength(arrowsBefore);
    } finally {
      setSpellCatalog(previous);
    }
  });

  it("numbers a fourth page past the roman numerals", () => {
    // Three numerals ship; a save that grew a fourth page still needs a tab.
    const page = {
      slots: Array(8).fill(null),
      autoCastSpellIds: [],
    };
    const { scene } = build(getSpellCatalog(), {
      pages: [page, page, page, page],
      activePage: 0,
    } as unknown as SpellBarPages);
    expect(
      scene.created.some((o) => o.kind === "text" && o.args[2] === "Page 4"),
    ).toBe(true);
  });
});
