import { describe, expect, it } from "vitest";
import { talentFixture } from "../../test/talentFixture";
import {
  firstNodeId,
  learnRefusalText,
  prereqHint,
  talentActionState,
  talentPaintKey,
  treeFirstNode,
} from "./talentPanelDecisions";

const catalog = talentFixture();
const tree = (id: string) => catalog.trees.find((t) => t.id === id)!;

describe("firstNodeId", () => {
  it("opens on the station-I node", () => {
    expect(firstNodeId(tree("a"))).toBe("a1");
    expect(firstNodeId(tree("b"))).toBe("b1");
  });

  it("falls back to the first node, then to nothing", () => {
    const parked = structuredClone(tree("b"));
    parked.nodes = parked.nodes.map((n) => ({ ...n, station: 2 }));
    expect(firstNodeId(parked)).toBe("b1");
    expect(firstNodeId({ ...parked, nodes: [] })).toBe("");
  });
});

describe("treeFirstNode", () => {
  it("returns the node id, or null for a tree the catalog lacks", () => {
    expect(treeFirstNode(catalog, "b")).toBe("b1");
    expect(treeFirstNode(catalog, "nope")).toBeNull();
  });
});

describe("prereqHint", () => {
  it("names the first unmet parent of a chained node", () => {
    // Two vigils in another tree open station 2, so the chain is what is left.
    expect(prereqHint(catalog, { ranks: { b1: 2 }, earned: 4 }, "a2x")).toBe(
      "Needs A One",
    );
  });

  it("says nothing once the parent is ranked", () => {
    expect(
      prereqHint(catalog, { ranks: { a1: 1, b1: 2 }, earned: 4 }, "a2x"),
    ).toBe("");
  });

  it("leaves the row gate to the Learn refusal line", () => {
    // Nothing spent: station 2 is row-locked, so the chain is not the reason.
    expect(prereqHint(catalog, { ranks: {}, earned: 4 }, "a2x")).toBe("");
  });

  it("says nothing for an unknown node", () => {
    expect(prereqHint(catalog, { ranks: {}, earned: 4 }, "nope")).toBe("");
  });
});

describe("learnRefusalText", () => {
  it("says nothing when the purse is empty", () => {
    expect(learnRefusalText(catalog, { ranks: {}, earned: 0 }, "a2x", 0)).toBe(
      "",
    );
  });

  it("reports the row gate before the chain", () => {
    expect(learnRefusalText(catalog, { ranks: {}, earned: 1 }, "a2x", 1)).toBe(
      "2 vigils to open this station",
    );
  });

  it("reports the chain once the row gate is open", () => {
    expect(
      learnRefusalText(
        catalog,
        { ranks: { b1: 1, b2: 1 }, earned: 4 },
        "a2y",
        4,
      ),
    ).toBe("Needs A One 0/1");
  });

  it("says nothing for an unknown node", () => {
    expect(learnRefusalText(catalog, { ranks: {}, earned: 4 }, "nope", 4)).toBe(
      "",
    );
  });
});

describe("talentActionState", () => {
  const state = (
    talents: { ranks: Record<string, number>; earned: number },
    input: Partial<Parameters<typeof talentActionState>[2]> = {},
  ) =>
    talentActionState(catalog, talents, {
      view: "tree",
      tree: tree("a"),
      nodeId: "a1",
      resetArmed: false,
      ...input,
    });

  it("labels a learnable node and keeps Learn on the tree view", () => {
    const s = state({ ranks: {}, earned: 4 });
    expect(s.learn).toEqual({
      label: "LEARN · 1 VIGIL",
      visible: true,
      enabled: true,
    });
    expect(s.reset).toEqual({
      label: "RESET · FREE",
      enabled: false,
      visible: true,
    });
  });

  it("says MAXED on a full node and arms the reset label", () => {
    const s = state({ ranks: { a1: 2 }, earned: 4 }, { resetArmed: true });
    expect(s.learn.label).toBe("MAXED");
    expect(s.learn.enabled).toBe(false);
    expect(s.reset).toEqual({
      label: "CONFIRM RESET",
      enabled: true,
      visible: true,
    });
  });

  it("hides Learn on the pact web and on an empty tree", () => {
    expect(
      state({ ranks: {}, earned: 4 }, { view: "pacts" }).learn.visible,
    ).toBe(false);
    expect(
      state({ ranks: {}, earned: 4 }, { tree: { ...tree("a"), nodes: [] } })
        .learn.visible,
    ).toBe(false);
  });

  it("keeps Learn enabled for an unknown node only when it can be learned", () => {
    const s = state({ ranks: {}, earned: 4 }, { nodeId: "nope" });
    expect(s.learn.label).toBe("MAXED");
    expect(s.learn.enabled).toBe(false);
  });

  it("greys Learn when the purse is empty", () => {
    const s = state({ ranks: {}, earned: 0 });
    expect(s.learn.enabled).toBe(false);
  });
});

describe("talentPaintKey", () => {
  const base = {
    view: "tree" as const,
    treeId: "a",
    nodeId: "a1",
    pactId: "p1",
    resetArmed: false,
    talents: { ranks: {}, earned: 4 },
    free: 4,
    artReady: true,
  };

  it("is stable for equal input", () => {
    expect(talentPaintKey(base)).toBe(talentPaintKey({ ...base }));
  });

  it("changes with every field a repaint draws", () => {
    const first = talentPaintKey(base);
    expect(talentPaintKey({ ...base, view: "pacts" })).not.toBe(first);
    expect(talentPaintKey({ ...base, treeId: "b" })).not.toBe(first);
    expect(talentPaintKey({ ...base, nodeId: "a2x" })).not.toBe(first);
    expect(talentPaintKey({ ...base, pactId: "p2" })).not.toBe(first);
    expect(talentPaintKey({ ...base, resetArmed: true })).not.toBe(first);
    expect(talentPaintKey({ ...base, free: 3 })).not.toBe(first);
    expect(talentPaintKey({ ...base, artReady: false })).not.toBe(first);
    expect(
      talentPaintKey({ ...base, talents: { ranks: { a1: 1 }, earned: 4 } }),
    ).not.toBe(first);
    expect(
      talentPaintKey({ ...base, talents: { ranks: {}, earned: 5 } }),
    ).not.toBe(first);
  });
});
