import { describe, expect, it } from "vitest";
import { talentFixture } from "../../test/talentFixture";
import { TALENT_LAYOUT as L } from "./talentPanelLayout";
import { attunementBoxView } from "./attunementBox";

describe("attunementBoxView", () => {
  const catalog = talentFixture();
  const tree = catalog.trees[0]!;

  it("spans only to the last tier and clamps a deep spend", () => {
    const view = attunementBoxView(
      catalog,
      { ranks: { a1: 3 }, earned: 9 },
      tree,
    );
    expect(view.fullTier).toBe(3);
    expect(view.tier).toBe(3);
    expect(view.label).toBe("3 / 3 TO ATTUNE");
    expect(view.bar.fillW).toBe(view.bar.w);
    expect(view.tiers.map((t) => t.need)).toEqual([1, 2, 3]);
    expect(view.tiers.every((t) => t.earned)).toBe(true);
    expect(view.tiers.some((t) => t.next)).toBe(false);
  });

  it("marks the next tier and keeps each tier inside the box", () => {
    const view = attunementBoxView(
      catalog,
      { ranks: { a1: 2 }, earned: 4 },
      tree,
    );
    expect(view.label).toBe("2 / 3 TO ATTUNE");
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
      { ranks: { a1: 1 }, earned: 4 },
      tree,
    );
    expect(view.tier).toBe(1);
    expect(view.bar.fillW).toBeCloseTo(view.bar.w / 3);
    expect(view.label).toBe("1 / 3 TO ATTUNE");
  });
});
