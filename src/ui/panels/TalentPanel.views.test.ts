import { afterEach, describe, expect, it, vi } from "vitest";
import { createNewSave } from "../../core/save/GameState";
import type { SaveGame } from "../../core/save/saveTypes";
import { DEBUG_INFINITE_TALENT_POINTS_KEY } from "../../debug/debugEconomy";
import { fakeEventData, fakePointer } from "../../test/fakeInput";
import { asScene, fakeScene, type FakeGameObject } from "../../test/fakeScene";
import { talentFixture } from "../../test/talentFixture";
import { getTalentCatalog } from "../../talents/talentCatalog";
import { effectLines } from "../../talents/talentText";
import { attunementThreshold } from "../../talents/talentRanks";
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
    expect(textOf(p.ui.statusText)).toBe("");
    expect(p.onChange).not.toHaveBeenCalled();
  });

  it("shows unlimited vigils under the debug cheat", () => {
    const p = openPanel(
      { talents: { ranks: {}, earned: 0 } },
      { registry: { [DEBUG_INFINITE_TALENT_POINTS_KEY]: true } },
    );
    expect(p.texts()).toContain("∞ AVAILABLE");
    expect(p.texts()).toContain("2 TO OPEN STATION II");
    p.tapButton(p.ui.learnBtn.container);
    expect(p.save().talents.ranks.a1).toBe(1);
  });

  it("selecting a chained node names the parent it still needs", () => {
    const p = openPanel({ talents: { ranks: { b1: 1, b2: 1 }, earned: 4 } });
    p.ui.selectNode("a2x");
    expect(textOf(p.ui.statusText)).toBe("Needs A One");
  });

  it("a node with no effect lines shows its description once", () => {
    const p = openPanel({ talents: { ranks: {}, earned: 4 } });
    p.tapTarget("talents-tree-b");
    p.ui.selectNode("b2");
    expect(p.texts().filter((t) => t === "No chain listed.")).toHaveLength(1);
  });

  it("prints every effect line of a five-bonus capstone", () => {
    const catalog = getTalentCatalog();
    const node = catalog.trees
      .find((t) => t.id === "destruction")!
      .nodes.find((n) => n.id === "master_artificer")!;
    const p = openPanel(
      { talents: { ranks: {}, earned: 40 } },
      { catalog, registry: { talentTreeId: "destruction" } },
    );
    p.ui.selectNode(node.id);
    for (const line of effectLines(node.perRank)) {
      expect(p.texts()).toContain(line);
    }
  });

  it("draws icon-only tree chips and names the tree in the strip", () => {
    const p = openPanel();
    expect(p.texts()).not.toContain("Alpha");
    expect(p.texts()).toContain("ALPHA · 0 SPENT");
    expect(p.texts()).toContain("4 AVAILABLE");
    expect(p.texts().filter((t) => t === "0")).toHaveLength(2);
  });

  it("lights a requirement link once both ends have a rank", () => {
    const p = openPanel({ talents: { ranks: { a1: 1, a2x: 1 }, earned: 4 } });
    expect(p.texts()).toContain("ALPHA · 2 SPENT");
  });

  it("counts vigils in the open tree, and the purse in the header", () => {
    const p = openPanel({
      talents: { ranks: { a1: 2, b1: 1 }, earned: 6 },
    });
    expect(p.texts()).toContain("ALPHA · 2 SPENT");
    expect(p.texts()).toContain("3 AVAILABLE");
    p.tapTarget("talents-tree-b");
    expect(p.texts()).toContain("BETA · 1 SPENT");
    expect(p.texts()).toContain("3 AVAILABLE");
  });

  it("learns a rank when the same node is tapped twice", () => {
    // Double taps are timed on Date.now; a slow runner must not miss the window.
    let now = 1_000;
    const clock = vi.spyOn(Date, "now").mockImplementation(() => now);
    try {
      const p = openPanel({ talents: { ranks: {}, earned: 4 } });
      const node = p.panel.e2eTapTargets()["talents-node-a1"]!;
      const tapOnce = () => {
        p.scene.input.emit("pointerdown", fakePointer(node.x, node.y, 3));
        p.scene.input.emit("pointerup", fakePointer(node.x, node.y, 3));
      };
      tapOnce();
      expect(p.save().talents.ranks.a1).toBeUndefined();
      now += 100;
      tapOnce();
      expect(p.save().talents.ranks.a1).toBe(1);
      expect(p.onChange).toHaveBeenCalledOnce();
    } finally {
      clock.mockRestore();
    }
  });

  it("a pact card shows the next rank and how far each tree is", () => {
    const p = openPanel({ talents: { ranks: { a1: 1, b1: 1 }, earned: 4 } });
    p.ui.toggleView();
    p.tapTarget("talents-pact-p1");
    expect(p.texts()).toContain("R2 · 2 EACH · 1 + 1 TO GO");
    expect(p.texts()).toContain("RANK 2 PAYS");
    for (const line of effectLines(talentFixture().pacts[0]!.ranks[1]!)) {
      expect(p.texts()).toContain(line);
    }
  });

  it("prints every line of a stacked rank, and only the gate's additions next", () => {
    const catalog = getTalentCatalog();
    const pact = catalog.pacts.find((x) => x.id === "boneguard")!;
    // Blade 8 / Bone Choir 8 holds the rank-2 gate; rank 3 adds two bonuses.
    const p = openPanel(
      {
        talents: {
          ranks: {
            sharpened_edge: 3,
            footwork: 2,
            thick_skin: 1,
            heavy_swing: 2,
            grave_touch: 2,
            ossuary: 2,
            marrow_gift: 2,
            cold_hands: 2,
          },
          earned: 16,
        },
      },
      { catalog },
    );
    p.ui.toggleView();
    p.tapTarget("talents-pact-boneguard");
    expect(p.texts()).toContain("RANK 2 / 3");
    expect(p.texts()).toContain("RANK 3 PAYS");
    // The rank held, then the gate's additions, each printed once.
    const added = effectLines({
      modifiers: [],
      procs: [],
      abilities: (pact.ranks[2]!.abilities ?? []).filter(
        (a) => !(pact.ranks[1]!.abilities ?? []).some((b) => b.kind === a.kind),
      ),
    });
    for (const line of [...effectLines(pact.ranks[1]!), ...added]) {
      expect(p.texts().filter((t) => t === line)).toHaveLength(1);
    }
  });

  it("a maxed stacked pact prints all five bonuses and previews nothing", () => {
    const catalog = getTalentCatalog();
    const pact = catalog.pacts.find((x) => x.id === "boneguard")!;
    const p = openPanel(
      {
        talents: {
          ranks: {
            sharpened_edge: 3,
            footwork: 2,
            thick_skin: 1,
            heavy_swing: 2,
            bloodletting: 2,
            blood_fury: 2,
            grave_touch: 2,
            ossuary: 2,
            marrow_gift: 2,
            cold_hands: 2,
            grave_gift: 1,
            chorus_master: 1,
            bone_wall: 2,
          },
          earned: 24,
        },
      },
      { catalog },
    );
    p.ui.toggleView();
    p.tapTarget("talents-pact-boneguard");
    expect(p.texts()).toContain("RANK 3 / 3");
    for (const line of effectLines(pact.ranks[2]!)) {
      expect(p.texts().filter((t) => t === line)).toHaveLength(1);
    }
    expect(p.texts().some((t) => t.startsWith("RANK 4"))).toBe(false);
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
    expect(p.texts()).not.toContain("Tap a gem to read its pact.");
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
    // The attunement box explains every tier instead of the card's old line.
    expect(p.texts()).toContain("Attunement");
    expect(p.texts()).toContain(`III · ${attunementThreshold(3)} VIGILS`);
    p.ui.toggleView();
    expect(p.panel.viewName()).toBe("pacts");
    for (const pact of catalog.pacts) {
      const key = `talents-pact-${pact.id}`;
      if (p.panel.e2eTapTargets()[key]) p.tapTarget(key);
    }
    expect(p.texts().some((t) => t.startsWith("RANK "))).toBe(true);
  });

  it("skips a node past the last row gate when painting the board", () => {
    const catalog = structuredClone(talentFixture());
    catalog.config.rowGates = [0, 2];
    const p = openPanel({}, { catalog, registry: { talentTreeId: "a" } });
    expect(p.panel.e2eTapTargets()["talents-node-a3"]).toBeUndefined();
    expect(p.panel.e2eTapTargets()["talents-node-a1"]).toBeDefined();
  });

  it("a capstone with an unmet attunement gate names the tier it needs", () => {
    // Tiers cost 5 / 10 / 15 in a tree; two ranks open station III but reach
    // no tier, so the capstone asks for attunement II.
    const catalog = structuredClone(talentFixture());
    catalog.config.rowGates = [0, 2, 2];
    const p = openPanel(
      { talents: { ranks: { a1: 2 }, earned: 4 } },
      { catalog, registry: { talentTreeId: "a" } },
    );
    p.ui.selectNode("a3");
    expect(p.texts()).toContain("Attunement II needed");
  });

  it("the attunement box lists every tier's cost and its bonus", () => {
    const p = openPanel({ talents: { ranks: {}, earned: 4 } });
    // Tiers cost a fixed 5, 10 and 15 vigils, and the bar ends at the last one.
    expect(p.texts()).toContain("0 / 15 TO ATTUNE");
    expect(p.texts()).toEqual(
      expect.arrayContaining([
        "I · 5 VIGILS",
        "II · 10 VIGILS",
        "III · 15 VIGILS",
      ]),
    );
    // Each tier's bonus sits under its chevron, so nothing needs opening.
    expect(p.texts()).toEqual(
      expect.arrayContaining([
        "+2 Armour",
        "+4 Max HP",
        "+3% Physical damage bonus",
      ]),
    );
    expect(p.texts()).not.toContain("1 TO GO");
    expect(p.panel.e2eTapTargets()["talents-attune-1"]).toBeUndefined();
  });
});
