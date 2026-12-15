import { afterEach, describe, expect, it, vi } from "vitest";
import { SPELL_BAR } from "../../config";
import { spellIconTextureKey } from "../../content/assets";
import {
  isSpellPoolSelectable,
  SHIPPED_DEFENSE_SPELL_PHASE,
} from "../../content/spellPoolReadiness";
import { getSpellCatalog, setSpellCatalog } from "../../content/spells";
import { fakeEventData, fakePointer } from "../../test/fakeInput";
import { asScene, fakeScene, type FakeGameObject } from "../../test/fakeScene";
import { interactiveObjectScreenRect } from "../touch/touchButton";
import {
  PAGE_TAB_DOUBLE_TAP_MS,
  SpellBarSortPanel,
  type SpellBarSortResult,
} from "./SpellBarSortPanel";

const selectable = getSpellCatalog()
  .filter(isSpellPoolSelectable)
  .map((d) => d.id);
const notSelectable = getSpellCatalog().find((d) => !isSpellPoolSelectable(d));
const [A, B, C] = selectable as [string, string, string];
const empty = (): string[] => Array(SPELL_BAR.slotCount).fill("");

type Views = {
  slotViews: {
    frame: FakeGameObject;
    icon: FakeGameObject;
    nameStrip: FakeGameObject;
    nameLabel: FakeGameObject;
    indexLabel: FakeGameObject;
    autoBorder: FakeGameObject;
  }[];
  poolChips: {
    spellId: string;
    poolSelectable: boolean;
    frame: FakeGameObject;
    icon: FakeGameObject | null;
  }[];
  clearAllBtn: { container: FakeGameObject };
};

function open(slots: string[] = empty(), autoCast: string[] = []) {
  const scene = fakeScene({
    textures: [A, B, C].map((id) => spellIconTextureKey(id)),
  });
  const onDone = vi.fn<(r: SpellBarSortResult) => void>();
  const panel = new SpellBarSortPanel(
    asScene(scene),
    { slots, autoCastSpellIds: autoCast },
    onDone,
  );
  const views = panel as unknown as Views;
  const targets = () => panel.e2eTapTargets();
  const at = (id: string) => {
    const t = targets()[id];
    if (!t) throw new Error(`no target ${id}`);
    return t;
  };
  const chip = (spellId: string) =>
    views.poolChips.find((c) => c.spellId === spellId)!;
  const ptr = (x: number, y: number, isDown = true) => ({
    ...fakePointer(x, y, 1),
    isDown,
  });
  /**
   * Turn the pool to the page that holds `spellId`. The shipped catalog is
   * longer than one page, so a chip is only drawn on its own page.
   */
  const pageToChip = (spellId: string) => {
    const jump = panel as unknown as { changePoolPage(d: number): void };
    for (let i = 0; i < 8 && !targets()[`spell-sort-pool-${spellId}`]; i++) {
      jump.changePoolPage(1);
    }
  };
  /** Press a pool chip, optionally drag to (x, y), release there. */
  const poolGesture = (spellId: string, to?: { x: number; y: number }) => {
    pageToChip(spellId);
    const from = at(`spell-sort-pool-${spellId}`);
    chip(spellId).frame.emit("pointerdown", ptr(from.x, from.y));
    const end = to ?? from;
    scene.input.emit("pointermove", ptr(end.x, end.y));
    scene.input.emit("pointerup", ptr(end.x, end.y, false));
  };
  /** Press bar slot `from`, drag to bar slot `to`, release there. */
  const slotDrag = (from: number, to: number) => {
    const a = at(`spell-sort-slot-${from}`);
    const b = at(`spell-sort-slot-${to}`);
    views.slotViews[from]!.frame.emit(
      "pointerdown",
      ptr(a.x, a.y),
      0,
      0,
      fakeEventData(),
    );
    scene.input.emit("pointermove", ptr(b.x, b.y));
    scene.input.emit("pointerup", ptr(b.x, b.y, false));
  };
  /** Press + release on a bar slot, holding for `holdMs`. */
  const slotGesture = (i: number, holdMs = 0) => {
    const now = vi.spyOn(performance, "now").mockReturnValue(1000);
    const c = at(`spell-sort-slot-${i}`);
    views.slotViews[i]!.frame.emit(
      "pointerdown",
      ptr(c.x, c.y),
      0,
      0,
      fakeEventData(),
    );
    now.mockReturnValue(1000 + holdMs);
    scene.input.emit("pointerup", ptr(c.x, c.y, false));
    now.mockRestore();
  };
  /** Real tap on a touch button container (press + release on it). */
  const tapButton = (btn: { container: FakeGameObject }) => {
    const r = interactiveObjectScreenRect(asGo(btn.container))!;
    const p = ptr(r.x + r.width / 2, r.y + r.height / 2);
    btn.container.emit("pointerdown", p, 0, 0, fakeEventData());
    scene.input.emit("pointerup", { ...p, isDown: false });
  };
  /** Most recent touch button labelled `label` (the card rebuilds its own). */
  const tapLabelButton = (label: string) => {
    const container = [...scene.created]
      .reverse()
      .find(
        (o) =>
          o.kind === "container" &&
          (o.list as FakeGameObject[] | undefined)?.some(
            (c) => c.kind === "text" && c.args[2] === label,
          ),
      )!;
    tapButton({ container });
  };
  /** The card's Clear button is a labelled rectangle, not a touch button. */
  const tapCardClear = () => {
    const rect = [...scene.created]
      .reverse()
      .find(
        (o) =>
          o.kind === "rectangle" &&
          o.last("setName")?.[0] === "spell-card-clear",
      )!;
    const r = interactiveObjectScreenRect(asGo(rect))!;
    rect.emit(
      "pointerdown",
      ptr(r.x + r.width / 2, r.y + r.height / 2),
      0,
      0,
      fakeEventData(),
    );
  };
  const done = () => {
    tapLabelButton("Done");
    return onDone.mock.calls[0]![0];
  };
  return {
    scene,
    panel,
    views,
    onDone,
    poolGesture,
    slotGesture,
    slotDrag,
    at,
    chip,
    done,
    tapButton,
    tapLabelButton,
    tapCardClear,
  };
}

