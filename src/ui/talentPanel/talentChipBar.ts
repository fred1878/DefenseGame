/**
 * The tree bar above the board (one chip per tree, with its icon, attunement
 * pips and spend), and the nav row under the board that opens the pact web.
 */
import type Phaser from "phaser";
import { GAME } from "../../config";
import {
  attunementOf,
  earnedPacts,
  treePointsSpent,
} from "../../talents/talentRanks";
import type {
  SaveTalents,
  TalentCatalog,
  TalentTreeDef,
} from "../../talents/talentTypes";
import { talentIconFrame } from "./talentIcons";
import type { TalentPanelPaintCtx } from "./talentPanelCtx";
import { TALENT_LAYOUT as L } from "./talentPanelLayout";
import { DG, PIXEL_FONT } from "./talentPanelTheme";

/** Chip icon tint: selected, part-spent, or untouched. */
function treeChipTint(selected: boolean, spent: number): number {
  if (selected) return DG.goldBright;
  return spent > 0 ? DG.gold : DG.steel;
}

type ChipBarView = {
  catalog: TalentCatalog;
  talents: SaveTalents;
  selectedTreeId: string;
  layer: Phaser.GameObjects.Container;
  onSelect(treeId: string): void;
};

/** Paint one chip per tree, evenly spaced across the panel. */
export function paintChipBar(
  ctx: TalentPanelPaintCtx,
  view: ChipBarView,
): void {
  ctx.clear(view.layer);
  const attunement = new Map(
    attunementOf(view.catalog, view.talents).map((a) => [a.treeId, a]),
  );
  const total = view.catalog.trees.length;
  const step = Math.min(L.chipW + L.chipGap, (GAME.width - 2 * L.pad) / total);
  view.catalog.trees.forEach((tree, i) => {
    buildTreeChip(
      ctx,
      view,
      tree,
      // `attunementOf` returns one entry per catalog tree, so the fallback is
      // never taken.
      /* v8 ignore next -- attunementOf covers every tree */
      attunement.get(tree.id)?.tier ?? 0,
      L.pad + i * step,
      step - L.chipGap,
    );
  });
}

/** One tree chip: its frame, icon, attunement pips and tap target. */
function buildTreeChip(
  ctx: TalentPanelPaintCtx,
  view: ChipBarView,
  tree: TalentTreeDef,
  earned: number,
  x: number,
  w: number,
): void {
  const selected = tree.id === view.selectedTreeId;
  const spent = treePointsSpent(view.talents, tree);
  chipFrame(ctx, view, x, w, selected);
  chipIcon(ctx, view, tree, x, w, selected, spent);
  chipPips(ctx, view.layer, x + w / 2, tree.nodes.length === 0, earned);
  chipCount(ctx, view.layer, x, w, spent);
  ctx.tap(`tree-${tree.id}`, x + w / 2, L.barY + L.barH / 2, w, L.barH, () =>
    view.onSelect(tree.id),
  );
}

/** The chip's nine-slice frame, or its vector fallback on a cold cache. */
function chipFrame(
  ctx: TalentPanelPaintCtx,
  view: ChipBarView,
  x: number,
  w: number,
  selected: boolean,
): void {
  if (
    ctx.frame(view.layer, selected ? "ornate" : "dark", x, L.barY, w, L.barH)
  ) {
    return;
  }
  const g = ctx.scene.add.graphics();
  g.fillStyle(selected ? DG.selected : DG.slot, 1);
  g.fillRoundedRect(x, L.barY, w, L.barH, 10);
  g.lineStyle(selected ? 2 : 1, selected ? DG.goldBright : DG.iron, 1);
  g.strokeRoundedRect(x, L.barY, w, L.barH, 10);
  ctx.add(view.layer, g);
}

