import { describe, expect, it } from "vitest";
import layoutFixture from "../../test/fixtures/talent-layout.json";
import placementBaselineFixture from "../../test/fixtures/talent-layout-placement-baseline.json";
import { normalizeTalents } from "../../core/data/normalizeTalents";
import { talentFixture } from "../../test/talentFixture";
import type {
  TalentCatalog,
  TalentNodeDef,
  TalentPactDef,
  TalentTreeDef,
} from "../../talents/talentTypes";
import {
  headerVigilBox,
  layoutPactRing,
  layoutTalentBoard,
  TALENT_LAYOUT,
} from "./talentPanelLayout";
import { getTalentCatalog } from "../../talents/talentCatalog";

/**
 * The board the layout tests run on: `src/test/fixtures/talent-layout.json`, a
 * copy of the shipped `talents.json` as it stood when it was taken, with every
 * effect (`perRank`, attunement, pact ranks) and description emptied because
 * the layout only reads ids, stations, `requires`, tree ids and pact trees.
 * Being a fixture, a later change to the shipped file cannot break these tests.
 */
const layoutCatalog = () => normalizeTalents(layoutFixture);

/** One node with a name, a station and optional parents. */
function nodeDef(
  id: string,
  station: number,
  requires: string[] = [],
): TalentNodeDef {
  return {
    id,
    name: id,
    icon: "crossed-swords",
    station,
    maxRank: 1,
    requires: requires.map((node) => ({ node, minRank: 1 })),
    description: "",
    perRank: { modifiers: [], procs: [] },
  };
}

function treeOf(nodes: TalentNodeDef[], id = "edge"): TalentTreeDef {
  return { id, name: id, icon: "crossed-swords", nodes, attunement: [] };
}

function catalogOf(
  trees: TalentTreeDef[],
  pacts: TalentPactDef[] = [],
  rowGates: number[] = [0, 2],
): TalentCatalog {
  return {
    config: { ...talentFixture().config, rowGates },
    trees,
    pacts,
  };
}

type Node = ReturnType<typeof layoutTalentBoard>["nodes"][number];
type Point = { x: number; y: number };

