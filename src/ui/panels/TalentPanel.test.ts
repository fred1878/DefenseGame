import { afterEach, describe, expect, it, vi } from "vitest";
import { UI_FRAMES, uiPartKey } from "../../content/uiParts";
import { createNewSave } from "../../core/save/GameState";
import type { SaveGame } from "../../core/save/saveTypes";
import { DEBUG_INFINITE_TALENT_POINTS_KEY } from "../../debug/debugEconomy";
import { fakeEventData, fakePointer } from "../../test/fakeInput";
import { asScene, fakeScene, type FakeGameObject } from "../../test/fakeScene";
import { restoreFontLoading, stubFontLoading } from "../../test/fontLoading";
import { talentFixture } from "../../test/talentFixture";
import { getTalentCatalog } from "../../talents/talentCatalog";
import type { TalentCatalog } from "../../talents/talentTypes";
import { isTalentPanelArtKey, TalentPanel } from "./TalentPanel";
import { TALENT_ICON_SHEET } from "../talentPanel/talentIcons";
import { DG } from "../talentPanel/talentPanelTheme";

type Internals = {
  learnBtn: { container: FakeGameObject };
  resetBtn: { container: FakeGameObject };
  closeBtn: { container: FakeGameObject };
  statusText: FakeGameObject;
  selectNode(id: string): void;
  toggleView(): void;
  hoverNodeId: string | null;
  hoverLayer: FakeGameObject;
};

function textOf(t: FakeGameObject): string {
  return String(t.last("setText")?.[0] ?? t.args[2] ?? "");
}

/** Text still alive in a container (`clearLayer` destroys children). */
function liveTexts(layer: FakeGameObject): string[] {
  const kids = (layer as unknown as { list: FakeGameObject[] }).list;
  return kids.filter((c) => !c.destroyed).map(textOf);
}

function openPanel(
  init: Partial<SaveGame> = {},
  opts: {
    textures?: string[];
    fonts?: unknown;
    catalog?: TalentCatalog;
    registry?: Record<string, unknown>;
  } = {},
) {
  let save: SaveGame = {
    ...createNewSave(),
    talents: { ranks: {}, earned: 4 },
    gold: 100,
    ...init,
  };
  const scene = fakeScene({ textures: opts.textures ?? [] });
  for (const [key, value] of Object.entries(opts.registry ?? {}))
    scene.registry.set(key, value);
  const listeners = new Map<string, (key?: string) => void>();
  const added: string[] = [];
  Object.assign(scene.textures, {
    addBase64: (key: string) => added.push(key),
    on: (ev: string, fn: (key?: string) => void) => listeners.set(ev, fn),
    off: (ev: string) => listeners.delete(ev),
  });
  if (opts.fonts !== undefined)
    vi.stubGlobal("document", { fonts: opts.fonts });
  const onChange = vi.fn((next: SaveGame) => {
    save = next;
  });
  const onDismiss = vi.fn();
  const panel = new TalentPanel(
    asScene(scene),
    () => save,
    onChange,
    onDismiss,
    opts.catalog ?? talentFixture(),
  );
  const ui = panel as unknown as Internals;
  const tap = (c: FakeGameObject) => {
    c.emit("pointerdown", fakePointer(0, 0, 1), 0, 0, fakeEventData());
    scene.input.hitTestPointer.mockReturnValueOnce([c]);
    scene.input.emit("pointerup", fakePointer(0, 0, 1));
  };
  return {
    panel,
    ui,
    scene,
    tap,
    onChange,
    onDismiss,
    listeners,
    added,
    save: () => save,
  };
}

