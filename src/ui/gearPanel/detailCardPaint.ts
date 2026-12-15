import type Phaser from "phaser";
import type { CardLabel } from "./cardLabelAtlas";
import { DG_THEME, hexToInt } from "../theme/dgTheme";
import type { ShopSkin } from "../theme/shopTheme";
import {
  CARD_PAD,
  CMP_DIVIDER_GAP,
  CMP_ROW_PITCH,
  CMP_ROWS_GAP,
  CMP_SLOT_GAP,
  CMP_SLOT_GAP_X,
  CMP_SLOT_H,
  CMP_SLOT_W,
  CMP_TITLE_AIR,
  CMP_TITLE_GAP,
  compareColumns,
  DETAIL_BUTTON_FOOTPRINT,
  DETAIL_RIGHT,
  NAME_X,
  detailTextRight,
  fitCompareRows,
  HEADER_PLAIN,
  HEADER_TILE,
  STAT_ICON_SIZE,
  STAT_ICON_X,
  TAG_MAX_W,
  TEXT_W,
  TEXT_X,
  type CardPlan,
  type DetailLineFit,
} from "./detailCardPlan";
import {
  ensureCompareSlots,
  ensureContent,
  ensureLines,
  ensureName,
  ensureRows,
  type CompareRowSlot,
  type CompareSlotPart,
  type DetailLineSlot,
  type DetailParts,
} from "./detailCardParts";
import { detailPlate, skinInkOr } from "./detailCardSkin";
import { type DgKit, fitText, type Box } from "./dgPanelKit";
import type { DetailView } from "./shopPanelView";

export function paintCard(
  card: DetailParts,
  d: DetailView,
  showInfo: boolean,
  showShrink: boolean,
  plan: CardPlan,
  skin: ShopSkin | undefined,
): boolean {
  const { kit, top, panel, subline } = card;
  // A glowing name stays a canvas Text; the atlas label otherwise.
  const name = ensureName(card, !!d.glow, skin);
  const content = ensureContent(card, skin);
  ensureLines(content, kit, d.lines.length, skin);
  ensureRows(content, kit, plan.rows, skin);
  const compareSlots =
    d.compareSlots && d.compareSlots.length > 1 ? d.compareSlots : [];
  if (compareSlots.length > 0) {
    ensureCompareSlots(card, compareSlots.length, skin);
    card.compareSlotTargets = compareSlots.map((option) => option.slot);
  } else {
    card.compareSlotTargets = [];
  }
  const textX = d.tile ? NAME_X : TEXT_X;
  panel.paint(detailPlate(skin, d.borderColor));
  name
    .setColor(skin ? skin.titleInk : d.nameColor)
    .setGlow(skinInkOr(skin, d.nameColor), !!d.glow);
  // Each corner button takes its box and gap on the title row, plus the card's
  // padding.
  const buttons =
    (showInfo ? DETAIL_BUTTON_FOOTPRINT : 0) +
    (showShrink ? DETAIL_BUTTON_FOOTPRINT : 0);
  const nameRight = DETAIL_RIGHT - textX - buttons - 16;
  name.fit(d.name, nameRight);
  subline.fit(d.subline, nameRight);
  const limit = card.bottom - CARD_PAD;
  // The lines start under the title block, with or without a tile beside it.
  let y = d.tile ? top + HEADER_TILE : top + HEADER_PLAIN;
  const laid = layoutStatLines(
    kit,
    content.lines,
    d.lines,
    y,
    plan.lines,
    skin,
  );
  y = laid.y;
  // A roll too wide for the box says so instead of dropping lines silently.
  const hidden = d.lines.length - plan.lines.shown;
  const notes =
    hidden > 0 ? [...d.info, `+${hidden} more in the expanded card`] : d.info;
  y = layoutInfoBlock(content.info, notes, y);
  if (!d.compareTitle || plan.rows === 0) return laid.trimmed;
  layoutCompareRows({
    rows: content.rows,
    detail: d,
    divider: content.divider,
    cmpTitle: content.cmpTitle,
    against: content.against,
    y: y + CMP_DIVIDER_GAP,
    limit,
    shown: plan.rows,
    skin,
    slots: compareSlots,
    slotParts: card.compareSlots,
  });
  return laid.trimmed;
}

