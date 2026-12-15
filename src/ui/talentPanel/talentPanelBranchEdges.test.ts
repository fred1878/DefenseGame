import { describe, expect, it } from "vitest";
import { talentFixture } from "../../test/talentFixture";
import { attunementBoxView } from "./attunementBox";
import { pactRingView } from "./pactRing";
import { placeStation } from "./talentBoardGrid";
import { TALENT_LAYOUT as L } from "./talentPanelLayout";
import { learnRefusalText } from "./talentPanelDecisions";
import { layoutPactRing } from "./talentPactRingLayout";

type StationNode = Parameters<typeof placeStation>[0][number];

/** A station node with only the fields `placeStation` reads. */
const stationNode = (id: string, requires: string[] = []): StationNode =>
  ({
    id,
    requires: requires.map((node) => ({ node, minRank: 1 })),
  }) as unknown as StationNode;

describe("pactRingView fallbacks", () => {
  const catalog = talentFixture();
  const ring = layoutPactRing(catalog, 540, L.navY);

  it("skips a rim point whose tree left the catalog", () => {
    const view = pactRingView(
      catalog,
      { ranks: {}, earned: 0 },
      { trees: [{ treeId: "ghost", x: 0, y: 0 }], chords: [] },
      "",
    );
    expect(view.trees).toEqual([]);
  });

  it("skips a chord whose pact left the catalog", () => {
    const view = pactRingView(
      catalog,
      { ranks: {}, earned: 0 },
      {
        trees: ring.trees,
        chords: [
          {
            pactId: "ghost",
            from: { x: 0, y: 0 },
            to: { x: 1, y: 1 },
            gem: { x: 2, y: 2 },
          },
        ],
      },
      "",
    );
    expect(view.chords).toEqual([]);
  });

  it("reads a pact tree absent from the rim as zero spend", () => {
    const chords = ring.chords.filter((c) => c.pactId === "p1");
    // p1 pairs alpha and beta: only one of the pair on the rim at a time.
    const onlyBeta = pactRingView(
      catalog,
      { ranks: { a1: 1 }, earned: 1 },
      {
        trees: ring.trees.filter((t) => t.treeId === "b"),
        chords,
      },
      "",
    );
    expect(onlyBeta.chords[0]!.bright).toBe(false);
    const onlyAlpha = pactRingView(
      catalog,
      { ranks: {}, earned: 0 },
      {
        trees: ring.trees.filter((t) => t.treeId === "a"),
        chords,
      },
      "",
    );
    expect(onlyAlpha.chords[0]!.bright).toBe(false);
  });
});

describe("attunementBoxView fallbacks", () => {
  it("draws empty tier bonuses for a tree with no attunement effects", () => {
    const catalog = talentFixture();
    const tree = catalog.trees[0]!;
    const before = tree.attunement.length;
    tree.attunement.length = 0;
    try {
      const view = attunementBoxView(catalog, { ranks: {}, earned: 0 }, tree);
      expect(before).toBeGreaterThan(0);
      expect(view.tiers.map((t) => t.bonus)).toEqual(["", "", ""]);
    } finally {
      tree.attunement.length = before;
    }
  });
});

describe("placeStation fallbacks", () => {
  it("leaves a gated station unplaced when every column is taken", () => {
    const placed = new Map([["p", { column: 0 }]]);
    const out = placeStation(
      [stationNode("x", ["p"]), stationNode("y", ["p"])],
      placed,
      1,
    );
    expect(out).toEqual([{ id: "x", column: 0 }]);
  });

  it("drops the free stations that overflow the grid", () => {
    const out = placeStation(
      [stationNode("free1"), stationNode("free2")],
      new Map(),
      1,
    );
    expect(out).toEqual([{ id: "free1", column: 0 }]);
  });

  it("returns no row for an unplaced station", () => {
    const out = placeStation(
      [stationNode("f1"), stationNode("f2"), stationNode("f3")],
      new Map(),
      1,
    );
    expect(out.map((r) => r.id)).not.toContain("f3");
  });
});

describe("learnRefusalText fallbacks", () => {
  it("says nothing when the node has no lock reason", () => {
    expect(
      learnRefusalText(talentFixture(), { ranks: {}, earned: 0 }, "a1", 1),
    ).toBe("");
  });
});
