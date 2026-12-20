/**
 * The talent board: the lit open-station band, the requirement links, the
 * station numerals and one orb per node (ring, icon, rank pill, name, tap).
 */
import type Phaser from "phaser";
import { GAME } from "../../config";
import {
  nodeState,
  romanNumeral,
  rowUnlocked,
  talentRank,
} from "../../talents/talentRanks";
import type {
  SaveTalents,
  TalentCatalog,
  TalentNodeState,
  TalentTreeDef,
} from "../../talents/talentTypes";
import { talentIconFrame } from "./talentIcons";
import type { TalentPanelPaintCtx } from "./talentPanelCtx";
import type { TalentLabel } from "./talentPanelDraw";
import {
  type Connector,
  layoutTalentBoard,
  type NodeSlot,
  TALENT_LAYOUT as L,
} from "./talentPanelLayout";
import { strokeExclusivePickOneRing } from "./talentPickOneRing";
import { DG, PIXEL_FONT } from "./talentPanelTheme";

type TalentNode = TalentCatalog["trees"][number]["nodes"][number];

/** A drawn node name, before it is kept inside the board's frame. */
type NodeLabel = {
  id: string;
  x: number;
  text: TalentLabel;
};

/** How far a requirement link has been bought. */
type LinkMark = "open" | "armed" | "lit";

const LINK_STROKE: Record<
  LinkMark,
  { edge: number; edgeW: number; core: number; coreW: number }
> = {
  open: { edge: DG.abyss, edgeW: 4, core: DG.textSecondaryInt, coreW: 2.25 },
  // A dark edge keeps the muted gold from reading as the bright learned line.
  armed: { edge: DG.abyss, edgeW: 4, core: DG.gold, coreW: 2.5 },
  lit: { edge: DG.gold, edgeW: 4.5, core: DG.goldBright, coreW: 2.5 },
};

function linkMark(
  talents: SaveTalents,
  c: { parentId: string; childId: string },
): LinkMark {
  const parent = talentRank(talents, c.parentId) > 0;
  const child = talentRank(talents, c.childId) > 0;
  if (parent && child) return "lit";
  if (parent) return "armed";
  return "open";
}

/** Ring per node state: fill, stroke, stroke width, glow. */
const STATE_RING: Record<
  TalentNodeState,
  { fill: number; stroke: number; width: number; glow: boolean }
> = {
  rowLocked: { fill: DG.slot, stroke: DG.iron, width: 1, glow: false },
  prereqLocked: { fill: DG.slot, stroke: DG.steel, width: 2, glow: false },
  available: { fill: DG.raised, stroke: DG.goldBright, width: 3, glow: true },
  partial: { fill: DG.raised, stroke: DG.gold, width: 3, glow: false },
  maxed: { fill: DG.selected, stroke: DG.gold, width: 3, glow: false },
};

/** Everything the board draws for one tree. */
type BoardView = {
  catalog: TalentCatalog;
  tree: TalentTreeDef;
  talents: SaveTalents;
  selectedNodeId: string;
  /** The board frame's bottom edge, for the lit band. */
  boardBottom: number;
  layer: Phaser.GameObjects.Container;
  /** Holds the pact ring, which the board replaces when the tree view returns. */
  ringLayer: Phaser.GameObjects.Container;
  /** A tap on a node orb selects that node. */
  onSelectNode(nodeId: string): void;
};

/** Paint the whole board: band, numerals, orbs, then the links behind them. */
export function paintBoard(ctx: TalentPanelPaintCtx, view: BoardView): void {
  ctx.clear(view.layer);
  ctx.clear(view.ringLayer);
  const tree = view.tree;
  const layout = layoutTalentBoard(view.catalog, GAME.width, GAME.height);
  const ids = new Set(tree.nodes.map((n) => n.id));

  // Every open station shares one lit band across the board. Its lower edge
  // drops a station each time the save clears the next row gate, so the
  // board reads as a ladder before any numeral is counted. Station 1 is free.
  const openStations = layout.stationCentersY.map((_, i) =>
    rowUnlocked(view.catalog, view.talents, i + 1),
  );
  drawOpenBand(ctx, view, layout.stationCentersY, openStations);

  // Station numerals down the gutter; an open station gets a lit badge.
  drawStationNumerals(ctx, view, layout.stationCentersY, openStations);

  const labels: NodeLabel[] = [];
  for (const node of tree.nodes) {
    const slot = layout.nodes.find((n) => n.id === node.id);
    if (slot) labels.push(drawNode(ctx, view, tree, node, slot));
  }
  // Kept inside the frame last: a wrapped name is no wider than its column,
  // but the outermost orbs still need their labels nudged in from the edge.
  clampBoardLabels(labels);
  // The stroke goes behind the orbs, above the open-station band; a link
  // crosses names rather than detouring around them.
  const links = drawConnectors(ctx, view, layout.connectors, ids);
  view.layer.moveTo(links, 1);
}

