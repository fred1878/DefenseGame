import { describe, expect, it } from "vitest";
import shipped from "../../../public/data/talents.json";
import { normalizeTalents } from "../../core/data/normalizeTalents";
import { getTalentCatalog } from "../../talents/talentCatalog";
import { talentFixture } from "../../test/talentFixture";
import {
  layoutPactRing,
  layoutTalentBoard,
  TALENT_LAYOUT,
} from "./talentPanelLayout";

describe("talent board layout", () => {
  it("fits five stations of the shipped trees inside 540×1200", () => {
    const lay = layoutTalentBoard(getTalentCatalog(), 540, 1200);
    expect(lay.stations).toBe(5);
    expect(lay.nodes).toHaveLength(
      getTalentCatalog().trees.reduce((n, t) => n + t.nodes.length, 0),
    );
    for (const n of lay.nodes) {
      expect(n.x - TALENT_LAYOUT.orbR).toBeGreaterThanOrEqual(
        TALENT_LAYOUT.pad,
      );
      expect(n.x + TALENT_LAYOUT.orbR).toBeLessThanOrEqual(
        540 - TALENT_LAYOUT.pad,
      );
      expect(n.y).toBeGreaterThan(TALENT_LAYOUT.boardY);
      expect(n.y).toBeLessThan(lay.boardBottom);
    }
    expect(lay.boardBottom).toBeLessThan(TALENT_LAYOUT.navY);
  });

  it("hangs each chain under the node that gates it", () => {
    const lay = layoutTalentBoard(getTalentCatalog(), 540, 1200);
    const at = (id: string) => lay.nodes.find((n) => n.id === id)!;
    const chains: Array<[string, string]> = [
      ["cinder", "kindling"],
      ["emberheart", "cinder"],
      ["shatter", "deep_winter"],
      ["rimebind", "deep_winter"],
      ["quickstudy", "focus"],
      ["surge", "overcharge"],
      ["crushing_blow", "heavy_swing"],
      ["sweeping_strikes", "wide_arc"],
      ["counterguard", "riposte"],
      ["ironclad", "iron_hide"],
    ];
    for (const [child, parent] of chains) {
      expect(Math.abs(at(child).x - at(parent).x)).toBeLessThanOrEqual(
        TALENT_LAYOUT.nodeStep,
      );
    }
  });

  it("keeps one tree's station orbs clear of each other", () => {
    const lay = layoutTalentBoard(getTalentCatalog(), 540, 1200);
    const blade = getTalentCatalog().trees.find((t) => t.id === "blade")!;
    const ids = new Set(blade.nodes.map((n) => n.id));
    for (const station of new Set(blade.nodes.map((n) => n.station))) {
      const row = lay.nodes
        .filter((n) => n.station === station && ids.has(n.id))
        .map((n) => n.x)
        .sort((a, b) => a - b);
      for (let i = 1; i < row.length; i++) {
        expect(row[i]! - row[i - 1]!).toBeGreaterThanOrEqual(
          TALENT_LAYOUT.orbR * 2,
        );
      }
    }
  });

  it("centres every tree as a block on the board", () => {
    const lay = layoutTalentBoard(getTalentCatalog(), 540, 1200);
    const edge = TALENT_LAYOUT.pad + TALENT_LAYOUT.orbR;
    for (const tree of getTalentCatalog().trees) {
      const ids = new Set(tree.nodes.map((n) => n.id));
      const xs = lay.nodes.filter((n) => ids.has(n.id)).map((n) => n.x);
      const left = Math.min(...xs) - edge;
      const right = 540 - edge - Math.max(...xs);
      expect(Math.abs(left - right)).toBeLessThanOrEqual(1.5);
    }
  });

  it("draws chains downward from parent to child", () => {
    const lay = layoutTalentBoard(getTalentCatalog(), 540, 1200);
    const pairs = lay.connectors.map((c) => `${c.parentId}>${c.childId}`);
    expect(pairs).toContain("kindling>cinder");
    expect(pairs).toContain("deep_winter>rimebind");
    expect(pairs).toContain("heavy_swing>crushing_blow");
    // A same-station chain (Blood Fury beside Bloodletting) draws sideways.
    expect(pairs).toContain("bloodletting>blood_fury");
    const byId = new Map(lay.nodes.map((n) => [n.id, n]));
    for (const c of lay.connectors) {
      const parent = byId.get(c.parentId)!;
      const child = byId.get(c.childId)!;
      expect(parent.y).toBeLessThanOrEqual(child.y);
      if (parent.y === child.y) {
        expect(c.points).toHaveLength(2);
        expect(c.points[0]!.y).toBe(parent.y);
        expect(c.points.at(-1)!.y).toBe(child.y);
        continue;
      }
      expect(c.points[0]!.y).toBe(parent.y + TALENT_LAYOUT.orbR);
      expect(c.points.at(-1)!.y).toBe(child.y - TALENT_LAYOUT.orbR);
    }
  });

  it("handles a tree with no chains and an empty catalog", () => {
    const fixture = talentFixture();
    const lay = layoutTalentBoard(fixture, 540, 1200);
    expect(lay.connectors.map((c) => `${c.parentId}>${c.childId}`)).toEqual([
      "a1>a2x",
      "a1>a2y",
    ]);
    const empty = { ...fixture, trees: [], pacts: [] };
    expect(layoutTalentBoard(empty, 540, 1200).nodes).toEqual([]);
  });
});

describe("pact ring layout", () => {
  it("puts every tree on the rim and a gem on every chord", () => {
    const cat = normalizeTalents(shipped);
    const ring = layoutPactRing(cat, 540, TALENT_LAYOUT.navY);
    expect(ring.trees).toHaveLength(cat.trees.length);
    expect(ring.chords).toHaveLength(cat.pacts.length);
    for (const chord of ring.chords) {
      expect(chord.gem.x).toBeCloseTo((chord.from.x + chord.to.x) / 2);
      expect(chord.gem.y).toBeCloseTo((chord.from.y + chord.to.y) / 2);
    }
    for (const tree of ring.trees) {
      expect(tree.x).toBeGreaterThan(TALENT_LAYOUT.pad);
      expect(tree.x).toBeLessThan(540 - TALENT_LAYOUT.pad);
      expect(tree.y).toBeGreaterThan(TALENT_LAYOUT.boardY);
      expect(tree.y).toBeLessThan(TALENT_LAYOUT.navY);
    }
  });
});