function chipIcon(
  ctx: TalentPanelPaintCtx,
  view: ChipBarView,
  tree: TalentTreeDef,
  x: number,
  w: number,
  selected: boolean,
  spent: number,
): void {
  const empty = tree.nodes.length === 0;
  const icon = talentIconFrame(ctx.scene, tree.icon);
  if (!icon) return;
  const size = empty ? 18 : 24;
  ctx.add(
    view.layer,
    ctx.scene.add
      .image(x + w / 2 - 8, L.barY + (empty ? 15 : 19), icon.key, icon.frame)
      .setDisplaySize(size, size)
      .setTint(treeChipTint(selected, spent))
      .setAlpha(empty ? 0.45 : 1),
  );
}

/** Three pips under the icon, or SOON on a tree that has no nodes yet. */
function chipPips(
  ctx: TalentPanelPaintCtx,
  layer: Phaser.GameObjects.Container,
  cx: number,
  empty: boolean,
  earned: number,
): void {
  const pipY = L.barY + L.barH - 11;
  if (empty) {
    ctx
      .text(layer, cx, pipY - 2, "SOON", 8, DG.textMuted, {
        fontFamily: PIXEL_FONT,
      })
      .setOrigin(0.5);
    return;
  }
  const pipW = 10;
  const pipGap = 4;
  const pipWAll = 3 * pipW + 2 * pipGap;
  const pips = ctx.scene.add.graphics();
  for (let t = 1; t <= 3; t++) {
    const px = cx - pipWAll / 2 + (t - 1) * (pipW + pipGap);
    pips.fillStyle(earned >= t ? DG.gold : DG.slot, 1);
    pips.fillRoundedRect(px, pipY, pipW, 3, 1.5);
    pips.lineStyle(1, earned + 1 === t ? DG.goldBright : DG.iron, 0.9);
    pips.strokeRoundedRect(px, pipY, pipW, 3, 1.5);
  }
  ctx.add(layer, pips);
}

/**
 * Ranks in this tree, including zero. Beside the icon, clear of the
 * selected frame's corner ornament.
 */
function chipCount(
  ctx: TalentPanelPaintCtx,
  layer: Phaser.GameObjects.Container,
  x: number,
  w: number,
  spent: number,
): void {
  ctx
    .text(
      layer,
      x + w - 5,
      L.barY + 18,
      String(spent),
      16,
      spent > 0 ? DG.goldBrightText : DG.textMuted,
    )
    .setOrigin(1, 0.5);
}

type NavRowView = {
  catalog: TalentCatalog;
  talents: SaveTalents;
  view: "tree" | "pacts";
  layer: Phaser.GameObjects.Container;
  onToggle(): void;
};

/** The pacts nav row: earned count, and TREES / OPEN on the right. */
export function paintNavRow(ctx: TalentPanelPaintCtx, view: NavRowView): void {
  ctx.clear(view.layer);
  const earned = earnedPacts(view.catalog, view.talents);
  const midY = L.navY + L.navH / 2;
  ctx.icon(view.layer, L.pad + 26, midY, "link", 18, DG.goldBright);
  ctx
    .text(view.layer, L.pad + 44, midY, "Pacts", 15, DG.text, {
      fontFamily: PIXEL_FONT,
    })
    .setOrigin(0, 0.5);
  const badge = ctx.scene.add.graphics();
  badge.fillStyle(DG.selected, 1);
  badge.fillRoundedRect(L.pad + 96, midY - 11, earned > 0 ? 84 : 76, 22, 6);
  badge.lineStyle(1, DG.gold, 1);
  badge.strokeRoundedRect(L.pad + 96, midY - 11, earned > 0 ? 84 : 76, 22, 6);
  ctx.add(view.layer, badge);
  ctx
    .text(view.layer, L.pad + 106, midY, `${earned} EARNED`, 10, DG.goldText)
    .setOrigin(0, 0.5);
  ctx
    .text(
      view.layer,
      GAME.width - L.pad - 26,
      midY,
      view.view === "pacts" ? "TREES" : "OPEN",
      11,
      DG.textSecondary,
      { fontFamily: PIXEL_FONT },
    )
    .setOrigin(1, 0.5);
  ctx.tap("nav", GAME.width / 2, midY, GAME.width - 2 * L.pad, L.navH, () =>
    view.onToggle(),
  );
}