/** The lit band that covers every open station row. */
function drawOpenBand(
  ctx: TalentPanelPaintCtx,
  view: BoardView,
  centersY: readonly number[],
  open: readonly boolean[],
): void {
  const lastOpen = Math.max(0, open.lastIndexOf(true));
  const bandX = L.pad + 6;
  const bandW = GAME.width - 2 * bandX;
  const bandTop = centersY[0]! - L.orbR - 10;
  // No outline: the fill is the divider, and it ends halfway between the last
  // open row's names and the next row's orbs, so a pitch change can never tuck
  // it under an orb. A fully open board has no next row to divide, so the fill
  // stops inside the frame rather than under its bottom border.
  const rowY = centersY[lastOpen]!;
  const namesBottom = rowY + L.orbR + L.labelDy + L.labelLines * L.labelLineH;
  const nextOrbTop = rowY + L.stationPitch - L.orbR;
  const bandBottom = Math.min(
    Math.round((namesBottom + nextOrbTop) / 2),
    view.boardBottom + 4,
  );
  const bandH = bandBottom - bandTop;
  const band = ctx.scene.add.graphics();
  band
    .fillStyle(DG.goldBright, 0.055)
    .fillRoundedRect(bandX, bandTop, bandW, bandH, 12);
  ctx.add(view.layer, band);
}

/**
 * Requirement links. Parchment until the parent is learned, gold once it
 * is, and bright gold when the child is learned too.
 */
function drawConnectors(
  ctx: TalentPanelPaintCtx,
  view: BoardView,
  connectors: readonly Connector[],
  ids: ReadonlySet<string>,
): Phaser.GameObjects.Graphics {
  const links = ctx.scene.add.graphics();
  const drawn: Array<{ points: Connector["points"]; mark: LinkMark }> = [];
  for (const c of connectors) {
    if (!ids.has(c.childId) || !ids.has(c.parentId)) continue;
    drawn.push({ points: c.points, mark: linkMark(view.talents, c) });
  }
  // Edge first, then the core, so a neighbour's outline never covers a line.
  for (const link of drawn) {
    const stroke = LINK_STROKE[link.mark];
    strokeConnector(links, link.points, stroke.edgeW, stroke.edge);
  }
  for (const link of drawn) {
    const stroke = LINK_STROKE[link.mark];
    strokeConnector(links, link.points, stroke.coreW, stroke.core);
  }
  ctx.add(view.layer, links);
  return links;
}

function strokeConnector(
  g: Phaser.GameObjects.Graphics,
  points: Connector["points"],
  width: number,
  color: number,
): void {
  const first = points[0]!;
  g.lineStyle(width, color, 1);
  g.beginPath();
  g.moveTo(first.x, first.y);
  for (const p of points.slice(1)) g.lineTo(p.x, p.y);
  g.strokePath();
}

function drawStationNumerals(
  ctx: TalentPanelPaintCtx,
  view: BoardView,
  centersY: readonly number[],
  open: readonly boolean[],
): void {
  centersY.forEach((y, i) => {
    const isOpen = open[i]!;
    if (isOpen) drawStationBadge(ctx, view, y);
    ctx
      .text(
        view.layer,
        L.pad + L.stationGutter / 2,
        y,
        romanNumeral(i + 1),
        12,
        isOpen ? DG.goldBrightText : DG.textMuted,
        { fontFamily: PIXEL_FONT },
      )
      .setOrigin(0.5);
  });
}

/** 26×22 badge, centred in the gutter on the numeral. */
function drawStationBadge(
  ctx: TalentPanelPaintCtx,
  view: BoardView,
  y: number,
): void {
  const badge = ctx.scene.add.graphics();
  badge
    .fillStyle(DG.selected, 1)
    .fillRoundedRect(L.pad + 2, y - 11, 26, 22, 7)
    .lineStyle(1, DG.gold, 1)
    .strokeRoundedRect(L.pad + 2, y - 11, 26, 22, 7);
  ctx.add(view.layer, badge);
}