/** Distance from a point to a line segment. */
function segDist(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = dx * dx + dy * dy;
  const t =
    len === 0
      ? 0
      : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/**
 * The orbs a link must miss: the rows it drops through, or — for a sideways
 * link — the orbs standing between it and its parent on the same row.
 */
function orbsInTheWay(
  parent: Node,
  child: Node,
  nodes: readonly Node[],
): Node[] {
  if (parent.station === child.station) {
    const lo = Math.min(parent.x, child.x);
    const hi = Math.max(parent.x, child.x);
    return nodes.filter(
      (n) =>
        n.station === parent.station &&
        n.id !== parent.id &&
        n.id !== child.id &&
        n.x > lo &&
        n.x < hi,
    );
  }
  return nodes.filter(
    (n) => n.station > parent.station && n.station < child.station,
  );
}

/**
 * Air two runs need to read as two runs. A link is drawn 4 px wide, so anything
 * closer than this leaves the eye a gap narrower than the strokes themselves and
 * the pair reads as one chain (Destruction used to stack two elbows 6 px apart).
 */
const WELD_GAP = 12;

/**
 * Where two links would be drawn as one line: collinear runs that meet or come
 * within a stroke's width of each other.
 */
function welded(a: Point[], b: Point[]): boolean {
  const segs = (pts: Point[]) =>
    pts.slice(1).map((p, i) => [pts[i]!, p] as const);
  const span = (lo1: number, hi1: number, lo2: number, hi2: number) =>
    Math.min(Math.max(lo1, hi1), Math.max(lo2, hi2)) -
      Math.max(Math.min(lo1, hi1), Math.min(lo2, hi2)) >
    -WELD_GAP;
  for (const [a1, a2] of segs(a)) {
    for (const [b1, b2] of segs(b)) {
      if (a1.x === a2.x && b1.x === b2.x && Math.abs(a1.x - b1.x) < WELD_GAP) {
        if (span(a1.y, a2.y, b1.y, b2.y)) return true;
      }
      if (a1.y === a2.y && b1.y === b2.y && Math.abs(a1.y - b1.y) < WELD_GAP) {
        if (span(a1.x, a2.x, b1.x, b2.x)) return true;
      }
    }
  }
  return false;
}

describe("talent board layout", () => {
  it("fits five stations of the fixture trees inside 540×1200", () => {
    const lay = layoutTalentBoard(layoutCatalog(), 540, 1200);
    expect(lay.stations).toBe(5);
    expect(lay.nodes).toHaveLength(
      layoutCatalog().trees.reduce((n, t) => n + t.nodes.length, 0),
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
    const lay = layoutTalentBoard(layoutCatalog(), 540, 1200);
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

  it("keeps every tree's rows five orbs wide at most and clear of each other", () => {
    const cat = layoutCatalog();
    const lay = layoutTalentBoard(cat, 540, 1200);
    // Nothing may be dropped by the grid: a node it cannot seat would hide a
    // vigil with no error anywhere.
    expect(lay.nodes).toHaveLength(
      cat.trees.reduce((n, t) => n + t.nodes.length, 0),
    );
    for (const tree of cat.trees.filter((t) => t.nodes.length > 0)) {
      const ids = new Set(tree.nodes.map((n) => n.id));
      for (const station of new Set(tree.nodes.map((n) => n.station))) {
        // Five orbs is the widest row the board is designed for.
        const count = tree.nodes.filter((n) => n.station === station).length;
        expect(count).toBeLessThanOrEqual(5);
        const row = lay.nodes
          .filter((n) => n.station === station && ids.has(n.id))
          .map((n) => n.x)
          .sort((a, b) => a - b);
        expect(row).toHaveLength(count);
        for (let i = 1; i < row.length; i++) {
          expect(row[i]! - row[i - 1]!).toBeGreaterThanOrEqual(
            TALENT_LAYOUT.orbR * 2,
          );
        }
      }
    }
  });

  it("draws Survivor's wind ladder and its same-row link", () => {
    const lay = layoutTalentBoard(layoutCatalog(), 540, 1200);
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
    const lay = layoutTalentBoard(layoutCatalog(), 540, 1200);
    // The station gutter sits left of the orbs, so it is not part of the block.
    const edge = TALENT_LAYOUT.pad + TALENT_LAYOUT.orbR;
    for (const tree of layoutCatalog().trees.filter(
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
    const lay = layoutTalentBoard(layoutCatalog(), 540, 1200);
    const pairs = lay.connectors.map((c) => `${c.parentId}>${c.childId}`);
    expect(pairs).toContain("cold_hands>necrotic_bloom");
    expect(pairs).toContain("sand>still_hour");
    expect(pairs).toContain("slowglass>sandglass");
    expect(pairs).toContain("loaded_dice>house_odds");
    expect(pairs).toContain("copper_coin>lucky_coin");
    expect(pairs).toContain("heavy_swing>crushing_blow");
    // A same-station chain (Blood Fury beside Bloodletting) draws sideways.
    expect(pairs).toContain("bloodletting>blood_fury");
    const at = (parentId: string, childId: string) =>
      lay.connectors.find(
        (c) => c.parentId === parentId && c.childId === childId,
      )!;
    // A clear column keeps the straight drop; a blocked one steps around the
    // orb instead of crossing it.
    expect(at("copper_coin", "lucky_coin").points).toHaveLength(2);
    const blocked = at("endure", "regrowth");
    expect(blocked.points.length).toBeGreaterThan(2);
    expect(Math.abs(blocked.points[2]!.x - blocked.points[0]!.x)).toBeCloseTo(
      TALENT_LAYOUT.orbR + TALENT_LAYOUT.connectorLane,
    );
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
      // The lane a blocked drop takes always fits inside the board frame, which
      // is why the router picks a side instead of testing for room.
      for (const p of c.points) {
        expect(p.x).toBeGreaterThanOrEqual(TALENT_LAYOUT.pad);
        expect(p.x).toBeLessThanOrEqual(540 - TALENT_LAYOUT.pad);
        expect(p.y).toBeLessThan(child.y);
      }
      if (parent.x === child.x) {
        // Same column: a plain drop, or one lane beside the orb in the way.
        expect(c.points.length).toBeGreaterThanOrEqual(2);
        expect(c.points.length % 2).toBe(0);
        expect(c.points[0]!.x).toBe(parent.x);
        expect(c.points.at(-1)!.x).toBe(child.x);
      } else {
        // The line drops down the parent's column and steps across in the air
        // above the child's orb — not in the badge-and-name band below it.
        expect(c.points.length).toBeGreaterThanOrEqual(4);
        expect(c.points.length % 2).toBe(0);
        const entry = c.points.at(-2)!;
        expect(c.points[0]!.x).toBe(parent.x);
        expect(entry.x).toBe(child.x);
        expect(entry.y).toBeLessThan(child.y - TALENT_LAYOUT.orbR);
        expect(c.points.at(-1)!.x).toBe(child.x);
      }
    }
  });

  it("never draws two chains on one line", () => {
    const cat = layoutCatalog();
    const lay = layoutTalentBoard(cat, 540, 1200);
    // Two runs on one line read as a single chain between the wrong orbs: on
    // Survivor, three links stepped across in one row and two drops shared a
    // gutter, so the board showed links that do not exist.
    for (const tree of cat.trees) {
      const ids = new Set(tree.nodes.map((n) => n.id));
      const links = lay.connectors.filter((c) => ids.has(c.childId));
      for (let i = 0; i < links.length; i++) {
        for (let j = i + 1; j < links.length; j++) {
          const a = links[i]!;
          const b = links[j]!;
          // One parent's chains may share its trunk: that is a fork, and the
          // trunk belongs to the parent.
          if (a.parentId === b.parentId) continue;
          expect(welded(a.points, b.points)).toBe(false);
        }
      }
    }
  });

  it("drops Brittle straight to Shatterpoint and draws no Combustion–Powder Keg chain", () => {
    const lay = layoutTalentBoard(layoutCatalog(), 540, 1200);
    const at = (id: string) => lay.nodes.find((n) => n.id === id)!;
    const link = (parentId: string, childId: string) => {
      const found = lay.connectors.find(
        (c) => c.parentId === parentId && c.childId === childId,
      );
      expect(found).toBeTruthy();
      return found!;
    };
    // Powder Keg no longer waits on Combustion, so the board must not draw a
    // parent chain between them; Brittle still gates Shatterpoint in one column.
    expect(
      lay.connectors.some(
        (c) => c.parentId === "combustion" && c.childId === "powder_keg",
      ),
    ).toBe(false);
    expect(at("brittle").x).toBe(at("shatterpoint").x);
    expect(link("brittle", "shatterpoint").points).toHaveLength(2);
  });

  it("steps aside at the neck rather than back down another link's column", () => {
    const lay = layoutTalentBoard(layoutCatalog(), 540, 1200);
    const byId = new Map(lay.nodes.map((n) => [n.id, n]));
    const endure = byId.get("endure")!;
    const regrowth = byId.get("regrowth")!;
    const jog = lay.connectors.find(
      (c) => c.parentId === "endure" && c.childId === "regrowth",
    )!;
    expect(jog.points).toHaveLength(6);
    // The drop down Endure's column is blocked, so the link leaves that column
    // at the neck and never comes back down it: dropping beside another link's
    // entry is what draws a chain between two orbs that are not joined.
    expect(jog.points[0]!.x).toBe(endure.x);
    const neck = endure.y + TALENT_LAYOUT.orbR + TALENT_LAYOUT.connectorNeck;
    expect(jog.points[1]!.y).toBe(neck);
    expect(jog.points[2]!.x).not.toBe(endure.x);
    // And it enters over the child's orb, not through the row below it.
    const entry = jog.points.at(-2)!;
    expect(entry.x).toBe(regrowth.x);
    expect(entry.y).toBeLessThan(regrowth.y - TALENT_LAYOUT.orbR);
  });

  it("takes the lane on the child's side of a blocked drop", () => {
    const lay = layoutTalentBoard(layoutCatalog(), 540, 1200);
    const byId = new Map(lay.nodes.map((n) => [n.id, n]));
    const lanes = lay.connectors.filter((c) => c.points.length === 6);
    expect(lanes.length).toBeGreaterThan(0);
    for (const c of lanes) {
      const parent = byId.get(c.parentId)!;
      const child = byId.get(c.childId)!;
      // A drop in the child's own column may lane either way.
      if (parent.x === child.x) continue;
      // Crossing back over the blocked column is what draws a line on another
      // chain, so a lane goes to the child's side.
      expect(Math.sign(c.points[2]!.x - c.points[0]!.x)).toBe(
        Math.sign(child.x - parent.x),
      );
    }
  });

  it("spreads Bone Choir station II across four columns after Bone Armour removal", () => {
    const cat = getTalentCatalog();
    const choir = cat.trees.find((t) => t.id === "bonechoir")!;
    const station2 = choir.nodes.filter((n) => n.station === 2);
    expect(station2.map((n) => n.id).sort()).toEqual(
      ["cold_hands", "gravecall", "marrow_gift", "spirit_caller"].sort(),
    );
    const lay = layoutTalentBoard(cat, 540, 1200);
    const at = (id: string) => lay.nodes.find((n) => n.id === id)!;
    const xs = station2.map((n) => at(n.id).x);
    expect(new Set(xs).size).toBe(4);
    const spread = Math.max(...xs) - Math.min(...xs);
    expect(spread).toBeGreaterThan(80);
    expect(at("ossuary").x).toBe(at("gravecall").x);
    expect(at("cold_hands").x).toBe(at("necrotic_bloom").x);
    expect(at("marrow_gift").x).not.toBe(at("ossuary").x);
  });

  it("moves an idle talent out of a chain's column", () => {
    const lay = layoutTalentBoard(layoutCatalog(), 540, 1200);
    const at = (id: string) => lay.nodes.find((n) => n.id === id)!;
    const link = (parentId: string, childId: string) =>
      lay.connectors.find(
        (c) => c.parentId === parentId && c.childId === childId,
      )!;
    // Ossuary and Cold Hands sit two stations above their children, and Marrow
    // Gift and Dirge used to stand in those columns. A link then had to run
    // down, step aside and come back into the orb below. An orb that gates
    // nothing only fills its row, so it steps into the row's spare column and
    // both chains hang as one straight drop.
    expect(at("ossuary").x).toBe(at("gravecall").x);
    expect(link("ossuary", "gravecall").points).toHaveLength(2);
    expect(at("marrow_gift").x).not.toBe(at("ossuary").x);
    expect(at("cold_hands").x).toBe(at("necrotic_bloom").x);
    expect(link("cold_hands", "necrotic_bloom").points).toHaveLength(2);
    expect(at("dirge").x).not.toBe(at("cold_hands").x);
    // A spare column is only used when no other chain drops through it: on
    // Kairos, De-sync's chain keeps its own column, and Long Second drops
    // straight to Kairos' Due in the next one.
    expect(at("de_sync").x).toBe(at("stolen_frame").x);
    expect(link("de_sync", "stolen_frame").points).toHaveLength(2);
    // The right column is where Still Hour's link lands and Rewind hangs
    // below Second Chance, so the pair reads as one drop. Settling the jogs
    // moves Still Hour's row partner out of it, and the row then lines up
    // again: one pass left that column with Kairos' Due.
    expect(at("second_chance").x).toBe(at("still_hour").x);
    expect(link("still_hour", "second_chance").points).toHaveLength(2);
    expect(at("rewind").x).toBe(at("second_chance").x);
    expect(link("second_chance", "rewind").points).toHaveLength(2);
  });

  it("trades two seats inside a row to clear a detour", () => {
    const lay = layoutTalentBoard(layoutCatalog(), 540, 1200);
    const at = (id: string) => lay.nodes.find((n) => n.id === id)!;
    // Shatterpoint gates Brittle a station down, and lining up a row only lifts
    // a child under its parent: Brittle stays beside that column. Brittle and
    // Shatterpoint still gates Brittle a station down; without Powder Keg chained
    // to Combustion, Brittle and Hair Trigger trade seats so the row clears.
    expect(at("brittle").x).toBeGreaterThan(at("hair_trigger").x);
  });

  it("stands an ungated talent over the child it gates", () => {
    const lay = layoutTalentBoard(layoutCatalog(), 540, 1200);
    const at = (id: string) => lay.nodes.find((n) => n.id === id)!;
    const drop = lay.connectors.find(
      (c) => c.parentId === "sure_grip" && c.childId === "hair_trigger",
    )!;
    // Sure Grip requires nothing, so no parent's seat holds it in place. Hair
    // Trigger keeps its column for its own chain, so Sure Grip follows it there
    // instead of keeping the even spread, and the link drops straight.
    expect(at("sure_grip").x).toBe(at("hair_trigger").x);
    expect(drop.points).toHaveLength(2);
  });

  it("exercises placement branches the current layout graph no longer reaches", () => {
    const lay = layoutTalentBoard(
      normalizeTalents(placementBaselineFixture),
      540,
      1200,
    );
    expect(lay.nodes.length).toBeGreaterThan(50);
  });

  it("steps across to a child in another column, then back into its orb", () => {
    // Two parents in one row feed one child in the next: the child sits under
    // one of them, and the other's link runs down its own column and steps
    // across in the air above the orb — no lane, because nothing blocks it.
    const cat = catalogOf([
      treeOf([
        nodeDef("p1", 1),
        nodeDef("p2", 1),
        nodeDef("c", 2, ["p1", "p2"]),
      ]),
    ]);
    const lay = layoutTalentBoard(cat, 540, 1200);
    const byId = new Map(lay.nodes.map((n) => [n.id, n]));
    const across = lay.connectors.filter(
      (c) => byId.get(c.parentId)!.x !== byId.get(c.childId)!.x,
    );
    expect(across).toHaveLength(1);
    const link = across[0]!;
    const parent = byId.get(link.parentId)!;
    const child = byId.get(link.childId)!;
    expect(link.points).toHaveLength(4);
    expect(link.points[1]!.x).toBe(parent.x);
    expect(link.points[1]!.y).toBe(link.points[2]!.y);
    expect(link.points[2]!.x).toBe(child.x);
    expect(link.points[1]!.y).toBeLessThan(child.y - TALENT_LAYOUT.orbR);
  });

  it("leaves out a talent placed outside the configured station rows", () => {
    // A station beyond the row gates has no seat. The board must still place
    // its siblings and draw only the links whose two ends both exist.
    const cat = catalogOf([
      treeOf([
        nodeDef("p", 1),
        nodeDef("q", 2, ["p"]),
        nodeDef("out", 3),
        nodeDef("r", 2, ["out"]),
      ]),
    ]);
    const lay = layoutTalentBoard(cat, 540, 1200);
    expect(lay.stations).toBe(2);
    expect(lay.nodes.map((n) => n.id)).not.toContain("out");
    expect(lay.nodes).toHaveLength(3);
    expect(lay.connectors.map((c) => `${c.parentId}>${c.childId}`)).toEqual([
      "p>q",
    ]);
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
    const board = layoutTalentBoard(layoutCatalog(), 540, 1200);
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
    const board = layoutTalentBoard(layoutCatalog(), 540, 1200);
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
    // and its frame still clears the vigil pill (a short count, or a wide one).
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

  it("never drops a link through another node's orb", () => {
    const cat = layoutCatalog();
    const lay = layoutTalentBoard(cat, 540, 1200);
    const byId = new Map(lay.nodes.map((n) => [n.id, n]));
    for (const tree of cat.trees) {
      const ids = new Set(tree.nodes.map((n) => n.id));
      const nodes = lay.nodes.filter((n) => ids.has(n.id));
      for (const c of lay.connectors) {
        if (!ids.has(c.childId)) continue;
        const between = orbsInTheWay(
          byId.get(c.parentId)!,
          byId.get(c.childId)!,
          nodes,
        );
        for (let i = 1; i < c.points.length; i++) {
          for (const n of between) {
            expect(segDist(n, c.points[i - 1]!, c.points[i]!)).toBeGreaterThan(
              TALENT_LAYOUT.orbR,
            );
          }
        }
      }
    }
  });

  it("wraps names inside their column instead of over the next orb", () => {
    const L = TALENT_LAYOUT;
    const board = layoutTalentBoard(layoutCatalog(), 540, 1200);
    const xs = [...new Set(board.nodes.map((n) => n.x))].sort((a, b) => a - b);
    const step = Math.min(...xs.slice(1).map((x, i) => x - xs[i]!));
    expect(step).toBeGreaterThan(L.labelWrapW + 4);
  });
});

describe("pact ring layout", () => {
  it("skips a pact that names a tree outside the ring", () => {
    const cat = layoutCatalog();
    const ghost: TalentPactDef = {
      id: "ghost",
      name: "Ghost",
      icon: "gem",
      trees: [cat.trees[0]!.id, "missing"],
      ranks: [],
    };
    const ring = layoutPactRing(
      { ...cat, pacts: [...cat.pacts, ghost] },
      540,
      TALENT_LAYOUT.navY,
    );
    expect(ring.chords.map((c) => c.pactId)).not.toContain("ghost");
    expect(ring.chords).toHaveLength(cat.pacts.length);
  });

  it("puts every tree on the rim and one reachable gem per pact", () => {
    const cat = layoutCatalog();
    const ring = layoutPactRing(cat, 540, TALENT_LAYOUT.navY);
    expect(ring.trees).toHaveLength(cat.trees.length);
    expect(ring.chords).toHaveLength(cat.pacts.length);
    expect(new Set(ring.chords.map((c) => c.pactId)).size).toBe(
      cat.pacts.length,
    );
    // Each gem rides its own chord, halfway between the two rim trees.
    for (const chord of ring.chords) {
      expect(chord.gem.x).toBeCloseTo((chord.from.x + chord.to.x) / 2);
      expect(chord.gem.y).toBeCloseTo((chord.from.y + chord.to.y) / 2);
    }
    // No two gems share a midpoint, so none overlap a touch target.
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