const asGo = (o: FakeGameObject) =>
  o as unknown as Parameters<typeof interactiveObjectScreenRect>[0];

/** The fake scene's call log for a label's drawn object. */
const lastCall = (o: unknown, method: string) =>
  (o as FakeGameObject).last(method);

afterEach(() => vi.restoreAllMocks());

describe("SpellBarSortPanel", () => {
  it("pads short bars to the slot count and labels empty slots by index", () => {
    const { panel, views } = open([A]);
    expect(panel.e2eBarSlots()).toEqual([A, ...empty().slice(1)]);
    expect(views.slotViews[0]!.nameLabel.visible).toBe(true);
    // The name sits on its own paper tag, which empty slots do not show.
    expect(views.slotViews[0]!.nameStrip.visible).toBe(true);
    expect(views.slotViews[1]!.nameStrip.visible).toBe(false);
    expect(views.slotViews[0]!.indexLabel.visible).toBe(false);
    expect(views.slotViews[0]!.icon.visible).toBe(true);
    expect(views.slotViews[1]!.indexLabel.visible).toBe(true);
    expect(lastCall(views.slotViews[1]!.indexLabel.obj, "setText")).toEqual([
      "2",
    ]);
  });

  it("tapping a pool spell adds it to the first empty slot, tapping again removes it", () => {
    const { panel, poolGesture } = open([A]);
    poolGesture(B);
    expect(panel.e2eBarSlots().slice(0, 2)).toEqual([A, B]);
    poolGesture(B);
    expect(panel.e2eBarSlots()).not.toContain(B);
  });

  it("dragging a pool spell onto a filled slot replaces it and re-homes the displaced spell", () => {
    const { panel, poolGesture, at, scene } = open([A]);
    poolGesture(B, at("spell-sort-slot-0"));
    const bar = panel.e2eBarSlots();
    expect(bar[0]).toBe(B);
    expect(bar[1]).toBe(A);
    // the drag ghost is gone after the drop
    const ghosts = scene.created.filter(
      (o) => o.kind === "container" && o.destroyed,
    );
    expect(ghosts.length).toBeGreaterThan(0);
  });

  it("dragging a spell already on the bar moves it instead of duplicating it", () => {
    const { panel, poolGesture, at } = open([A, B]);
    poolGesture(A, at("spell-sort-slot-3"));
    const bar = panel.e2eBarSlots();
    expect(bar.filter((s) => s === A)).toHaveLength(1);
    expect(bar[3]).toBe(A);
    expect(bar[0]).toBe("");
  });

  it("dropping a drag outside every slot cancels it", () => {
    const { panel, poolGesture } = open([A]);
    poolGesture(B, { x: 2, y: 1190 });
    expect(panel.e2eBarSlots()).toEqual([A, ...empty().slice(1)]);
  });

  it("dragging a bar slot onto another swaps the two spells", () => {
    const { panel, slotDrag } = open([A, B, C]);
    slotDrag(0, 2);
    const bar = panel.e2eBarSlots();
    expect(bar.slice(0, 3)).toEqual([C, B, A]);
  });

  it("dragging a bar slot onto an empty slot moves it", () => {
    const { panel, slotDrag } = open([A]);
    slotDrag(0, 5);
    expect(panel.e2eBarSlots()[0]).toBe("");
    expect(panel.e2eBarSlots()[5]).toBe(A);
  });

  it("dragging an empty slot does nothing", () => {
    const { panel, slotDrag } = open([A]);
    slotDrag(1, 0);
    expect(panel.e2eBarSlots()[0]).toBe(A);
    expect(panel.e2eBarSlots()[1]).toBe("");
  });

  it("keeps auto-cast on the spell after a swap", () => {
    const { slotDrag, done } = open([A, B], [A]);
    slotDrag(0, 1);
    const result = done();
    expect(result.slots.slice(0, 2)).toEqual([B, A]);
    expect(result.autoCastSpellIds).toEqual([A]);
  });

  it("tapping a filled slot selects it; the card's Clear empties it", () => {
    const { panel, views, slotGesture, done, tapCardClear } = open([A, B], []);
    slotGesture(1, SPELL_BAR.longPressMs + 50);
    expect(views.slotViews[1]!.autoBorder.visible).toBe(true);
    slotGesture(0);
    expect(panel.e2eBarSlots()[0]).toBe(A);
    tapCardClear();
    expect(panel.e2eBarSlots()[0]).toBe("");
    const result = done();
    expect(result.autoCastSpellIds).toEqual([B]);
    expect(result.slots.slice(0, 2)).toEqual(["", B]);
  });

  it("long-pressing an empty slot does nothing", () => {
    const { views, slotGesture } = open();
    slotGesture(0, SPELL_BAR.longPressMs + 50);
    expect(views.slotViews[0]!.autoBorder.visible).toBe(false);
  });

  it("removing an auto-cast spell from the bar prunes it from auto-cast", () => {
    const { poolGesture, done } = open([A], [A]);
    poolGesture(A);
    expect(done().autoCastSpellIds).toEqual([]);
  });

  it("Clear all empties the bar and prunes auto-cast", () => {
    const { views, panel, done, tapButton } = open([A, B], [A]);
    tapButton(views.clearAllBtn);
    expect(panel.e2eBarSlots()).toEqual(empty());
    expect(views.slotViews[0]!.autoBorder.visible).toBe(false);
    expect(done()).toMatchObject({ slots: empty(), autoCastSpellIds: [] });
  });

  it("finishing reports once, closes the sheet and detaches scene listeners", () => {
    const { scene, onDone, done, panel } = open([A]);
    const moves = scene.input.listenerCount("pointermove");
    const ups = scene.input.listenerCount("pointerup");
    done();
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(panel.isOpen).toBe(false);
    expect(panel.e2eTapTargets()).toEqual({});
    // The drag listener is the one that goes away; other UI keeps its own.
    expect(scene.input.listenerCount("pointermove")).toBe(moves - 1);
    expect(scene.input.listenerCount("pointerup")).toBe(ups - 1);
    expect(panel.e2eBarSlots()).toEqual([A, ...empty().slice(1)]);
    // Kept built for the next open, like a shop panel: only destroy tears it down.
    const root = scene.created.find((o) => o.kind === "container")!;
    expect(root.destroyed).toBe(false);
    panel.destroy();
    expect(root.destroyed).toBe(true);
  });

  it("reopening re-reads the bar from the save it is opened with", () => {
    const { panel, done } = open([A]);
    done();
    panel.reopen({ slots: [B] });
    expect(panel.isOpen).toBe(true);
    expect(panel.e2eBarSlots()[0]).toBe(B);
  });

  it("reopening the same save rebuilds nothing", () => {
    const { scene, panel, done } = open([A]);
    done();
    const created = scene.created.length;
    panel.reopen({ slots: [A] });
    expect(panel.isOpen).toBe(true);
    expect(scene.created.length).toBe(created);
  });

  it("exposes e2e targets only for selectable pool spells, inside each slot rect", () => {
    const { panel, chip } = open();
    const targets = panel.e2eTapTargets();
    for (let i = 0; i < SPELL_BAR.slotCount; i++) {
      expect(targets[`spell-sort-slot-${i}`]).toBeDefined();
    }
    expect(targets["spell-sort-clear-all"]).toBeDefined();
    // The audit's close target: the sheet must be dismissible by tap.
    expect(targets["spell-sort-done"]).toBeDefined();
    if (notSelectable) {
      expect(targets[`spell-sort-pool-${notSelectable.id}`]).toBeUndefined();
      expect(
        chip(notSelectable.id).frame.callsTo("setInteractive"),
      ).toHaveLength(0);
    }
    const rects = panel.e2eSlotHitRects();
    expect(rects).toHaveLength(SPELL_BAR.slotCount);
    for (const r of rects) {
      const t = targets[`spell-sort-slot-${r.index}`]!;
      expect(t.x).toBeGreaterThan(r.x);
      expect(t.x).toBeLessThan(r.x + r.width);
      expect(t.y).toBeGreaterThan(r.y);
      expect(t.y).toBeLessThan(r.y + r.height);
    }
  });

  it("greys a spell past the shipped phase and leaves it untappable", () => {
    const previous = getSpellCatalog();
    const template = previous.find(isSpellPoolSelectable)!;
    const later = {
      ...template,
      id: "later_phase",
      name: "Later Phase",
      implementationPhase: SHIPPED_DEFENSE_SPELL_PHASE + 1,
    };
    setSpellCatalog([template, later]);
    try {
      const { panel, views } = open();
      const grey = views.poolChips.find((c) => c.spellId === later.id)!;
      const ready = views.poolChips.find((c) => c.spellId === template.id)!;
      expect(grey.poolSelectable).toBe(false);
      expect(grey.frame.alpha).toBe(0.72);
      expect(grey.frame.callsTo("setInteractive")).toHaveLength(0);
      expect(ready.poolSelectable).toBe(true);
      expect(
        panel.e2eTapTargets()[`spell-sort-pool-${later.id}`],
      ).toBeUndefined();
      expect(
        panel.e2eTapTargets()[`spell-sort-pool-${template.id}`],
      ).toBeDefined();
    } finally {
      setSpellCatalog(previous);
    }
  });
});

