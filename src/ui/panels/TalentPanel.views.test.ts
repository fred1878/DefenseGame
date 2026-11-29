import { afterEach, describe, expect, it, vi } from "vitest";
import { createNewSave } from "../../core/save/GameState";
import type { SaveGame } from "../../core/save/saveTypes";
import { DEBUG_INFINITE_TALENT_POINTS_KEY } from "../../debug/debugEconomy";
import { fakeEventData, fakePointer } from "../../test/fakeInput";
import { asScene, fakeScene, type FakeGameObject } from "../../test/fakeScene";
import { talentFixture } from "../../test/talentFixture";
import { getTalentCatalog } from "../../talents/talentCatalog";
import type { TalentCatalog } from "../../talents/talentTypes";
import { TalentPanel } from "./TalentPanel";

type Internals = {
  learnBtn: { container: FakeGameObject };
  statusText: FakeGameObject;
  selectNode(id: string): void;
  toggleView(): void;
};

function textOf(t: FakeGameObject): string {
  return String(t.last("setText")?.[0] ?? t.args[2] ?? "");
}

function openPanel(
  init: Partial<SaveGame> = {},
  opts: {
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
  const scene = fakeScene({ textures: [] });
  Object.assign(scene.textures, {
    addBase64: () => undefined,
    on: () => undefined,
    off: () => undefined,
  });
  for (const [k, v] of Object.entries(opts.registry ?? {})) {
    scene.registry.set(k, v);
  }
  const onChange = vi.fn((next: SaveGame) => {
    save = next;
  });
  const panel = new TalentPanel(
    asScene(scene),
    () => save,
    onChange,
    vi.fn(),
    opts.catalog ?? talentFixture(),
  );
  const ui = panel as unknown as Internals;
  /** Press and release on one of the panel's own tap targets. */
  const tapTarget = (key: string) => {
    const t = panel.e2eTapTargets()[key];
    if (!t) throw new Error(`no tap target ${key}`);
    scene.input.emit("pointerdown", fakePointer(t.x, t.y, 1));
    scene.input.emit("pointerup", fakePointer(t.x, t.y, 1));
  };
  /** Tap a button container (pointer down on it, release over it). */
  const tapButton = (c: FakeGameObject) => {
    c.emit("pointerdown", fakePointer(0, 0, 1), 0, 0, fakeEventData());
    scene.input.hitTestPointer.mockReturnValueOnce([c]);
    scene.input.emit("pointerup", fakePointer(0, 0, 1));
  };
  /** Every text still on screen. */
  const texts = () =>
    scene
      .made("text")
      .filter((t) => !t.destroyed)
      .map(textOf);
  return {
    panel,
    ui,
    scene,
    tapTarget,
    tapButton,
    texts,
    onChange,
    save: () => save,
  };
}

describe("TalentPanel views", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("reopens on the tree it was last left on", () => {
    const p = openPanel({}, { registry: { talentTreeId: "b" } });
    expect(p.panel.selectedTree()).toBe("b");
    expect(p.panel.selectedTalentId()).toBe("b1");
  });

  it("skips a remembered tree that has no nodes yet", () => {
    const catalog = structuredClone(talentFixture());
    catalog.trees.find((t) => t.id === "b")!.nodes = [];
    const p = openPanel({}, { catalog, registry: { talentTreeId: "b" } });
    expect(p.panel.selectedTree()).toBe("a");
  });

  it("opens on the first node when no node sits in station I", () => {
    const catalog = structuredClone(talentFixture());
    const a = catalog.trees.find((t) => t.id === "a")!;
    a.nodes = a.nodes.filter((n) => n.station !== 1);
    const p = openPanel({}, { catalog });
    expect(p.panel.selectedTalentId()).toBe(a.nodes[0]!.id);
  });

  it("says no vigils are left when learning with none to spend", () => {
    const p = openPanel({ talents: { ranks: { a1: 1 }, earned: 1 } });
    p.ui.selectNode("b1");
    p.tapButton(p.ui.learnBtn.container);
    expect(textOf(p.ui.statusText)).toBe("No vigils left — win a night");
    expect(p.onChange).not.toHaveBeenCalled();
  });

  it("shows unlimited vigils under the debug cheat", () => {
    const p = openPanel(
      { talents: { ranks: {}, earned: 0 } },
      { registry: { [DEBUG_INFINITE_TALENT_POINTS_KEY]: true } },
    );
    expect(p.texts()).toContain("✦ ∞ LEFT");
    expect(p.texts()).toContain("∞ VIGILS REMAINING");
    p.tapButton(p.ui.learnBtn.container);
    expect(p.save().talents.ranks.a1).toBe(1);
  });

  it("selecting a chained node names the parent it still needs", () => {
    const p = openPanel({ talents: { ranks: { b1: 1, b2: 1 }, earned: 4 } });
    p.ui.selectNode("a2x");
    expect(textOf(p.ui.statusText)).toBe("Needs A One");
  });

  it("a node with no effect lines shows its description", () => {
    const p = openPanel({ talents: { ranks: {}, earned: 4 } });
    p.tapTarget("talents-tree-b");
    p.ui.selectNode("b2");
    expect(p.texts()).toContain("No chain listed.");
  });

  it("the pact web: tap a gem, read its rank, and jump to a tree", () => {
    const p = openPanel({
      talents: { ranks: { a1: 1, b1: 1 }, earned: 4 },
    });
    p.tapTarget("talents-nav");
    expect(p.panel.viewName()).toBe("pacts");
    expect(p.texts()).toContain("TREES");
    p.tapTarget("talents-pact-p1");
    expect(p.texts()).toContain("RANK 1 / 3");
    expect(p.texts()).toContain("1 EARNED");
    // A tree dot on the ring opens that tree.
    p.tapTarget("talents-dot-b");
    expect(p.panel.viewName()).toBe("tree");
    expect(p.panel.selectedTree()).toBe("b");
    expect(p.panel.selectedTalentId()).toBe("b1");
  });

  it("an unearned pact reads NO RANK YET", () => {
    const p = openPanel({ talents: { ranks: { a1: 1 }, earned: 4 } });
    p.ui.toggleView();
    expect(p.texts()).toContain("NO RANK YET");
    expect(p.texts()).toContain("0 EARNED");
  });

  it("the pact web without any pacts asks for a gem", () => {
    const catalog = structuredClone(talentFixture());
    catalog.pacts = [];
    const p = openPanel({}, { catalog });
    p.ui.toggleView();
    expect(p.texts()).toContain("Tap a gem to read its pact.");
  });

  it("draws the shipped trees deep into a build", () => {
    const catalog = getTalentCatalog();
    const blade = catalog.trees.find((t) => t.id === "blade")!;
    // Every Blade node maxed (the capstones too) plus a little Destruction.
    const ranks: Record<string, number> = {};
    for (const n of blade.nodes) ranks[n.id] = n.maxRank;
    ranks.kindling = 3;
    const p = openPanel(
      { talents: { ranks, earned: 200 } },
      { catalog, registry: { talentTreeId: "blade" } },
    );
    const capstone = blade.nodes.find(
      (n) => n.station === catalog.config.rowGates.length,
    )!;
    p.ui.selectNode(capstone.id);
    expect(p.texts().some((t) => /ATTUNED/.test(t))).toBe(true);
    p.ui.toggleView();
    expect(p.panel.viewName()).toBe("pacts");
    for (const pact of catalog.pacts) {
      const key = `talents-pact-${pact.id}`;
      if (p.panel.e2eTapTargets()[key]) p.tapTarget(key);
    }
    expect(p.texts().some((t) => t.startsWith("RANK "))).toBe(true);
  });

  it("a capstone with an unmet attunement gate says NEEDED", () => {
    const catalog = getTalentCatalog();
    const blade = catalog.trees.find((t) => t.id === "blade")!;
    const capstone = blade.nodes.find(
      (n) =>
        n.station === catalog.config.rowGates.length &&
        (n.attunement ?? catalog.config.capstoneAttunement) > 0,
    )!;
    const p = openPanel(
      { talents: { ranks: {}, earned: 0 } },
      { catalog, registry: { talentTreeId: "blade" } },
    );
    p.ui.selectNode(capstone.id);
    expect(p.texts().some((t) => t.endsWith("— NEEDED"))).toBe(true);
  });
});
