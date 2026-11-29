import type Phaser from "phaser";
import {
  attunementTier,
  pactRank,
  treePointsSpent,
} from "../../talents/talentLogic";
import {
  ATTUNEMENT_TIERS,
  type SaveTalents,
  type TalentCatalog,
  type TalentPactDef,
} from "../../talents/talentTypes";
import { addIcon, addText } from "./talentPanelDraw";
import {
  type PactChord,
  type PactRingPoint,
  TALENT_LAYOUT as L,
} from "./talentPanelLayout";
import { DG, PIXEL_FONT } from "./talentPanelTheme";

/** A tree on the rim, with the attunement its spend has earned. */
export type PactRingTreeView = {
  treeId: string;
  name: string;
  icon: string;
  x: number;
  y: number;
  spent: number;
  tier: number;
  maxTier: number;
};

/** One pact chord and its gem. */
export type PactRingChordView = {
  pact: TalentPactDef;
  from: { x: number; y: number };
  to: { x: number; y: number };
  gem: { x: number; y: number };
  rank: number;
  /** At least one of the two trees has vigils in it. */
  bright: boolean;
  selected: boolean;
};

export type PactRingView = {
  trees: PactRingTreeView[];
  chords: PactRingChordView[];
};

export type PactRingHandlers = {
  tap: (
    id: string,
    x: number,
    y: number,
    w: number,
    h: number,
    onTap: () => void,
  ) => void;
  onPact: (id: string) => void;
  onTree: (id: string) => void;
};

/** Resolve the ring geometry against the save: ranks, tints and attunement. */
export function pactRingView(
  catalog: TalentCatalog,
  talents: SaveTalents,
  ring: { trees: PactRingPoint[]; chords: PactChord[] },
  selectedPactId: string,
): PactRingView {
  const trees: PactRingTreeView[] = ring.trees.flatMap((point) => {
    const tree = catalog.trees.find((t) => t.id === point.treeId);
    if (!tree) return [];
    return [
      {
        treeId: tree.id,
        name: tree.name,
        icon: tree.icon,
        x: point.x,
        y: point.y,
        spent: treePointsSpent(talents, tree),
        tier: attunementTier(catalog, talents, tree),
        maxTier: ATTUNEMENT_TIERS,
      },
    ];
  });
  const spentByTree = new Map(trees.map((t) => [t.treeId, t.spent]));
  const byId = new Map(catalog.pacts.map((p) => [p.id, p]));
  const chords: PactRingChordView[] = ring.chords.flatMap((chord) => {
    const pact = byId.get(chord.pactId);
    if (!pact) return [];
    const rank = pactRank(catalog, talents, pact);
    return [
      {
        pact,
        from: chord.from,
        to: chord.to,
        gem: chord.gem,
        rank,
        bright:
          (spentByTree.get(pact.trees[0]) ?? 0) > 0 ||
          (spentByTree.get(pact.trees[1]) ?? 0) > 0,
        selected: pact.id === selectedPactId,
      },
    ];
  });
  return { trees, chords };
}

/** Three arcs around a rim tree: one per attunement tier it has earned. */
function drawAttunementArc(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  tier: number,
  maxTier: number,
): void {
  const radius = L.treeDotR + 5;
  const span = (Math.PI * 2) / Math.max(1, maxTier);
  const arc = span * 0.8;
  for (let t = 1; t <= maxTier; t++) {
    const start = -Math.PI / 2 + (t - 1) * span + (span - arc) / 2;
    g.lineStyle(4, t <= tier ? DG.gold : DG.iron, t <= tier ? 1 : 0.55);
    g.beginPath();
    g.arc(x, y, radius, start, start + arc, false);
    g.strokePath();
  }
}

/** One pact: its chord, its gem and the gem's tap target. */
function drawChord(
  scene: Phaser.Scene,
  layer: Phaser.GameObjects.Container,
  g: Phaser.GameObjects.Graphics,
  chord: PactRingChordView,
  handlers: PactRingHandlers,
): void {
  const earned = chord.rank > 0;
  const stroke = earned ? DG.gold : chord.bright ? DG.steel : DG.iron;
  const width = earned ? 2.5 : chord.bright ? 1.5 : 1;
  g.lineStyle(width, stroke, earned ? 1 : chord.bright ? 0.9 : 0.5);
  g.lineBetween(chord.from.x, chord.from.y, chord.to.x, chord.to.y);
  g.fillStyle(earned ? DG.selected : DG.slot, 1);
  g.fillCircle(chord.gem.x, chord.gem.y, L.gemR);
  g.lineStyle(
    chord.selected ? 3 : 1.5,
    chord.selected ? DG.arcane : earned ? DG.goldBright : DG.steel,
    1,
  );
  g.strokeCircle(chord.gem.x, chord.gem.y, L.gemR);
  addIcon(
    scene,
    layer,
    chord.gem.x,
    chord.gem.y,
    chord.pact.icon,
    14,
    earned ? DG.goldBright : DG.steel,
    earned ? 1 : 0.65,
  );
  const gemSide = (L.gemR + 8) * 2;
  handlers.tap(
    `pact-${chord.pact.id}`,
    chord.gem.x,
    chord.gem.y,
    gemSide,
    gemSide,
    () => handlers.onPact(chord.pact.id),
  );
}

/** One rim tree: attunement arc, dot, icon, name, spend and its tap target. */
function drawRimTree(
  scene: Phaser.Scene,
  layer: Phaser.GameObjects.Container,
  g: Phaser.GameObjects.Graphics,
  tree: PactRingTreeView,
  handlers: PactRingHandlers,
): void {
  const spent = tree.spent > 0;
  drawAttunementArc(g, tree.x, tree.y, tree.tier, tree.maxTier);
  g.fillStyle(spent ? DG.selected : DG.slot, 1);
  g.fillCircle(tree.x, tree.y, L.treeDotR);
  g.lineStyle(2, spent ? DG.gold : DG.iron, 1);
  g.strokeCircle(tree.x, tree.y, L.treeDotR);
  addIcon(
    scene,
    layer,
    tree.x,
    tree.y,
    tree.icon,
    18,
    spent ? DG.goldBright : DG.steel,
    spent ? 1 : 0.6,
  );
  addText(
    scene,
    layer,
    tree.x,
    tree.y + L.treeDotR + 6,
    tree.name,
    11,
    spent ? DG.text : DG.textMuted,
    { align: "center", fontFamily: PIXEL_FONT },
  ).setOrigin(0.5, 0);
  addText(
    scene,
    layer,
    tree.x,
    tree.y + L.treeDotR + 22,
    `${tree.spent} PTS · ATT ${tree.tier}/${tree.maxTier}`,
    9,
    tree.tier > 0 ? DG.goldText : DG.textMuted,
    { align: "center" },
  ).setOrigin(0.5, 0);
  const dotSide = (L.treeDotR + 6) * 2;
  handlers.tap(`dot-${tree.treeId}`, tree.x, tree.y, dotSide, dotSide, () =>
    handlers.onTree(tree.treeId),
  );
}

/**
 * Draw every chord, gem and rim tree (each rim tree carries its attunement).
 * One `Graphics` behind them all keeps the ring to a single draw object.
 */
export function drawPactRing(
  scene: Phaser.Scene,
  layer: Phaser.GameObjects.Container,
  view: PactRingView,
  handlers: PactRingHandlers,
): void {
  const g = scene.add.graphics();
  layer.add(g);
  for (const chord of view.chords) drawChord(scene, layer, g, chord, handlers);
  for (const tree of view.trees) drawRimTree(scene, layer, g, tree, handlers);
}