describe("TalentPanel", () => {
  afterEach(async () => {
    await restoreFontLoading();
  });

  it("previews a node's requirement line on hover", () => {
    const p = openPanel();
    const target = p.panel.e2eTapTargets()["talents-node-a2y"]!;
    const before = p.scene.made("text").length;
    p.scene.input.emit("pointermove", fakePointer(target.x, target.y));
    const hoverTexts = p.scene.made("text").slice(before).map(textOf);
    expect(hoverTexts).toContain("Needs A One 0/1");
    // Hovering the same node again does not rebuild the preview.
    const shown = p.scene.made("text").length;
    p.scene.input.emit("pointermove", fakePointer(target.x, target.y + 2));
    expect(p.scene.made("text")).toHaveLength(shown);
    // Off the node clears it.
    const created = p.scene.made("text").slice(before) as FakeGameObject[];
    p.scene.input.emit("pointermove", fakePointer(2, 2));
    expect(created.every((t) => t.destroyed)).toBe(true);
  });

  it("does not preview a node with no prerequisites", () => {
    const p = openPanel();
    const target = p.panel.e2eTapTargets()["talents-node-a1"]!;
    const before = p.scene.made("text").length;
    p.scene.input.emit("pointermove", fakePointer(target.x, target.y));
    expect(p.scene.made("text")).toHaveLength(before);
  });

  it("keeps the preview after the finger lifts and drops it on a tap elsewhere", () => {
    const p = openPanel();
    const target = p.panel.e2eTapTargets()["talents-node-a2y"]!;
    // Touch: press the node, drag across it, lift.
    p.scene.input.emit("pointerdown", fakePointer(target.x, target.y));
    p.scene.input.emit("pointermove", fakePointer(target.x + 2, target.y));
    expect(p.ui.hoverNodeId).toBe("a2y");
    p.scene.input.emit("pointerup", fakePointer(target.x + 2, target.y));
    // The tap repaints the board; the preview is redrawn over it, not just
    // remembered as an id pointing into the old board.
    expect(p.ui.hoverNodeId).toBe("a2y");
    expect(liveTexts(p.ui.hoverLayer)).toContain("Needs A One 0/1");
    // A tap on empty space is what puts it away.
    p.scene.input.emit("pointerdown", fakePointer(2, 2));
    p.scene.input.emit("pointerup", fakePointer(2, 2));
    expect(p.ui.hoverNodeId).toBe(null);
    expect(liveTexts(p.ui.hoverLayer)).toEqual([]);
  });

  it("opens on a tree and its first station-I node", () => {
    const p = openPanel();
    expect(p.panel.selectedTree()).toBe("a");
    expect(p.panel.selectedTalentId()).toBe("a1");
    expect(p.panel.viewName()).toBe("tree");
    expect(p.panel.e2eTapTargets()["talents-node-a1"]).toBeTruthy();
    // Tree chips are tappable too, so a capture can switch trees.
    expect(p.panel.e2eTapTargets()["talents-tree-a"]).toBeTruthy();
    expect(p.panel.e2eTapTargets()["talents-tree-b"]).toBeTruthy();
  });

  it("learns ranks with the learn button and stops at max rank", () => {
    const p = openPanel();
    p.tap(p.ui.learnBtn.container);
    expect(p.save().talents.ranks.a1).toBe(1);
    p.tap(p.ui.learnBtn.container);
    expect(p.save().talents.ranks.a1).toBe(2);
    // Maxed: the button stops being usable.
    p.tap(p.ui.learnBtn.container);
    expect(p.save().talents.ranks.a1).toBe(2);
    expect(p.ui.learnBtn.container.alpha).toBeCloseTo(0.4);
  });

  it("refuses a row-locked node and says why, without charging vigils", () => {
    const p = openPanel({ talents: { ranks: {}, earned: 1 } });
    p.ui.selectNode("a2x");
    expect(p.panel.selectedTalentId()).toBe("a2x");
    p.tap(p.ui.learnBtn.container);
    expect(textOf(p.ui.statusText)).toBe("2 vigils to open this station");
    expect(p.onChange).not.toHaveBeenCalled();
  });

  it("tints an unselected tree that already has vigils spent", () => {
    const p = openPanel(
      { talents: { ranks: { b1: 2 }, earned: 4 } },
      { textures: [TALENT_ICON_SHEET.key] },
    );
    // Alpha is the open tree. Beta holds the spend, so its chip takes the
    // part-spent tint rather than the selected-tree tint.
    const tints = p.scene
      .made("image")
      .flatMap((img) => img.callsTo("setTint").map((args) => args[0]));
    expect(tints).toContain(DG.gold);
    expect(
      p.scene
        .made("text")
        .map(textOf)
        .some((t) => t === "2 AVAILABLE"),
    ).toBe(true);
  });

  it("says what a chained node needs, by name and rank", () => {
    const p = openPanel({ talents: { ranks: { b1: 1, b2: 1 }, earned: 4 } });
    p.ui.selectNode("a2x");
    p.tap(p.ui.learnBtn.container);
    expect(textOf(p.ui.statusText)).toBe("Needs A One 0/1");
  });

  it("resets for free after a confirm tap and never touches gold", () => {
    const p = openPanel({ talents: { ranks: { a1: 1 }, earned: 4 } });
    expect(p.panel.e2eTapTargets()["talents-reset"]).toBeTruthy();
    p.tap(p.ui.resetBtn.container);
    expect(
      p.scene
        .made("text")
        .map(textOf)
        .some((t) => t === "CONFIRM RESET"),
    ).toBe(true);
    expect(p.onChange).not.toHaveBeenCalled();
    p.tap(p.ui.resetBtn.container);
    expect(p.save().talents.ranks).toEqual({});
    expect(p.save().gold).toBe(100);
    p.tap(p.ui.resetBtn.container);
    expect(textOf(p.ui.statusText)).toBe("");
  });

  it("disables reset when nothing is spent", () => {
    const p = openPanel({ talents: { ranks: {}, earned: 4 } });
    expect(p.panel.e2eTapTargets()["talents-reset"]).toBeUndefined();
  });

  it("resolves a point to the node, chip, nav row and pact gem under it", () => {
    const p = openPanel();
    const targets = p.panel.e2eTapTargets();
    const node = targets["talents-node-a1"]!;
    const chip = targets["talents-tree-b"]!;
    const nav = targets["talents-nav"]!;
    expect(p.panel.tapTargetAt(node.x, node.y)).toBe("node-a1");
    expect(p.panel.tapTargetAt(chip.x, chip.y)).toBe("tree-b");
    expect(p.panel.tapTargetAt(nav.x, nav.y)).toBe("nav");
    p.ui.toggleView();
    const gem = p.panel.e2eTapTargets()["talents-pact-p1"]!;
    expect(p.panel.tapTargetAt(gem.x, gem.y)).toBe("pact-p1");
    // 60px above a node centre is outside its 76x96 rect: a miss.
    expect(p.panel.tapTargetAt(node.x, node.y - 60)).toBeNull();
  });

  it("only taps when the press and the release land on the same target", () => {
    const p = openPanel();
    const node = p.panel.e2eTapTargets()["talents-node-a2x"]!;
    // A drag that starts outside the panel and lifts over the node does nothing.
    p.scene.input.emit("pointerdown", fakePointer(4, 4, 7));
    p.scene.input.emit("pointerup", fakePointer(node.x, node.y, 7));
    expect(p.panel.selectedTalentId()).toBe("a1");
    // Neither does a drag from one target that ends on another.
    const chip = p.panel.e2eTapTargets()["talents-tree-b"]!;
    p.scene.input.emit("pointerdown", fakePointer(chip.x, chip.y, 7));
    p.scene.input.emit("pointerup", fakePointer(node.x, node.y, 7));
    expect(p.panel.selectedTalentId()).toBe("a1");
    expect(p.panel.selectedTree()).toBe("a");
    // A press and release on the node itself selects it, for that pointer only.
    p.scene.input.emit("pointerdown", fakePointer(node.x, node.y, 7));
    p.scene.input.emit("pointerup", fakePointer(node.x, node.y, 8));
    expect(p.panel.selectedTalentId()).toBe("a1");
    p.scene.input.emit("pointerdown", fakePointer(node.x, node.y, 7));
    p.scene.input.emit("pointerup", fakePointer(node.x, node.y, 7));
    expect(p.panel.selectedTalentId()).toBe("a2x");
  });

  it("shows seven chips and opens the Defender tree's parked nodes", () => {
    const p = openPanel({}, { catalog: getTalentCatalog() });
    const chips = Object.keys(p.panel.e2eTapTargets()).filter((k) =>
      k.startsWith("talents-tree-"),
    );
    expect(chips).toHaveLength(7);
    const defender = p.panel.e2eTapTargets()["talents-tree-defender"]!;
    p.scene.input.emit("pointerdown", fakePointer(defender.x, defender.y, 1));
    p.scene.input.emit("pointerup", fakePointer(defender.x, defender.y, 1));
    expect(p.panel.selectedTree()).toBe("defender");
    // The ten ranged nodes parked there until Defender's own kit is written.
    expect(
      Object.keys(p.panel.e2eTapTargets()).filter((k) =>
        k.startsWith("talents-node-"),
      ).length,
    ).toBeGreaterThan(0);
  });

  it("keeps an empty tree on its in-progress card", () => {
    const catalog = structuredClone(getTalentCatalog());
    catalog.trees.find((t) => t.id === "defender")!.nodes = [];
    const p = openPanel({}, { catalog });
    const chip = p.panel.e2eTapTargets()["talents-tree-defender"]!;
    p.scene.input.emit("pointerdown", fakePointer(chip.x, chip.y, 1));
    p.scene.input.emit("pointerup", fakePointer(chip.x, chip.y, 1));
    expect(p.panel.selectedTree()).toBe("defender");
    expect(
      Object.keys(p.panel.e2eTapTargets()).filter((k) =>
        k.startsWith("talents-node-"),
      ),
    ).toHaveLength(0);
  });

  it("switches to the pact web and back", () => {
    const p = openPanel({ talents: { ranks: { a1: 1, b1: 1 }, earned: 4 } });
    p.ui.toggleView();
    expect(p.panel.viewName()).toBe("pacts");
    expect(p.panel.e2eTapTargets()["talents-pact-p1"]).toBeTruthy();
    p.ui.toggleView();
    expect(p.panel.viewName()).toBe("tree");
  });

  it("repaints once the talent icon strip loads", () => {
    const p = openPanel({}, { textures: [] });
    // Text objects register their own canvas textures: those must not repaint.
    p.listeners.get("addtexture")?.("2f0c7a1e-5b0d-4c3e-9a51-0e1f2a3b4c5d");
    expect(p.scene.time.delayedCall).not.toHaveBeenCalled();
    p.listeners.get("addtexture")?.(TALENT_ICON_SHEET.key);
    expect(p.scene.time.delayedCall).toHaveBeenCalledOnce();
  });

  it("only icon, UI-part and UI-icon textures count as panel art", () => {
    expect(isTalentPanelArtKey(TALENT_ICON_SHEET.key)).toBe(true);
    expect(isTalentPanelArtKey("uipart_da-btn")).toBe(true);
    expect(isTalentPanelArtKey("ui_icons_24")).toBe(true);
    expect(isTalentPanelArtKey("9e8e3ba9-2510-4119-bcdb-7331d8dbe66c")).toBe(
      false,
    );
    expect(isTalentPanelArtKey(undefined)).toBe(false);
  });

  it("re-renders Pixelify titles after the font loads; close dismisses", async () => {
    const load = vi.fn(async () => []);
    const refresh = vi.spyOn(
      TalentPanel.prototype as unknown as { refresh: () => void },
      "refresh",
    );
    const p = openPanel({}, { fonts: { load } });
    expect(load).toHaveBeenCalled();
    for (const t of p.scene.made("text")) {
      t.style = { update: () => undefined };
    }
    const atOpen = refresh.mock.calls.length;
    await Promise.resolve();
    await Promise.resolve();
    expect(refresh.mock.calls.length).toBe(atOpen + 1);
    refresh.mockRestore();
    p.tap(p.ui.closeBtn.container);
    expect(p.onDismiss).toHaveBeenCalledOnce();
    // Close keeps the panel: the art listener stays until destroy.
    expect(p.listeners.has("addtexture")).toBe(true);
    p.panel.destroy();
    expect(p.onDismiss).toHaveBeenCalledOnce();
    expect(p.listeners.has("addtexture")).toBe(false);
  });

  it("reopens a closed panel, and refuses to reopen after destroy", () => {
    const p = openPanel();
    p.panel.close();
    expect(p.panel.isOpen).toBe(false);
    p.panel.reopen();
    expect(p.panel.isOpen).toBe(true);
    // Already open: nothing to restore.
    p.panel.reopen();
    expect(p.panel.isOpen).toBe(true);
    p.panel.destroy();
    expect(() => p.panel.reopen()).toThrow("TalentPanel.reopen after destroy");
  });

  it("ignores a font load that finishes after close or fails", async () => {
    const fonts = stubFontLoading();
    const p = openPanel();
    p.panel.destroy();
    // Settle every face the build asked for, not only the last one: the atlas
    // keeps a face marked loading until its own promise settles.
    expect(await fonts.settle()).toBeGreaterThan(0);
    const q = openPanel({}, { fonts: { load: async () => Promise.reject(1) } });
    await Promise.resolve();
    expect(q.onDismiss).not.toHaveBeenCalled();
    openPanel({}, { fonts: {} });
  });
});

