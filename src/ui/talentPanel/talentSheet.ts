/**
 * The card under the board: a node's effects, locks and requirement chain, or
 * a pact's gates and what its next rank pays.
 */
import type Phaser from "phaser";
import { GAME } from "../../config";
import { findTalent, pactRank, talentRank } from "../../talents/talentRanks";
import type {
  SaveTalents,
  TalentCatalog,
  TalentPactDef,
  TalentTreeDef,
} from "../../talents/talentTypes";
import {
  effectLines,
  lockLine,
  nodeEffectLines,
  nodeTag,
  pactGateLines,
  pactRankLabel,
  pactTag,
  rankLabel,
  requirementLine,
} from "../../talents/talentText";
import type { TalentPanelPaintCtx } from "./talentPanelCtx";
import { TALENT_LAYOUT as L } from "./talentPanelLayout";
import { DG, PIXEL_FONT } from "./talentPanelTheme";

/** Everything the card draws for the current selection. */
type SheetView = {
  catalog: TalentCatalog;
  talents: SaveTalents;
  view: "tree" | "pacts";
  tree: TalentTreeDef;
  selectedNodeId: string;
  selectedPactId: string;
  layer: Phaser.GameObjects.Container;
};

/** Paint the card for the selected node, or for the selected pact. */
export function paintSheet(ctx: TalentPanelPaintCtx, view: SheetView): void {
  ctx.clear(view.layer);
  const left = L.pad + 16;
  const right = GAME.width - L.pad - 16;
  const top = L.detailY + 14;
  if (view.view === "pacts") {
    const pact = view.catalog.pacts.find((p) => p.id === view.selectedPactId);
    if (!pact) {
      ctx.text(
        view.layer,
        left,
        top,
        "Tap a gem to read its pact.",
        13,
        DG.textMuted,
      );
      return;
    }
    pactSheet(ctx, view, pact, left, right, top);
    return;
  }
  const loc = findTalent(view.catalog, view.selectedNodeId);
  if (!loc) {
    stubSheet(ctx, view, left, top);
    return;
  }
  nodeSheet(ctx, view, loc, left, right, top);
}

/** Empty tree (Defender): a chip exists, but nothing can be learned yet. */
function stubSheet(
  ctx: TalentPanelPaintCtx,
  view: SheetView,
  left: number,
  top: number,
): void {
  ctx.text(view.layer, left, top, view.tree.name.toUpperCase(), 10, DG.gold, {
    fontFamily: PIXEL_FONT,
  });
  ctx.text(view.layer, left, top + 18, "In progress", 24, DG.text, {
    fontFamily: PIXEL_FONT,
    fontStyle: "bold",
  });
  ctx.text(
    view.layer,
    left,
    top + 52,
    "This tree is not written yet.",
    12,
    DG.textMuted,
  );
}

/** A node's tag, rank, effects, lock and unmet requirement chain. */
function nodeSheet(
  ctx: TalentPanelPaintCtx,
  view: SheetView,
  loc: NonNullable<ReturnType<typeof findTalent>>,
  left: number,
  right: number,
  top: number,
): void {
  const talents = view.talents;
  const layer = view.layer;
  ctx.text(layer, left, top, nodeTag(view.catalog, loc), 10, DG.gold, {
    fontFamily: PIXEL_FONT,
  });
  ctx
    .text(layer, right, top, rankLabel(talents, loc), 10, DG.textMuted, {
      align: "right",
    })
    .setOrigin(1, 0);
  ctx.text(layer, left, top + 18, loc.node.name, 24, DG.text, {
    fontFamily: PIXEL_FONT,
    fontStyle: "bold",
  });
  let y = top + 52;
  const lines = nodeEffectLines(loc, talentRank(talents, loc.node.id));
  // Every effect line, wrapped rather than trimmed: a five-line capstone used
  // to lose two of its bonuses to a hard three-line cut.
  if (lines.length === 0) {
    ctx.text(layer, left, y, loc.node.description, 12, DG.textSecondary, {
      wordWrap: { width: right - left },
    });
    y += 22;
  } else {
    for (const line of lines) {
      const t = ctx.text(layer, left, y, line, 12, DG.text, {
        wordWrap: { width: right - left },
        lineSpacing: 1,
      });
      y += Math.max(14, t.height || 14) + 4;
    }
  }
  const lock = lockLine(view.catalog, talents, loc);
  const chain = requirementLine(view.catalog, talents, loc);
  // A prerequisite lock is the same line the chain prints below it, so it is
  // not printed twice: the chain lists every parent, the lock only the first
  // unmet one. Every other lock reason (station, pick one, attunement) has no
  // chain twin and still shows.
  if (lock && !lock.startsWith("Needs ")) {
    ctx.text(layer, left, y + 6, lock, 11, DG.goldText);
    y += 30;
  }
  // Only an unmet chain prints: once the parents are past their gate the
  // card says nothing about them.
  if (chain) {
    ctx.text(layer, left, y + 4, chain, 11, DG.goldText);
    y += 22;
  }
  // Description is flavour: it stays only when the card has room left, so a
  // node's real effects always win the space. Measured, not guessed, because
  // it wraps: whatever does not fit inside the card is dropped.
  if (lines.length > 0) {
    const description = ctx.text(
      layer,
      left,
      y + 6,
      loc.node.description,
      11,
      DG.textSecondary,
      { wordWrap: { width: right - left } },
    );
    if (description.getBounds().bottom > L.detailY + L.detailH - 6) {
      description.destroy();
    }
  }
}