/** Hide every optional part before the next `show` (the card is reused). */

function layoutStatLines(
  kit: DgKit,
  slots: readonly DetailLineSlot[],
  lines: DetailView["lines"],
  startY: number,
  fit: DetailLineFit,
  skin: ShopSkin | undefined,
): { y: number; trimmed: boolean } {
  let y = startY;
  let trimmed = false;
  lines.slice(0, fit.shown).forEach((line, i) => {
    const slot = slots[i]!;
    // An iconless row (the implicit summary) leaves the gutter empty.
    if (line.icon) {
      slot.icon?.setPosition(STAT_ICON_X, y).setVisible(true);
      kit.setIcon(slot.icon, line.icon, STAT_ICON_SIZE);
      slot.icon?.setTint(hexToInt(skinInkOr(skin, line.iconColor)));
    } else {
      slot.icon?.setVisible(false);
    }
    // The tag is measured first so the text gets every pixel left of it: a
    // fixed column cut a long unique ability short while its tag sat far right.
    slot.tag
      .setPosition(DETAIL_RIGHT, y)
      .setColor(skinInkOr(skin, line.tagColor ?? DG_THEME.textSecondary))
      .fit(line.tag, TAG_MAX_W)
      .setVisible(!!line.tag);
    const right = detailTextRight(line.tag ? slot.tag.width() : undefined);
    for (const t of slot.runs) t.setFontSize(line.size ?? 14);
    if (layoutStatRuns(line, slot, right, y, skin)) trimmed = true;
    y += fit.pitch;
  });
  return { y, trimmed };
}

/**
 * Runs grow left to right until the line is full; a trimmed run ends it.
 * Returns true when any part of the line had to be cut or left out.
 */
function layoutStatRuns(
  line: DetailView["lines"][number],
  slot: DetailLineSlot,
  right: number,
  y: number,
  skin: ShopSkin | undefined,
): boolean {
  const style = line.tag ? "bold" : "normal";
  const runs = line.segments ?? [{ text: line.text }];
  let px = TEXT_X;
  let trimmed = false;
  for (let ri = 0; ri < runs.length && ri < slot.runs.length; ri++) {
    const seg = runs[ri]!;
    const t = slot.runs[ri]!;
    if (px >= right) {
      trimmed = true;
      break;
    }
    t.setPosition(px, y)
      .setColor(
        skinInkOr(
          skin,
          line.color ??
            (seg.value
              ? (line.valueColor ?? DG_THEME.textPrimary)
              : DG_THEME.textPrimary),
        ),
      )
      .setFontStyle(style)
      .setVisible(true);
    fitText(t, seg.text, right - px);
    px += t.width || 0;
    // A trimmed run ends in "…", so nothing after it can fit either.
    if (t.text !== seg.text) {
      trimmed = true;
      break;
    }
  }
  return trimmed;
}

function layoutInfoBlock(
  info: Phaser.GameObjects.Text,
  lines: readonly string[],
  y: number,
): number {
  if (lines.length === 0) return y;
  info
    .setPosition(TEXT_X, y - 6)
    .setText(lines.join("\n"))
    .setVisible(true);
  return y + (info.height || lines.length * 20) + 4;
}

/** Divider, "compared with" title and the compare rows the plan kept. */