describe("TalentPanel edges", () => {
  it("repaints for a loaded UI part and a new icon strip, queueing one paint", () => {
    const p = openPanel({}, { textures: [] });
    // A UI part is panel art but not the icon sheet.
    p.listeners.get("addtexture")?.("uipart_da-btn");
    expect(p.scene.time.delayedCall).toHaveBeenCalledTimes(1);
    // A second key that lands before the queued paint joins the same one.
    p.listeners.get("addtexture")?.("talent_icons_extra");
    expect(p.scene.time.delayedCall).toHaveBeenCalledTimes(1);
    // While the panel is up, the queued paint runs.
    const queued = p.scene.delayed.at(-1)!;
    queued.fn(...queued.args);
    expect(p.panel.isOpen).toBe(true);
  });

  it("skips a queued repaint and a late refresh after teardown", () => {
    const refresh = vi.spyOn(
      TalentPanel.prototype as unknown as { refresh: () => void },
      "refresh",
    );
    const p = openPanel();
    p.listeners.get("addtexture")?.(TALENT_ICON_SHEET.key);
    const atQueue = refresh.mock.calls.length;
    p.panel.destroy();
    const queued = p.scene.delayed.at(-1)!;
    queued.fn(...queued.args);
    expect(refresh.mock.calls.length).toBe(atQueue);
    // A font hook that fires after the teardown draws nothing either.
    const texts = p.scene.made("text").length;
    (p.panel as unknown as { refresh(): void }).refresh();
    expect(p.scene.made("text")).toHaveLength(texts);
  });

  it("opens on the remembered tree and skips one with nothing to read", () => {
    const remembered = openPanel({}, { registry: { talentTreeId: "a" } });
    expect(remembered.panel.selectedTree()).toBe("a");

    const catalog = structuredClone(getTalentCatalog());
    catalog.trees.find((t) => t.id === "defender")!.nodes = [];
    const empty = openPanel(
      {},
      { catalog, registry: { talentTreeId: "defender" } },
    );
    // An empty tree cannot be opened on, so the first filled tree wins.
    expect(empty.panel.selectedTree()).toBe(
      catalog.trees.filter((t) => t.nodes.length > 0)[0]!.id,
    );
  });

  it("falls back to the first tree when none has a node", () => {
    const catalog = structuredClone(getTalentCatalog());
    for (const tree of catalog.trees) tree.nodes = [];
    const p = openPanel({}, { catalog });
    expect(p.panel.selectedTree()).toBe(catalog.trees[0]!.id);
    expect(p.panel.selectedTalentId()).toBe("");
  });

  it("treats a save with no talents as an empty tree", () => {
    const p = openPanel({});
    expect(p.panel.e2eTapTargets()["talents-node-a1"]).toBeTruthy();
  });

  it("paints with no pacts and a tree the catalog no longer holds", () => {
    const catalog = structuredClone(getTalentCatalog());
    catalog.pacts = [];
    const p = openPanel({}, { catalog });
    p.ui.toggleView();
    expect(p.panel.viewName()).toBe("pacts");
    const internals = p.panel as unknown as {
      selectedTreeId: string;
      refresh(): void;
    };
    internals.selectedTreeId = "gone";
    internals.refresh();
    expect(p.panel.selectedTree()).toBe("gone");
  });

  it("previews nothing for a node the catalog no longer holds", () => {
    const p = openPanel();
    const internals = p.panel as unknown as {
      showHoverPreview(id: string): void;
      hoverNodeId: string | null;
    };
    internals.showHoverPreview("gone");
    // The id is remembered, but no plate is drawn for it.
    expect(internals.hoverNodeId).toBe("gone");
  });

  it("drops the hover plate below a node that sits near the header", () => {
    const catalog = structuredClone(talentFixture());
    const a1 = catalog.trees
      .find((t) => t.id === "a")!
      .nodes.find((n) => n.id === "a1")!;
    // Gating a station-I node is unusual but valid, and its plate has no room
    // under the header.
    a1.requires = [{ node: "b1", minRank: 1 }];
    const p = openPanel({}, { catalog });
    const node = p.panel.e2eTapTargets()["talents-node-a1"]!;
    p.scene.input.emit("pointermove", fakePointer(node.x, node.y));
    const plate = p.scene.made("graphics").at(-1)!;
    const rect = plate.last("fillRoundedRect")!;
    expect(Number(rect[1])).toBeGreaterThan(node.y);
  });

  it("ignores a ring tree the catalog no longer holds", () => {
    const p = openPanel();
    const internals = p.panel as unknown as {
      openTree(id: string): void;
      selectTree(id: string): void;
    };
    internals.openTree("gone");
    expect(p.panel.selectedTree()).toBe("a");
    // A chip id the catalog dropped clears the node selection instead.
    internals.selectTree("gone");
    expect(p.panel.selectedTalentId()).toBe("");
  });

  it("opens a tree from the pact ring", () => {
    const p = openPanel({ talents: { ranks: { a1: 1 }, earned: 4 } });
    p.ui.toggleView();
    const dot = p.panel.e2eTapTargets()["talents-dot-b"]!;
    p.scene.input.emit("pointerdown", fakePointer(dot.x, dot.y, 1));
    p.scene.input.emit("pointerup", fakePointer(dot.x, dot.y, 1));
    expect(p.panel.viewName()).toBe("tree");
    expect(p.panel.selectedTree()).toBe("b");
  });

  it("selects an empty tree and clears the node selection", () => {
    const catalog = structuredClone(getTalentCatalog());
    catalog.trees.find((t) => t.id === "defender")!.nodes = [];
    const p = openPanel({}, { catalog });
    const chip = p.panel.e2eTapTargets()["talents-tree-defender"]!;
    p.scene.input.emit("pointerdown", fakePointer(chip.x, chip.y, 1));
    p.scene.input.emit("pointerup", fakePointer(chip.x, chip.y, 1));
    expect(p.panel.selectedTree()).toBe("defender");
    expect(p.panel.selectedTalentId()).toBe("");
  });

  it("draws the nine-slice frames once their parts have loaded", () => {
    const parts = [
      ...new Set(Object.values(UI_FRAMES).map((f) => uiPartKey(f.part))),
    ];
    const p = openPanel({}, { textures: parts });
    expect(p.scene.made("nineslice").length).toBeGreaterThan(0);
  });

  it("shows an endless vigil count when the debug cheat is on", () => {
    const p = openPanel(
      {},
      { registry: { [DEBUG_INFINITE_TALENT_POINTS_KEY]: true } },
    );
    expect(p.scene.made("text").map(textOf)).toContain("∞ AVAILABLE");
  });
});

describe("TalentPanel lifecycle", () => {
  it("cancels an in-flight pointer gesture when the input cancels", () => {
    const p = openPanel();
    p.scene.input.emit("pointerdown", fakePointer(4, 4, 1));
    p.scene.input.emit("pointercancel", fakePointer(4, 4, 1));
    expect(p.panel.isOpen).toBe(true);
  });

  it("closes once, reopens while closed, and destroys once", () => {
    const p = openPanel();
    // Already open: a reopen changes nothing.
    p.panel.reopen();
    p.panel.close();
    p.panel.close();
    expect(p.panel.e2eTapTargets()).toEqual({});
    p.panel.reopen();
    expect(Object.keys(p.panel.e2eTapTargets()).length).toBeGreaterThan(0);
    p.panel.destroy();
    p.panel.destroy();
  });
});