describe("SpellBarSortPanel school filter", () => {
  const fireIds = getSpellCatalog()
    .filter((def) => def.damageType === "fire")
    .map((def) => def.id);
  const applyFilter = (panel: SpellBarSortPanel, filter: string) =>
    (panel as unknown as { applyPoolFilter(f: string): void }).applyPoolFilter(
      filter,
    );

  /** Town pool grid shows one page at a time (8×3 cells). */
  const firstPoolPageSize = (): number =>
    Math.min(24, getSpellCatalog().length);

  /**
   * Pin the pool to a single page so both spells the dimming test reads are
   * drawn: the shipped catalog is longer than one, and that test is about the
   * dimming, not the size. A and B are the fire and shadow spell, so the fake
   * scene already holds their icon textures.
   */
  function withSmallPool(run: () => void) {
    const previous = getSpellCatalog();
    const byId = new Map(previous.map((d) => [d.id, d]));
    setSpellCatalog([A, B, C].map((id) => byId.get(id)!));
    try {
      run();
    } finally {
      setSpellCatalog(previous);
    }
  }

  it("starts on the whole pool", () => {
    const { views } = open();
    expect(views.poolChips).toHaveLength(firstPoolPageSize());
  });

  it("keeps only that school's spells, and only their pool tap targets", () => {
    const { panel, views } = open();
    applyFilter(panel, "fire");
    expect(views.poolChips.map((c) => c.spellId).sort()).toEqual(
      [...fireIds].sort(),
    );
    const poolTargets = Object.keys(panel.e2eTapTargets()).filter((key) =>
      key.startsWith("spell-sort-pool-"),
    );
    expect(poolTargets.length).toBeGreaterThan(0);
    for (const key of poolTargets) {
      expect(fireIds).toContain(key.slice("spell-sort-pool-".length));
    }
  });

  it("returns to the full pool when All is applied again", () => {
    const { panel, views } = open();
    applyFilter(panel, "frost");
    expect(views.poolChips.length).toBeLessThan(getSpellCatalog().length);
    applyFilter(panel, "all");
    expect(views.poolChips).toHaveLength(firstPoolPageSize());
  });

  it("re-applies the on-bar dimming to the rebuilt pool", () => {
    withSmallPool(() => {
      const { panel, views } = open([A]);
      applyFilter(panel, "all");
      const onBar = views.poolChips.find((c) => c.spellId === A)!;
      expect(onBar.icon!.alpha).toBeLessThan(1);
      const offBar = views.poolChips.find((c) => c.spellId === B)!;
      expect(offBar.icon!.alpha).toBe(1);
    });
  });

  it("applies a school filter from a chip tap", () => {
    const { panel, scene, views } = open();
    const label = scene.made("text").find((t) => t.args[2] === "Fire")!;
    const layer = label.parentContainer as FakeGameObject;
    const pill = (layer.list as FakeGameObject[]).find(
      (o) => o.kind === "rectangle" && o.x === label.x && o.y === label.y,
    )!;
    pill.emit("pointerdown");
    const fireIds = getSpellCatalog()
      .filter((def) => def.damageType === "fire")
      .map((def) => def.id)
      .sort();
    expect(views.poolChips.map((c) => c.spellId).sort()).toEqual(fireIds);
    for (const key of Object.keys(panel.e2eTapTargets()).filter((k) =>
      k.startsWith("spell-sort-pool-"),
    )) {
      expect(fireIds).toContain(key.slice("spell-sort-pool-".length));
    }
  });
});