/** A pact's tag, rank, gates, the rank held and what the next one pays. */
function pactSheet(
  ctx: TalentPanelPaintCtx,
  view: SheetView,
  pact: TalentPactDef,
  left: number,
  right: number,
  top: number,
): void {
  const talents = view.talents;
  const layer = view.layer;
  ctx.text(layer, left, top, pactTag(view.catalog, pact), 10, DG.gold, {
    fontFamily: PIXEL_FONT,
  });
  ctx
    .text(
      layer,
      right,
      top,
      pactRankLabel(view.catalog, talents, pact),
      10,
      DG.textMuted,
      {
        align: "right",
      },
    )
    .setOrigin(1, 0);
  ctx.text(layer, left, top + 18, pact.name, 24, DG.text, {
    fontFamily: PIXEL_FONT,
    fontStyle: "bold",
  });
  const lines = pactGateLines(view.catalog, talents, pact);
  const rank = pactRank(view.catalog, talents, pact);
  lines.forEach((line, i) => {
    ctx.text(
      layer,
      left,
      top + 52 + i * 16,
      line,
      10,
      line.endsWith("EARNED") ? DG.positive : DG.textMuted,
    );
  });
  const effects = rank > 0 ? effectLines(pact.ranks[rank - 1]!) : [];
  if (effects.length === 0) {
    ctx.text(layer, left, top + 108, "NO RANK YET", 10, DG.textMuted);
  }
  // Every line of the rank held, never a cap: a rank-3 pact carries five
  // bonuses, so a three-line cut hid the ones the last gate paid for. Long
  // lines wrap to the card's width and push the lines below them down.
  let effectTop = top + 108;
  for (const line of effects) {
    const label = ctx.text(layer, left, effectTop, line, 12, DG.text, {
      wordWrap: { width: right - left },
    });
    effectTop += Math.max(16, label.height + 1);
  }
  // What the next rank pays, so a gate is a target rather than a threshold.
  // Ranks stack, so the block lists only the lines the gate adds; repeating
  // the rank held would read as a second helping of what is already on it.
  const next = rank + 1;
  const nextEffect = pact.ranks[next - 1];
  const adds = nextEffect
    ? addedEffectLines(effects, effectLines(nextEffect))
    : [];
  if (adds.length > 0) {
    const nextTop = effectTop + 6;
    ctx.text(layer, left, nextTop, `RANK ${next} PAYS`, 10, DG.gold, {
      fontFamily: PIXEL_FONT,
    });
    let addTop = nextTop + 16;
    for (const line of adds) {
      const label = ctx.text(layer, left, addTop, line, 12, DG.textSecondary, {
        wordWrap: { width: right - left },
      });
      addTop += Math.max(16, label.height + 1);
    }
  }
}

/**
 * The effect lines `next` carries that `have` does not. Counted, not just
 * deduped, so a rank that adds a second identical bonus still shows it.
 */
function addedEffectLines(
  have: readonly string[],
  next: readonly string[],
): string[] {
  const left = new Map<string, number>();
  for (const line of have) left.set(line, (left.get(line) ?? 0) + 1);
  const added: string[] = [];
  for (const line of next) {
    const count = left.get(line) ?? 0;
    if (count > 0) {
      left.set(line, count - 1);
      continue;
    }
    added.push(line);
  }
  return added;
}
