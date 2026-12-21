import { describe, expect, it } from "vitest";
import { talentFixture } from "../../test/talentFixture";
import { getTalentCatalog } from "../../talents/talentCatalog";
import { TALENT_LAYOUT as L } from "./talentPanelLayout";
import { attunementBoxView } from "./attunementBox";

describe("attunementBoxView", () => {
  // Alpha's A One deepened to 18 ranks, so a spend can reach every fixed tier.
  const catalog = talentFixture();
  catalog.trees[0]!.nodes[0]!.maxRank = 18;
  const tree = catalog.trees[0]!;

  it("spans only to the last tier and clamps a deep spend", () => {
    const view = attunementBoxView(
      catalog,
      { ranks: { a1: 30 }, earned: 30 },
      tree,
    );
    expect(view.fullTier).toBe(15);
    expect(view.tier).toBe(3);
    expect(view.label).toBe("15 / 15 TO ATTUNE");
    expect(view.bar.fillW).toBe(view.bar.w);
    expect(view.tiers.map((t) => t.need)).toEqual([5, 10, 15]);
    expect(view.tiers.every((t) => t.earned)).toBe(true);
    expect(view.tiers.some((t) => t.next)).toBe(false);
  });

  it("marks the next tier and keeps each tier inside the box", () => {
    const view = attunementBoxView(
      catalog,
      { ranks: { a1: 12 }, earned: 12 },
      tree,
    );
    expect(view.label).toBe("12 / 15 TO ATTUNE");
    expect(view.tiers.map((t) => t.earned)).toEqual([true, true, false]);
    expect(view.tiers.map((t) => t.next)).toEqual([false, false, true]);
    // One notch per tier boundary before the last.
    expect(view.bar.notches).toHaveLength(2);
    expect(view.bar.notches[0]).toBeCloseTo(view.bar.x + view.bar.w / 3);
    expect(view.bar.notches[1]).toBeCloseTo(view.bar.x + (view.bar.w * 2) / 3);
    for (const t of view.tiers) {
      expect(t.x).toBeGreaterThan(view.left);
      expect(t.x).toBeLessThan(view.right);
      expect(t.bonus.length).toBeGreaterThan(0);
    }
    expect(view.top).toBe(L.attuneY);
  });

  it("fills only as far as the spend has reached", () => {
    const view = attunementBoxView(
      catalog,
      { ranks: { a1: 5 }, earned: 5 },
      tree,
    );
    expect(view.tier).toBe(1);
    // The bar spans 0–15, so the first tier fills a third of it.
    expect(view.bar.fillW).toBeCloseTo(view.bar.w / 3);
    expect(view.label).toBe("5 / 15 TO ATTUNE");
  });

  it("uses spell-direct proc wording on the Kairos attunement box", () => {
    const catalog = getTalentCatalog();
    const kairos = catalog.trees.find((t) => t.id === "kairos");
    if (!kairos) throw new Error("kairos tree missing");
    const view = attunementBoxView(catalog, { ranks: {}, earned: 0 }, kairos);
    expect(view.tiers[2]!.bonus).toContain("weapon or direct spell hit");
  });

  it("leaves the payoff line off a tier the tree has no entry for", () => {
    // A shipped tree can describe fewer tiers than the box draws: the empty
    // tiers still get a chevron and a cost, but no payoff text.
    const short = talentFixture();
    short.trees[0]!.attunement = [short.trees[0]!.attunement[0]!];
    const view = attunementBoxView(
      short,
      { ranks: {}, earned: 0 },
      short.trees[0]!,
    );
    expect(view.tiers[0]!.bonus.length).toBeGreaterThan(0);
    expect(view.tiers.slice(1).every((t) => t.bonus === "")).toBe(true);
  });
});