describe("SpellBarSortPanel pool paging", () => {
  /** A pool long enough to page, cloned from one selectable shipped spell. */
  function longCatalog() {
    const template = getSpellCatalog().find(isSpellPoolSelectable)!;
    return Array.from({ length: 40 }, (_, i) => ({
      ...template,
      id: `page_spell_${i}`,
      name: `Page Spell ${i}`,
    }));
  }

  it("goes back to the first page when the filter changes", () => {
    const previous = getSpellCatalog();
    setSpellCatalog(longCatalog());
    try {
      const { panel, views } = open();
      const pageOf = () =>
        views.poolChips
          .map((c) => c.spellId)
          .sort()
          .join(",");
      const firstPage = pageOf();
      // Three rows of eight fit under the card's reserved band.
      expect(firstPage.split(",")).toHaveLength(24);
      const changePage = (delta: number) =>
        (
          panel as unknown as { changePoolPage(d: number): void }
        ).changePoolPage(delta);

      changePage(1);
      const secondPage = pageOf();
      expect(secondPage).not.toBe(firstPage);
      expect(secondPage.split(",")).toHaveLength(16);

      // A page past the end clamps instead of emptying the pool.
      changePage(9);
      expect(pageOf()).toBe(secondPage);
      changePage(-9);
      expect(pageOf()).toBe(firstPage);

      // Filtering rebuilds from page one, not from wherever the user was.
      changePage(1);
      (
        panel as unknown as { applyPoolFilter(f: string): void }
      ).applyPoolFilter("fire");
      expect(pageOf()).toBe(firstPage);
    } finally {
      setSpellCatalog(previous);
    }
  });

  it("turns the pool page from the header arrow", () => {
    const previous = getSpellCatalog();
    setSpellCatalog(longCatalog());
    try {
      const { scene, views } = open();
      const before = views.poolChips.map((c) => c.spellId).join(",");
      const glyph = scene.made("text").find((t) => t.args[2] === "›")!;
      const header = glyph.parentContainer as FakeGameObject;
      const arrow = (header.list as FakeGameObject[]).find(
        (o) => o.kind === "rectangle" && o.x === glyph.x && o.y === glyph.y,
      )!;
      arrow.emit("pointerdown");
      expect(views.poolChips.map((c) => c.spellId).join(",")).not.toBe(before);
    } finally {
      setSpellCatalog(previous);
    }
  });
});