/** One node orb: ring, icon, rank pill, name and its tap target. */
function drawNode(
  ctx: TalentPanelPaintCtx,
  view: BoardView,
  tree: TalentTreeDef,
  node: TalentNode,
  slot: NodeSlot,
): NodeLabel {
  const state = nodeState(view.catalog, view.talents, { tree, node });
  const selected = node.id === view.selectedNodeId;
  const g = ctx.scene.add.graphics();
  paintNodeRing(g, slot, STATE_RING[state], selected, node.group !== undefined);
  ctx.add(view.layer, g);
  drawNodeIcon(ctx, view, node, slot, state);
  drawRankPill(
    ctx,
    view,
    g,
    slot,
    state,
    talentRank(view.talents, node.id),
    node.maxRank,
  );
  const text = drawNodeLabel(ctx, view, node, slot, state);
  ctx.tap(`node-${node.id}`, slot.x, slot.y + 8, 76, 96, () =>
    view.onSelectNode(node.id),
  );
  return { id: node.id, x: slot.x, text };
}

function paintNodeRing(
  g: Phaser.GameObjects.Graphics,
  slot: NodeSlot,
  ring: (typeof STATE_RING)[TalentNodeState],
  selected: boolean,
  pickOne: boolean,
): void {
  if (ring.glow) {
    g.fillStyle(DG.goldBright, 0.16).fillCircle(slot.x, slot.y, L.orbR + 7);
  }
  g.fillStyle(ring.fill, 1).fillCircle(slot.x, slot.y, L.orbR);
  g.lineStyle(ring.width, ring.stroke, 1);
  g.strokeCircle(slot.x, slot.y, L.orbR);
  if (selected) {
    g.lineStyle(2, DG.arcane, 1).strokeCircle(slot.x, slot.y, L.orbR + 7);
  }
  // Outside the selection ring so choosing a pick-one node still shows exclusivity.
  if (pickOne) {
    strokeExclusivePickOneRing(g, slot.x, slot.y, L.orbR + 10, ring.stroke, 2);
  }
}

function drawNodeIcon(
  ctx: TalentPanelPaintCtx,
  view: BoardView,
  node: TalentNode,
  slot: NodeSlot,
  state: TalentNodeState,
): void {
  const icon = talentIconFrame(ctx.scene, node.icon);
  if (!icon) return;
  ctx.add(
    view.layer,
    ctx.scene.add
      .image(slot.x, slot.y - 4, icon.key, icon.frame)
      .setDisplaySize(32, 32)
      .setAlpha(nodeDim(state)),
  );
}

function drawRankPill(
  ctx: TalentPanelPaintCtx,
  view: BoardView,
  g: Phaser.GameObjects.Graphics,
  slot: NodeSlot,
  state: TalentNodeState,
  rank: number,
  maxRank: number,
): void {
  const pillW = 32;
  const locked = state === "rowLocked";
  g.fillStyle(locked ? DG.slot : DG.abyss, 1);
  g.fillRoundedRect(slot.x - pillW / 2, slot.y + L.orbR - 9, pillW, 18, 8);
  g.lineStyle(1, locked ? DG.iron : DG.gold, 1);
  g.strokeRoundedRect(slot.x - pillW / 2, slot.y + L.orbR - 9, pillW, 18, 8);
  ctx
    .text(
      view.layer,
      slot.x,
      slot.y + L.orbR,
      `${rank}/${maxRank}`,
      11,
      state === "maxed" ? DG.goldBrightText : DG.text,
      // The UI stack puts digits in DG Digits: Pixelify's 2, 5 and 8 read
      // alike at pill size, and this pill is how many points a node holds.
      { align: "center" },
    )
    .setOrigin(0.5);
}

/**
 * The name under its orb: one line when it fits `labelWrapW`, otherwise two,
 * the second centred under the first.
 */
function drawNodeLabel(
  ctx: TalentPanelPaintCtx,
  view: BoardView,
  node: TalentNode,
  slot: NodeSlot,
  state: TalentNodeState,
): TalentLabel {
  return ctx
    .text(
      view.layer,
      slot.x,
      slot.y + L.orbR + L.labelDy,
      node.name,
      12,
      nodeLabelColor(state),
      {
        align: "center",
        fontFamily: PIXEL_FONT,
        wordWrap: { width: L.labelWrapW },
      },
    )
    .setOrigin(0.5, 0);
}

/** Keep every name inside the board frame, even on the outermost columns. */
function clampBoardLabels(labels: readonly NodeLabel[]): void {
  for (const l of labels) {
    const half = Math.max((l.text.width || 0) / 2, 28);
    l.text.x = Math.min(Math.max(l.x, L.pad + half), GAME.width - L.pad - half);
  }
}

/** Icon alpha: locked rows dim the art, a locked prerequisite less so. */
function nodeDim(state: TalentNodeState): number {
  if (state === "rowLocked") return 0.3;
  if (state === "prereqLocked") return 0.4;
  return 1;
}

/** Name colour: available nodes call to the player, locked rows recede. */
function nodeLabelColor(state: TalentNodeState): string | number {
  if (state === "available") return DG.goldBrightText;
  if (state === "rowLocked") return DG.textMuted;
  return DG.textSecondary;
}
