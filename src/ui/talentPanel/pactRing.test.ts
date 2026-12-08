import { describe, expect, it } from "vitest";
import { talentFixture } from "../../test/talentFixture";
import { layoutPactRing, TALENT_LAYOUT as L } from "./talentPanelLayout";
import { pactRingView } from "./pactRing";

describe("pactRingView", () => {
  const catalog = talentFixture();
  const ring = layoutPactRing(catalog, 540, L.navY);

  it("shows each rim tree's own attunement tier", () => {
    // Alpha's A One deepened, so 12 vigils reach the fixed attunement II.
    const deep = structuredClone(talentFixture());
    deep.trees[0]!.nodes[0]!.maxRank = 12;
    const view = pactRingView(
      deep,
      { ranks: { a1: 12 }, earned: 12 },
      layoutPactRing(deep, 540, L.navY),
      "p1",
    );
    const a = view.trees.find((t) => t.treeId === "a");
    const b = view.trees.find((t) => t.treeId === "b");
    expect(a).toMatchObject({ spent: 12, tier: 2, maxTier: 3 });
    expect(b).toMatchObject({ spent: 0, tier: 0, maxTier: 3 });
  });

  it("resolves pact ranks and the selected gem", () => {
    const view = pactRingView(
      catalog,
      { ranks: { a1: 1, b1: 1 }, earned: 4 },
      ring,
      "p1",
    );
    expect(view.chords).toHaveLength(1);
    expect(view.chords[0]).toMatchObject({
      rank: 1,
      bright: true,
      selected: true,
    });
  });

  it("keeps an unspent pair dark and unranked", () => {
    const view = pactRingView(catalog, { ranks: {}, earned: 0 }, ring, "");
    expect(view.chords[0]).toMatchObject({
      rank: 0,
      bright: false,
      selected: false,
    });
  });
});