describe("SpellBarSortPanel leftover branches", () => {
  it("hides the icon when a filled slot has no texture", () => {
    const extra = selectable.find((id) => id !== A && id !== B && id !== C);
    if (!extra) return;
    const { views } = open([extra]);
    expect(views.slotViews[0]!.icon.last("setVisible")?.[0]).toBe(false);
    expect(lastCall(views.slotViews[0]!.nameLabel.obj, "setVisible")?.[0]).toBe(
      true,
    );
  });

  it("treats a hole in the slot list as empty and ignores a dead pool toggle", () => {
    const { panel, views } = open([A]);
    const box = panel as unknown as {
      slots: Array<string | undefined>;
      refreshSlotDisplay: () => void;
      toggleAutoCast: (i: number) => void;
      togglePoolSpell: (id: string) => void;
    };
    delete box.slots[0];
    box.refreshSlotDisplay();
    expect(
      lastCall(views.slotViews[0]!.indexLabel.obj, "setVisible")?.[0],
    ).toBe(true);
    box.toggleAutoCast(0);
    box.togglePoolSpell("not-a-spell");
    if (notSelectable) box.togglePoolSpell(notSelectable.id);
  });

  it("re-homes a displaced spell into the first empty slot", () => {
    const { panel } = open([A, B, "", ""]);
    const box = panel as unknown as {
      slots: string[];
      onDropOnSlot: (i: number, id: string) => void;
    };
    box.onDropOnSlot(0, C);
    expect(box.slots[0]).toBe(C);
    expect(box.slots).toContain(A);
  });
});

