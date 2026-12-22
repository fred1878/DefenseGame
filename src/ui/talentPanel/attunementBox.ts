import type Phaser from "phaser";
import { GAME } from "../../config";
import {
  attunementThreshold,
  attunementTier,
  romanNumeral,
  treePointsSpent,
} from "../../talents/talentRanks";
import { kairosSlowStunHitScope } from "../../talents/talentEffects";
import { effectLines } from "../../talents/talentText";
import {
  ATTUNEMENT_TIERS,
  type SaveTalents,
  type TalentCatalog,
  type TalentTreeDef,
} from "../../talents/talentTypes";
import { addText } from "./talentPanelDraw";
import { TALENT_LAYOUT as L } from "./talentPanelLayout";
import { DG, PIXEL_FONT } from "./talentPanelTheme";

/** One tier column: its chevron, cost and payoff. */
export type AttunementTierView = {
  tier: number;
  x: number;
  /** Vigils in the tree needed for this tier. */
  need: number;
  earned: boolean;
  /** The next tier the tree is working towards. */
  next: boolean;
  bonus: string;
};

/**
 * Everything the attunement box draws, computed without a scene: the header
 * label, the bar (which ends at the last tier) and one column per tier. Pure so
 * the geometry can be tested.
 */
export type AttunementBoxView = {
  left: number;
  right: number;
  top: number;
  /** "12 / 18 TO ATTUNE"; clamped at the last tier. */
  label: string;
  fullTier: number;
  tier: number;
  /** Width of one tier column (bonus text wraps inside it). */
  colW: number;
  bar: {
    x: number;
    y: number;
    w: number;
    h: number;
    fillW: number;
    /** x of each tier boundary before the last (drawn as a tick). */
    notches: number[];
  };
  tiers: AttunementTierView[];
};

/** Vigils a full bar spans: the last tier's fixed cost. */
function attunementFullTier(): number {
  return Math.max(1, attunementThreshold(ATTUNEMENT_TIERS));
}

export function attunementBoxView(
  catalog: TalentCatalog,
  talents: SaveTalents,
  tree: TalentTreeDef,
  width = GAME.width,
): AttunementBoxView {
  const fullTier = attunementFullTier();
  const spent = treePointsSpent(talents, tree);
  const tier = attunementTier(catalog, talents, tree);
  // The `btn` frame draws its border 18 design px wide (9 source px at ×2):
  // start the bar and columns inside it so no edge crosses the frame.
  const left = L.pad + 26;
  // The same frame carries an ornament column inside its right border: keep
  // right-aligned numbers clear of it instead of reading as clipped.
  const right = width - L.pad - 26;
  const barY = L.attuneY + 28;
  const barH = 8;
  const barW = right - left;
  const colGap = 14;
  const colW = (barW - (ATTUNEMENT_TIERS - 1) * colGap) / ATTUNEMENT_TIERS;

  const tiers = Array.from({ length: ATTUNEMENT_TIERS }, (_, i) => {
    const t = i + 1;
    const need = attunementThreshold(t);
    const tierEffect = tree.attunement[t - 1] ?? { modifiers: [], procs: [] };
    const bonus = effectLines({
      ...tierEffect,
      procs: tierEffect.procs.map((p) => kairosSlowStunHitScope(tree.id, p)),
    }).join(" · ");
    return {
      tier: t,
      x: left + i * (colW + colGap) + colW / 2,
      need,
      earned: tier >= t,
      next: tier + 1 === t,
      bonus,
    };
  });

  return {
    left,
    right,
    top: L.attuneY,
    label: `${Math.min(spent, fullTier)} / ${fullTier} TO ATTUNE`,
    fullTier,
    tier,
    colW,
    bar: {
      x: left,
      y: barY,
      w: barW,
      h: barH,
      fillW: barW * Math.min(1, spent / fullTier),
      notches: tiers.slice(0, -1).map((t) => left + barW * (t.need / fullTier)),
    },
    tiers,
  };
}

/**
 * Draw the box: a titled bar notched at each earlier tier, then one column per
 * tier with a downward chevron, its cost and its bonus. Earned tiers are gold,
 * the next one gold-bright, locked ones muted steel.
 */
export function drawAttunementBox(
  scene: Phaser.Scene,
  layer: Phaser.GameObjects.Container,
  view: AttunementBoxView,
): void {
  const { left, right, top, bar } = view;
  // No icon here: the word alone sits at the x the icon used to start it, so
  // dropping the icon did not move the title.
  addText(scene, layer, left + 8, top + 16, "Attunement", 13, DG.text, {
    fontFamily: PIXEL_FONT,
  }).setOrigin(0, 0.5);
  addText(scene, layer, right, top + 16, view.label, 10, DG.goldText, {
    align: "right",
  }).setOrigin(1, 0.5);

  const g = scene.add.graphics();
  g.fillStyle(DG.slot, 1).fillRoundedRect(bar.x, bar.y, bar.w, bar.h, 4);
  if (bar.fillW >= bar.h) {
    g.fillStyle(DG.gold, 1).fillRoundedRect(bar.x, bar.y, bar.fillW, bar.h, 4);
  }
  for (const x of bar.notches) {
    // Ticks stand proud of the bar; a dark edge under a pale core keeps the
    // boundary bright against both the empty slot and the gold fill.
    g.lineStyle(3, DG.abyss, 1).lineBetween(x, bar.y - 2, x, bar.y + bar.h + 2);
    g.lineStyle(1, DG.textBright, 1).lineBetween(
      x,
      bar.y - 2,
      x,
      bar.y + bar.h + 2,
    );
  }
  g.lineStyle(1, DG.iron, 1).strokeRoundedRect(bar.x, bar.y, bar.w, bar.h, 4);
  layer.add(g);

  for (const t of view.tiers) {
    const chevron = scene.add.graphics();
    chevron.fillStyle(
      t.earned ? DG.gold : t.next ? DG.goldBright : DG.steel,
      1,
    );
    chevron.fillTriangle(t.x - 8, top + 48, t.x + 8, top + 48, t.x, top + 57);
    layer.add(chevron);
    addText(
      scene,
      layer,
      t.x,
      top + 63,
      // Tiers are drawn at the fixed threshold table (5, 10, 15).
      `${romanNumeral(t.tier)} · ${t.need} VIGILS`,
      10,
      t.earned ? DG.goldText : t.next ? DG.goldBrightText : DG.textMuted,
      // The UI stack puts digits in DG Digits: legible at this size.
      { align: "center" },
    ).setOrigin(0.5, 0);
    if (t.bonus) {
      addText(
        scene,
        layer,
        t.x,
        top + 82,
        t.bonus,
        11,
        t.earned ? DG.positive : t.next ? DG.text : DG.textMuted,
        { align: "center", wordWrap: { width: view.colW - 6 }, lineSpacing: 2 },
      ).setOrigin(0.5, 0);
    }
  }
}