function layoutCompareRows(input: {
  rows: readonly CompareRowSlot[];
  detail: DetailView;
  divider: Box;
  cmpTitle: CardLabel;
  against: CardLabel;
  y: number;
  limit: number;
  /** Rows to draw: all of them unless the card ran out of room. */
  shown: number;
  /** Shop material, for the row inks; undefined keeps the DG panel palette. */
  skin?: ShopSkin | undefined;
  /** Ring / trinket compare-slot choices; empty for every other item. */
  slots: NonNullable<DetailView["compareSlots"]>;
  slotParts: readonly CompareSlotPart[];
}): void {
  const { rows, detail, divider, cmpTitle, against, skin, slots, slotParts } =
    input;
  const good = skin?.good ?? DG_THEME.statePositive;
  const bad = skin?.bad ?? DG_THEME.stateNegative;
  const cols = compareColumns();
  let y = input.y;
  divider.move(TEXT_X, y, TEXT_W, 1);
  divider.g.setVisible(true);
  y += CMP_TITLE_GAP;
  const hasSlots = slots.length > 1;
  cmpTitle
    .setPosition(TEXT_X, y)
    .setText((hasSlots ? "Compare" : detail.compareTitle!).toUpperCase())
    .setVisible(true);
  // A ring / trinket swaps the long heading for its two slot chips. The
  // "against" name still heads the old-value column and takes what room is left.
  const controlsRight = hasSlots
    ? layoutCompareSlots(
        slotParts,
        slots,
        TEXT_X + cmpTitle.width() + CMP_SLOT_GAP,
        y,
        skin,
      )
    : TEXT_X + cmpTitle.width();
  against
    .setPosition(cols.from, y)
    .setColor(skinInkOr(skin, detail.againstColor))
    .fit(detail.against, Math.max(0, cols.from - controlsRight - CMP_TITLE_AIR))
    .setVisible(true);
  y += CMP_ROWS_GAP;
  if (detail.rows.length === 0) {
    rows[0]!.label
      .setPosition(TEXT_X, y)
      .setText("No stat change")
      .setColor(skinInkOr(skin, DG_THEME.textSecondary))
      .setVisible(true);
    return;
  }
  fitCompareRows(detail.rows, input.shown).forEach((row, i) => {
    const slot = rows[i]!;
    const color = row.better ? good : bad;
    if (row.effect) {
      // One sentence across the row: there is no before/after number to
      // line up in the stat columns.
      slot.label
        .setPosition(TEXT_X, y)
        .fit(row.label, DETAIL_RIGHT - TEXT_X - 60)
        .setColor(color)
        .setVisible(true);
      slot.from.setVisible(false);
      slot.to.setVisible(false);
      slot.delta
        .setPosition(DETAIL_RIGHT, y)
        .setText(row.delta)
        .setColor(color)
        .setVisible(true);
      y += CMP_ROW_PITCH;
      return;
    }
    // Slots are reused across items and rows, so the label takes the same
    // ink as its numbers every time: a stale colour would outlive its row.
    slot.label
      .setPosition(TEXT_X, y)
      .setText(row.label)
      .setColor(color)
      .setVisible(true);
    // No arrow between the old value and the result: the columns already
    // read that way, and the delta carries its own ▲/▼.
    slot.from.setPosition(cols.from, y).setText(row.from).setVisible(true);
    slot.to
      .setPosition(cols.right, y)
      .setText(row.to)
      .setColor(color)
      .setVisible(true);
    slot.delta
      .setPosition(cols.delta, y)
      .setText(row.delta)
      .setColor(color)
      .setVisible(true);
    y += CMP_ROW_PITCH;
  });
}

/** Two-slot compare chips beside the heading; returns the last chip's right edge. */
function layoutCompareSlots(
  parts: readonly CompareSlotPart[],
  options: NonNullable<DetailView["compareSlots"]>,
  startX: number,
  y: number,
  skin: ShopSkin | undefined,
): number {
  let x = startX;
  options.forEach((option, index) => {
    const part = parts[index]!;
    const top = y - CMP_SLOT_H / 2;
    part.box.move(x, top, CMP_SLOT_W, CMP_SLOT_H);
    part.box.paint({
      fill: option.selected
        ? (skin?.chipOn ?? DG_THEME.bgSelected)
        : (skin?.chipFace ?? DG_THEME.bgSlot),
      stroke: option.selected
        ? (skin?.accent ?? DG_THEME.accentGold)
        : (skin?.chipEdge ?? DG_THEME.borderSteel),
      strokeWidth: 1,
      radius: 4,
    });
    part.box.g.setVisible(true);
    part.label
      .setPosition(x + CMP_SLOT_W / 2, y)
      .fit(option.label.toUpperCase(), CMP_SLOT_W - 8)
      .setColor(
        option.selected
          ? (skin?.chipOnInk ?? DG_THEME.accentGoldBright)
          : (skin?.chipInk ?? DG_THEME.textSecondary),
      )
      .setVisible(true);
    part.tap.move(x, top, CMP_SLOT_W, CMP_SLOT_H);
    part.tap.setEnabled(true);
    x += CMP_SLOT_W + CMP_SLOT_GAP_X;
  });
  return x - CMP_SLOT_GAP_X;
}