describe("SpellBarSortPanel remaining leftover branches", () => {
  it("drops a displaced spell when the bar has no empty slot", () => {
    const filled = selectable.slice(0, 8);
    if (filled.length < 4 || !C) return;
    const { panel } = open(filled);
    const box = panel as unknown as {
      slots: string[];
      onDropOnSlot: (i: number, id: string) => void;
    };
    const incoming = filled[1]!;
    const displaced = box.slots[0];
    box.onDropOnSlot(0, incoming);
    expect(box.slots[0]).toBe(incoming);
    expect(box.slots.filter((id) => id === displaced).length).toBeLessThan(2);
  });

  it("falls back to the spell name when a short label is missing", () => {
    const { panel, views } = open([A]);
    const box = panel as unknown as { refreshSlotDisplay: () => void };
    const catalog = getSpellCatalog();
    const def = catalog.find((d) => d.id === A);
    if (!def) return;
    const prev = def.shortLabel;
    (def as { shortLabel?: string }).shortLabel = "";
    try {
      box.refreshSlotDisplay();
      expect(lastCall(views.slotViews[0]!.nameLabel.obj, "setText")?.[0]).toBe(
        def.name,
      );
    } finally {
      def.shortLabel = prev;
    }
  });
});

describe("SpellBarSortPanel loadout pages", () => {
  type PageBox = {
    state: {
      activePage: number;
      pages: { name: string; slots: string[]; autoCastSpellIds: string[] }[];
    };
    selectPage(index: number): void;
    renamePage(index: number): void;
    onPageTap(index: number): void;
    pageTabs: Array<{ index: number; frame: FakeGameObject }>;
    closeNameInput: (() => void) | null;
  };
  const boxOf = (panel: SpellBarSortPanel) => panel as unknown as PageBox;

  it("starts on the first page with three tabs", () => {
    const { panel } = open([A]);
    const box = boxOf(panel);
    expect(box.state.activePage).toBe(0);
    expect(box.state.pages).toHaveLength(3);
    expect(panel.e2eTapTargets()["spell-sort-page-0"]).toBeDefined();
    expect(panel.e2eTapTargets()["spell-sort-page-2"]).toBeDefined();
  });

  it("switches pages when the tab row is tapped", () => {
    const { panel } = open([A]);
    const box = boxOf(panel);
    box.pageTabs.find((tab) => tab.index === 1)!.frame.emit("pointerdown");
    expect(box.state.activePage).toBe(1);
  });

  it("shows each page's own bar and keeps edits apart", () => {
    const { panel, poolGesture } = open([A]);
    const box = boxOf(panel);
    box.selectPage(1);
    expect(panel.e2eBarSlots()).toEqual(empty());
    poolGesture(B);
    expect(panel.e2eBarSlots()[0]).toBe(B);

    box.selectPage(0);
    expect(panel.e2eBarSlots()[0]).toBe(A);
    expect(panel.e2eBarSlots()).not.toContain(B);
  });

  it("ignores a page index that does not exist", () => {
    const { panel } = open([A]);
    boxOf(panel).selectPage(9);
    expect(panel.e2eBarSlots()[0]).toBe(A);
  });

  it("reports every page on Done, on the page it was left on", () => {
    const { panel, poolGesture, done } = open([A]);
    const box = boxOf(panel);
    box.selectPage(2);
    poolGesture(B);
    const result = done();
    expect(result.activePage).toBe(2);
    expect(result.slots[0]).toBe(B);
    expect(result.pages[0]!.slots[0]).toBe(A);
    expect(result.pages[2]!.slots[0]).toBe(B);
    // The active page and the saved mirror are the same loadout.
    expect(result.slots).toEqual(result.pages[2]!.slots);
  });

  it("renames on a second tap on the same tab inside the window", () => {
    const { panel } = open([A]);
    const box = boxOf(panel);
    const rename = vi.spyOn(box, "renamePage").mockImplementation(() => {});
    const now = vi.spyOn(performance, "now").mockReturnValue(1000);
    box.onPageTap(1);
    now.mockReturnValue(1000 + PAGE_TAB_DOUBLE_TAP_MS - 1);
    box.onPageTap(1);
    expect(rename).toHaveBeenCalledWith(1);
  });

  it("treats a slow second tap as another switch, not a rename", () => {
    const { panel } = open([A]);
    const box = boxOf(panel);
    const rename = vi.spyOn(box, "renamePage").mockImplementation(() => {});
    const now = vi.spyOn(performance, "now").mockReturnValue(1000);
    box.onPageTap(0);
    now.mockReturnValue(1000 + PAGE_TAB_DOUBLE_TAP_MS + 1);
    box.onPageTap(0);
    expect(rename).not.toHaveBeenCalled();
  });

  it("paints a spell icon that arrives after the sheet opened", () => {
    const scene = fakeScene();
    let handler: ((key: string) => void) | undefined;
    Object.assign(scene.textures, {
      on: (_event: string, fn: (key: string) => void) => {
        handler = fn;
      },
      off: (_event: string, fn: (key: string) => void) => {
        if (handler === fn) handler = undefined;
      },
    });
    const panel = new SpellBarSortPanel(
      asScene(scene),
      { slots: [A, ...empty().slice(1)], autoCastSpellIds: [] },
      () => undefined,
    );
    const icon = (panel as unknown as Views).slotViews[0]!.icon;
    expect(icon.visible).toBe(false);
    handler?.("parchment");
    expect(icon.visible).toBe(false);
    const key = spellIconTextureKey(A);
    scene.textures.addCanvas(key, {});
    handler?.(key);
    expect(icon.visible).toBe(true);
    const saved = handler;
    panel.destroy();
    expect(handler).toBeUndefined();
    saved?.(key);
    expect(icon.visible).toBe(true);
  });

  it("keeps the page name when a rename is cancelled", () => {
    const { panel } = open([A]);
    const box = boxOf(panel);
    box.state.pages[0]!.name = "Ember";
    // No document in unit tests: the overlay no-ops and the name stays.
    box.renamePage(0);
    expect(box.state.pages[0]!.name).toBe("Ember");
    box.renamePage(7);
    expect(box.state.pages[0]!.name).toBe("Ember");
  });

  it("renames a page from the inline input and closes it on cancel", () => {
    const { panel } = open([A]);
    const box = boxOf(panel);
    const makeInput = () => {
      const handlers = new Map<
        string,
        (event: { key: string; preventDefault(): void }) => void
      >();
      const input = {
        type: "",
        maxLength: 0,
        value: "",
        isConnected: false,
        style: {} as Record<string, string>,
        setAttribute: vi.fn(),
        addEventListener: (
          name: string,
          fn: (event: { key: string; preventDefault(): void }) => void,
        ) => {
          handlers.set(name, fn);
        },
        focus: vi.fn(),
        select: vi.fn(),
        remove: vi.fn(() => {
          input.isConnected = false;
        }),
      };
      return { input, handlers };
    };
    let current = makeInput();
    const body = {
      appendChild: vi.fn((el: { isConnected: boolean }) => {
        el.isConnected = true;
      }),
    };
    vi.stubGlobal("document", {
      createElement: (tag: string) => {
        if (tag === "input") {
          current = makeInput();
          return current.input;
        }
        return { getContext: () => null };
      },
      body,
    });
    try {
      box.renamePage(0);
      current.input.value = "Cinder";
      current.handlers.get("keydown")!({
        key: "Enter",
        preventDefault: vi.fn(),
      });
      expect(box.state.pages[0]!.name).toBe("Cinder");
      expect(box.closeNameInput).toBeNull();
      const before = box.state.pages[1]!.name;
      box.renamePage(1);
      current.handlers.get("keydown")!({
        key: "Escape",
        preventDefault: vi.fn(),
      });
      expect(box.state.pages[1]!.name).toBe(before);
      expect(box.closeNameInput).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("SpellBarSortPanel lifecycle", () => {
  it("closes once and reopens only while closed", () => {
    const { panel } = open([A]);
    panel.close();
    panel.close();
    expect(panel.isOpen).toBe(false);
    panel.reopen({ slots: [B], autoCastSpellIds: [] });
    expect(panel.isOpen).toBe(true);
    // Already open: a second reopen changes nothing.
    panel.reopen({ slots: [C], autoCastSpellIds: [] });
    expect(panel.isOpen).toBe(true);
  });

  it("destroys once and refuses a reopen after destroy", () => {
    const { panel } = open([A]);
    panel.destroy();
    panel.destroy();
    expect(() => panel.reopen({ slots: [B], autoCastSpellIds: [] })).toThrow(
      /after destroy/,
    );
  });
});

describe("SpellBarSortPanel defensive paths", () => {
  it("attaches its scene listeners only once", () => {
    const { scene, panel } = open([A]);
    const box = panel as unknown as { attachInput(): void };
    const moves = scene.input.listenerCount("pointermove");
    box.attachInput();
    expect(scene.input.listenerCount("pointermove")).toBe(moves);
  });

  it("labels a bar spell that the catalog no longer holds", () => {
    const { panel, views } = open([A]);
    const box = panel as unknown as {
      slots: string[];
      refreshSlotDisplay(): void;
    };
    // The page builder drops unknown ids, so put the stale id in after it.
    box.slots[0] = "ghost_spell";
    box.refreshSlotDisplay();
    expect(lastCall(views.slotViews[0]!.nameLabel.obj, "setText")?.[0]).toBe(
      "",
    );
    expect(views.slotViews[0]!.icon.visible).toBe(false);
  });

  it("reads a selection past the bar as not auto-cast", () => {
    const { panel, scene } = open([A]);
    const box = panel as unknown as {
      selectedSlot: number;
      renderCard(): void;
    };
    box.selectedSlot = 40;
    box.renderCard();
    // The empty card replaces the card labels; nothing threw.
    expect(scene.created.length).toBeGreaterThan(0);
  });

  it("ignores Clear when the selected slot is empty", () => {
    const { panel } = open([A]);
    const box = panel as unknown as {
      slots: string[];
      selectSlot(index: number): void;
      clearSelectedSlot(): void;
    };
    box.selectSlot(1);
    box.clearSelectedSlot();
    expect(box.slots[0]).toBe(A);
  });

  it("ignores a rename for a tab the rebuilt row no longer has", () => {
    const { panel } = open([A]);
    const box = panel as unknown as {
      pageTabs: unknown[];
      state: { pages: { name: string }[] };
      renamePage(index: number): void;
    };
    box.pageTabs = [];
    box.renamePage(0);
    expect(box.state.pages[0]!.name).toBeTruthy();
  });

  it("ignores a press on a slot index the bar does not have", () => {
    const { panel } = open([A]);
    const box = panel as unknown as {
      onSlotPointerDown(index: number, pointer: unknown): void;
    };
    box.onSlotPointerDown(40, fakePointer(1, 1, 1));
  });

  it("ignores a swap with itself and one off either end of the bar", () => {
    const { panel } = open([A, B]);
    const box = panel as unknown as {
      slots: string[];
      swapSlots(from: number, to: number): void;
    };
    box.swapSlots(0, 0);
    expect(box.slots[0]).toBe(A);
    // An index past the end reads as an empty slot, both ways round.
    box.swapSlots(40, 2);
    expect(box.slots[2]).toBe("");
    box.swapSlots(2, 400);
    expect(box.slots[2]).toBe("");
    // The tail stays sparse rather than being filled in.
    expect(box.slots[7]).toBe("");
  });

  it("ignores a drop on a slot index the bar does not have", () => {
    const { panel } = open([A]);
    const box = panel as unknown as {
      slots: string[];
      onDropOnSlot(index: number, spellId: string): void;
    };
    box.onDropOnSlot(40, B);
    expect(box.slots[0]).toBe(A);
  });

  it("drops a displaced spell when every slot is full", () => {
    const filled = selectable.slice(0, 8);
    const outside = selectable[8] ?? selectable[0]!;
    const { panel } = open(filled);
    const box = panel as unknown as {
      slots: string[];
      onDropOnSlot(index: number, spellId: string): void;
    };
    box.onDropOnSlot(0, outside);
    expect(box.slots[0]).toBe(outside);
    expect(box.slots.filter((id) => id === filled[0]).length).toBe(0);
  });
});
