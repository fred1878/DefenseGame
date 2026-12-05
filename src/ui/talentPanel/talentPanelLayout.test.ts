import { describe, expect, it } from "vitest";
import shipped from "../../../public/data/talents.json";
import { normalizeTalents } from "../../core/data/normalizeTalents";
import { getTalentCatalog } from "../../talents/talentCatalog";
import { talentFixture } from "../../test/talentFixture";
import {
  connectorSideX,
  fitConnectorPoints,
  headerVigilBox,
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
      // A five-wide row used to reach the board frame; every orb now keeps the
      // grid inset's air from the frame's inner edge (plus the numeral gutter
      // on the left).
      expect(n.x - TALENT_LAYOUT.orbR).toBeGreaterThanOrEqual(
        TALENT_LAYOUT.pad +
          TALENT_LAYOUT.stationGutter +
          TALENT_LAYOUT.gridInset,
      );
      expect(n.x + TALENT_LAYOUT.orbR).toBeLessThanOrEqual(
        540 - TALENT_LAYOUT.pad - TALENT_LAYOUT.gridInset,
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
      ["necrotic_bloom", "cold_hands"],
      ["gravecall", "ossuary"],
      ["deathless_vow", "spirit_caller"],
      ["sandglass", "slowglass"],
      ["still_hour", "sand"],
      ["still_field", "time_well"],
      ["stolen_frame", "de_sync"],
      ["kairos_due", "long_second"],
      ["house_odds", "loaded_dice"],
      ["lucky_coin", "copper_coin"],
      ["all_in", "double_or_nothing"],
      ["regrowth", "endure"],
      ["iron_grit", "iron_stomach"],
      ["crushing_blow", "heavy_swing"],
      ["sweeping_strikes", "wide_arc"],
      ["counterguard", "riposte"],
      ["ironclad", "iron_hide"],
    ];
    // One column normally; a full station row can push a chain one further.
    const xs = [...new Set(lay.nodes.map((n) => n.x))].sort((a, b) => a - b);
    const step = Math.min(...xs.slice(1).map((x, i) => x - xs[i]!));
    for (const [child, parent] of chains) {
      expect(Math.abs(at(child).x - at(parent).x)).toBeLessThanOrEqual(
        step * 2,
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

  it("keeps Survivor's rows five orbs wide at most and clear of each other", () => {
    const cat = getTalentCatalog();
    const lay = layoutTalentBoard(cat, 540, 1200);
    const survivor = cat.trees.find((t) => t.id === "survivor")!;
    const ids = new Set(survivor.nodes.map((n) => n.id));
    // No node is dropped by the grid, which would silently hide a vigil.
    expect(lay.nodes.filter((n) => ids.has(n.id))).toHaveLength(
      survivor.nodes.length,
    );
    const countAt = (station: number) =>
      survivor.nodes.filter((n) => n.station === station).length;
    for (const station of [1, 2, 3, 4, 5]) {
      expect(countAt(station)).toBeLessThanOrEqual(5);
      const row = lay.nodes
        .filter((n) => n.station === station && ids.has(n.id))
        .map((n) => n.x)
        .sort((a, b) => a - b);
      expect(row).toHaveLength(countAt(station));
      for (let i = 1; i < row.length; i++) {
        expect(row[i]! - row[i - 1]!).toBeGreaterThanOrEqual(
          TALENT_LAYOUT.orbR * 2,
        );
      }
    }
  });

  it("keeps every tree's rows clear, not just Blade's", () => {
    const cat = getTalentCatalog();
    const lay = layoutTalentBoard(cat, 540, 1200);
    for (const tree of cat.trees.filter((t) => t.nodes.length > 0)) {
      const ids = new Set(tree.nodes.map((n) => n.id));
      for (const station of new Set(tree.nodes.map((n) => n.station))) {
        // Five orbs is the widest row the board is designed for.
        expect(
          tree.nodes.filter((n) => n.station === station).length,
        ).toBeLessThanOrEqual(5);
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
    }
  });

  it("draws Survivor's wind ladder and its same-row link", () => {
    const lay = layoutTalentBoard(getTalentCatalog(), 540, 1200);
    const pairs = lay.connectors.map((c) => `${c.parentId}>${c.childId}`);
    for (const pair of [
      "thick_hide>second_wind",
      "second_wind>third_wind",
      "third_wind>fourth_wind",
      "fourth_wind>fifth_wind",
      "fifth_wind>sixth_wind",
      "sixth_wind>nine_lives",
      "bulwark_stance>shieldwall",
      "unbowed>undying_will",
    ]) {
      expect(pairs).toContain(pair);
    }
    // Thick Hide gates Second Wind on the same row, so that link runs sideways.
    const sideways = lay.connectors.find(
      (c) => c.parentId === "thick_hide" && c.childId === "second_wind",
    )!;
    expect(sideways.points).toHaveLength(2);
  });

  it("centres every tree as a block on the board", () => {
    const lay = layoutTalentBoard(getTalentCatalog(), 540, 1200);
    // The station gutter sits left of the orbs, so it is not part of the block.
    const edge = TALENT_LAYOUT.pad + TALENT_LAYOUT.orbR;
    for (const tree of getTalentCatalog().trees.filter(
      (t) => t.nodes.length > 0,
    )) {
      const ids = new Set(tree.nodes.map((n) => n.id));
      const xs = lay.nodes.filter((n) => ids.has(n.id)).map((n) => n.x);
      const left = Math.min(...xs) - edge - TALENT_LAYOUT.stationGutter;
      const right = 540 - edge - Math.max(...xs);
      expect(Math.abs(left - right)).toBeLessThanOrEqual(1.5);
    }
  });

  it("draws chains downward from parent to child", () => {
    const lay = layoutTalentBoard(getTalentCatalog(), 540, 1200);
    const pairs = lay.connectors.map((c) => `${c.parentId}>${c.childId}`);
    expect(pairs).toContain("cold_hands>necrotic_bloom");
    expect(pairs).toContain("sand>still_hour");
    expect(pairs).toContain("slowglass>sandglass");
    expect(pairs).toContain("loaded_dice>house_odds");
    expect(pairs).toContain("copper_coin>lucky_coin");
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
      // The crossbar sits under the parent orb and above its name.
      const neck = parent.y + TALENT_LAYOUT.orbR + TALENT_LAYOUT.connectorNeck;
      expect(neck).toBeLessThan(
        parent.y + TALENT_LAYOUT.orbR + TALENT_LAYOUT.labelDy,
      );
      expect(c.points[1]!.y).toBe(neck);
      if (parent.x === child.x) {
        // Same column: the drop steps outside the name instead of through it.
        expect(c.points).toHaveLength(6);
        expect(Math.abs(c.points[2]!.x - parent.x)).toBeGreaterThan(
          TALENT_LAYOUT.labelWrapW / 2,
        );
        expect(c.points[3]!.x).toBe(c.points[2]!.x);
        expect(c.points[4]!.x).toBe(child.x);
      } else {
        expect(c.points).toHaveLength(4);
        expect(c.points[2]!.y).toBe(neck);
        expect(c.points[2]!.x).toBe(child.x);
      }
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

describe("talent screen vertical rhythm", () => {
  it("keeps the same air between every stacked panel", () => {
    const L = TALENT_LAYOUT;
    const board = layoutTalentBoard(getTalentCatalog(), 540, 1200);
    // The frame art runs 8 px above and below the board's own bounds.
    const boardTop = L.boardY - 8;
    const boardBottom = board.boardBottom + 8;
    const actionTop = L.actionCenterY - L.actionH / 2;
    const actionBottom = L.actionCenterY + L.actionH / 2;
    const gaps = [
      boardTop - (L.stripY + L.stripH),
      L.navY - boardBottom,
      L.detailY - (L.navY + L.navH),
      L.attuneY - (L.detailY + L.detailH),
      actionTop - (L.attuneY + L.attuneH),
      1200 - actionBottom,
    ];
    expect(gaps).toEqual(Array(gaps.length).fill(L.panelGap));
  });

  it("leaves a two-line name's room under the last station", () => {
    const L = TALENT_LAYOUT;
    const board = layoutTalentBoard(getTalentCatalog(), 540, 1200);
    const last = board.stationCentersY.at(-1)!;
    expect(board.boardBottom).toBeGreaterThanOrEqual(
      last + L.orbR + L.labelDy + L.labelLines * L.labelLineH,
    );
    // A name on one station stays clear of the next station's orb.
    const nameBlock = L.labelDy + L.labelLines * L.labelLineH;
    expect(L.stationPitch - L.orbR * 2).toBeGreaterThan(nameBlock);
  });

  it("keeps the header sigil and red close inside the header card", () => {
    const L = TALENT_LAYOUT;
    const midY = L.headerY + L.headerH / 2;
    const headTop = L.headerY;
    const headBottom = L.headerY + L.headerH;
    // The close's enamel frame needs air above and below it, not just room to
    // squeeze in.
    expect(midY - L.headerCloseD / 2).toBeGreaterThanOrEqual(headTop + 4);
    expect(midY + L.headerCloseD / 2).toBeLessThanOrEqual(headBottom - 4);
    // The close floats inside the card's right border rather than hugging it,
    // and its frame still clears the vigil pill (a two-line count, or a wide one).
    const closeCx = 540 - L.pad - L.headerCloseInset;
    expect(540 - L.pad - (closeCx + L.headerCloseD / 2)).toBeGreaterThanOrEqual(
      8,
    );
    for (const box of [
      headerVigilBox(0, 0, 540),
      headerVigilBox(150, 44, 540),
    ]) {
      expect(box.y).toBeGreaterThanOrEqual(headTop + 2);
      expect(box.y + box.h).toBeLessThanOrEqual(headBottom - 2);
      expect(closeCx - L.headerCloseD / 2).toBeGreaterThan(box.x + box.w);
      expect(box.x).toBeGreaterThan(L.pad + 140);
    }
  });

  it("steps a same-column link outside the measured name and stays on the card", () => {
    const L = TALENT_LAYOUT;
    expect(connectorSideX(200, 40, 540)).toBe(200 + 20 + 6);
    expect(connectorSideX(200, 0, 540)).toBe(200 + L.labelWrapW / 2 + 6);
    expect(connectorSideX(270, 600, 540)).toBe(540 - L.pad - 6);
    expect(connectorSideX(400, 800, 540)).toBe(L.pad + 6);

    const drop = {
      parentId: "p",
      childId: "c",
      points: [
        { x: 200, y: 10 },
        { x: 200, y: 20 },
        { x: 240, y: 20 },
        { x: 240, y: 80 },
        { x: 200, y: 80 },
        { x: 200, y: 90 },
      ],
    };
    const nodes = [
      { id: "p", x: 200, y: 0 },
      { id: "above", x: 200, y: -10 },
      { id: "other", x: 300, y: 40 },
      { id: "mid", x: 200, y: 40 },
      { id: "ghost", x: 200, y: 50 },
      { id: "c", x: 200, y: 100 },
    ];
    const shifted = fitConnectorPoints(
      drop,
      nodes,
      new Map([
        ["p", 30],
        ["mid", 50],
      ]),
      540,
    );
    expect(shifted[2]!.x).toBe(connectorSideX(200, 50, 540));
    expect(shifted[3]!.x).toBe(shifted[2]!.x);
    expect(shifted[0]).toEqual(drop.points[0]);
    expect(fitConnectorPoints(drop, nodes.slice(1), new Map(), 540)).toBe(
      drop.points,
    );
    expect(
      fitConnectorPoints(
        drop,
        nodes.map((n) => (n.id === "c" ? { ...n, id: "gone" } : n)),
        new Map(),
        540,
      ),
    ).toBe(drop.points);
    expect(
      fitConnectorPoints(
        drop,
        nodes.map((n) => (n.id === "c" ? { ...n, x: 280 } : n)),
        new Map(),
        540,
      ),
    ).toBe(drop.points);
    expect(
      fitConnectorPoints(
        { ...drop, points: drop.points.slice(0, 4) },
        nodes,
        new Map(),
        540,
      ),
    ).toHaveLength(4);
  });

  it("wraps names inside their column instead of over the next orb", () => {
    const L = TALENT_LAYOUT;
    const board = layoutTalentBoard(getTalentCatalog(), 540, 1200);
    const xs = [...new Set(board.nodes.map((n) => n.x))].sort((a, b) => a - b);
    const step = Math.min(...xs.slice(1).map((x, i) => x - xs[i]!));
    expect(step).toBeGreaterThan(L.labelWrapW + 4);
  });
});

describe("pact ring layout", () => {
  it("puts every tree on the rim and one reachable gem per pact", () => {
    const cat = normalizeTalents(shipped);
    const ring = layoutPactRing(cat, 540, TALENT_LAYOUT.navY);
    expect(ring.trees).toHaveLength(cat.trees.length);
    expect(ring.chords).toHaveLength(cat.pacts.length);
    expect(new Set(ring.chords.map((c) => c.pactId)).size).toBe(
      cat.pacts.length,
    );
    // Gems sit on two inner rings, so none of them overlap a touch target.
    const gems = ring.chords.map((c) => c.gem);
    for (const gem of gems) {
      expect(gem.x).toBeGreaterThan(TALENT_LAYOUT.pad);
      expect(gem.x).toBeLessThan(540 - TALENT_LAYOUT.pad);
      expect(gem.y).toBeGreaterThan(TALENT_LAYOUT.boardY);
      expect(gem.y).toBeLessThan(TALENT_LAYOUT.navY);
    }
    for (let i = 0; i < gems.length; i++) {
      for (let j = i + 1; j < gems.length; j++) {
        const gap = Math.hypot(
          gems[i]!.x - gems[j]!.x,
          gems[i]!.y - gems[j]!.y,
        );
        expect(gap).toBeGreaterThan(TALENT_LAYOUT.gemR * 2);
      }
    }
    for (const tree of ring.trees) {
      expect(tree.x).toBeGreaterThan(TALENT_LAYOUT.pad);
      expect(tree.x).toBeLessThan(540 - TALENT_LAYOUT.pad);
      expect(tree.y).toBeGreaterThan(TALENT_LAYOUT.boardY);
      expect(tree.y).toBeLessThan(TALENT_LAYOUT.navY);
    }
  });
});
