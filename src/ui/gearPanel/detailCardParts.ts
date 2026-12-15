import type Phaser from "phaser";
import type { EquipSlot } from "../../gear/gearTypes";
import { type CardLabel, textLabel } from "./cardLabelAtlas";
import {
  CMP_SLOT_H,
  CMP_SLOT_W,
  compareColumns,
  DETAIL_RIGHT,
  INITIAL_LINES,
  INITIAL_ROWS,
  NAME_X,
  STAT_ICON_SIZE,
  STAT_ICON_X,
  TEXT_W,
  TEXT_X,
} from "./detailCardPlan";
import { nameSize } from "./detailCardSkin";
import { DG_THEME } from "../theme/dgTheme";
import { type ShopSkin, skinInk } from "../theme/shopTheme";
import type { DgKit, Box, Tap, Tile } from "./dgPanelKit";
import type { DetailView } from "./shopPanelView";

export type DetailLineSlot = {
  icon: Phaser.GameObjects.Image | null;
  /**
   * Line runs: prefix, rolled value (band colour), suffix. Canvas Texts: a line
   * can ask for a smaller size than its neighbours (`setFontSize`), which the
   * atlas label does not offer.
   */
  runs: Phaser.GameObjects.Text[];
  tag: CardLabel;
};

export type CompareRowSlot = {
  label: CardLabel;
  from: CardLabel;
  to: CardLabel;
  delta: CardLabel;
};

/** One selectable ring / trinket slot chip in the compare heading. */
export type CompareSlotPart = {
  box: Box;
  label: CardLabel;
  tap: Tap;
};

/** The lazily built half of the card: everything an item needs to be painted. */

export type DetailContent = {
  lines: DetailLineSlot[];
  rows: CompareRowSlot[];
  divider: Box;
  cmpTitle: CardLabel;
  against: CardLabel;
  /** Wrapped paragraph: a canvas Text, the atlas draws one line. */
  info: Phaser.GameObjects.Text;
};

/** What the card will look like for one item: where it sits and what it keeps. */

export type DetailParts = {
  kit: DgKit;
  top: number;
  /** Top the card sits at when it needs no extra room. */
  baseTop: number;
  bottom: number;
  panel: Box;
  /** Swallows taps on the card so the grid it covers never takes them. */
  blockTap: Tap;
  tile: Tile;
  name: CardLabel;
  subline: CardLabel;
  infoBox: Box | null;
  infoGlyph: CardLabel | null;
  infoTap: Tap | null;
  /** Minimise / expand button, left of the info button. */
  shrinkBox: Box | null;
  shrinkGlyph: CardLabel | null;
  shrinkTap: Tap | null;
  content: DetailContent | null;
  /** Two-slot compare chips, built on first use. */
  compareSlots: CompareSlotPart[];
  /** Slots the visible compare chips select when tapped. */
  compareSlotTargets: EquipSlot[];
  onCompareSlot: ((slot: EquipSlot) => void) | null;
};

/** A view-model ink read on a material (identity without one). */

export function ensureContent(
  card: DetailParts,
  skin: ShopSkin | undefined,
): DetailContent {
  if (card.content) return card.content;
  const { kit } = card;
  const lines = lineSlots(kit, INITIAL_LINES, skin);
  // Wrapped paragraph: the atlas draws one line, so this one stays a Text.
  const info = kit.text(TEXT_X, 0, "", {
    size: 13,
    color: skin?.inkSoft ?? DG_THEME.textSecondary,
    wrap: TEXT_W,
    lineSpacing: 4,
  });
  const divider = kit.box(TEXT_X, 0, TEXT_W, 1, {
    fill: skin?.plateRim ?? DG_THEME.borderIron,
    radius: 0,
  });
  const cmpTitle = kit.label(TEXT_X, 0, "", {
    size: 12,
    bold: true,
    color: skin?.accent ?? DG_THEME.accentGold,
    originY: 0.5,
    letterSpacing: 1.5,
  });
  const against = kit.label(DETAIL_RIGHT, 0, "", {
    size: 12,
    originX: 1,
    originY: 0.5,
  });
  const rows = rowSlots(kit, INITIAL_ROWS, skin);
  card.content = { lines, rows, divider, cmpTitle, against, info };
  return card.content;
}

/** One stat line's icon, text runs and tag. */

function lineSlots(
  kit: DgKit,
  count: number,
  skin: ShopSkin | undefined,
): DetailLineSlot[] {
  return Array.from({ length: count }, () => ({
    icon: kit.icon(STAT_ICON_X, 0, "star", STAT_ICON_SIZE),
    // Canvas Texts: a line can ask for a smaller size than its neighbours.
    runs: Array.from({ length: 3 }, () =>
      kit.text(TEXT_X, 0, "", { size: 14, originY: 0.5 }),
    ),
    tag: kit.label(DETAIL_RIGHT, 0, "", {
      size: 12,
      color: skin?.inkSoft ?? DG_THEME.textSecondary,
      originX: 1,
      originY: 0.5,
    }),
  }));
}

/** Build the extra stat-line slots a long roll needs; the card keeps them. */

export function ensureLines(
  content: DetailContent,
  kit: DgKit,
  count: number,
  skin: ShopSkin | undefined,
): void {
  if (content.lines.length >= count) return;
  content.lines.push(...lineSlots(kit, count - content.lines.length, skin));
}

/** One compare row's four labels, in the card's column order. */

function rowSlots(
  kit: DgKit,
  count: number,
  skin: ShopSkin | undefined,
): CompareRowSlot[] {
  const cols = compareColumns();
  return Array.from({ length: count }, () => ({
    label: kit.label(TEXT_X, 0, "", {
      size: 14,
      color: skin?.inkSoft ?? DG_THEME.textSecondary,
      originY: 0.5,
    }),
    from: kit.label(cols.from, 0, "", {
      size: 14,
      color: DG_THEME.textMuted,
      originX: 1,
      originY: 0.5,
    }),
    // The result takes the card's right edge; the delta sits between it and
    // the old value, so the numbers read old → change → new.
    to: kit.label(cols.right, 0, "", {
      size: 14,
      bold: true,
      originX: 1,
      originY: 0.5,
    }),
    delta: kit.label(cols.delta, 0, "", {
      size: 13,
      bold: true,
      originX: 1,
      originY: 0.5,
    }),
  }));
}

/** Build the extra row slots a wide table needs; the card keeps them for reuse. */

export function ensureRows(
  content: DetailContent,
  kit: DgKit,
  count: number,
  skin: ShopSkin | undefined,
): void {
  if (content.rows.length >= count) return;
  content.rows.push(...rowSlots(kit, count - content.rows.length, skin));
}

/** Build the two-slot compare chips on first need; slot targets update per view. */
export function ensureCompareSlots(
  card: DetailParts,
  count: number,
  skin: ShopSkin | undefined,
): void {
  while (card.compareSlots.length < count) {
    const index = card.compareSlots.length;
    const box = card.kit.box(0, 0, CMP_SLOT_W, CMP_SLOT_H, {
      fill: skin?.chipFace ?? DG_THEME.bgSlot,
      stroke: skin?.chipEdge ?? DG_THEME.borderSteel,
      strokeWidth: 1,
      radius: 4,
    });
    const label = card.kit.label(0, 0, "", {
      size: 11,
      bold: true,
      originX: 0.5,
      originY: 0.5,
    });
    const tap = card.kit.tap(0, 0, CMP_SLOT_W, CMP_SLOT_H, (event) => {
      event?.stopPropagation?.();
      card.onCompareSlot?.(card.compareSlotTargets[index]!);
    });
    card.compareSlots.push({ box, label, tap });
  }
}

/** Hide the previous item, place the title, or show the empty hint. */

export function resetCard(
  card: DetailParts,
  d: DetailView | null,
  hint: string,
  skin: ShopSkin | undefined,
): void {
  const { tile, name, subline, top } = card;
  if (card.content) hideDetailContent(card.content);
  for (const part of card.compareSlots) {
    part.box.g.setVisible(false);
    part.label.setVisible(false);
    part.tap.setEnabled(false);
  }
  tile.setVisible(!!d?.tile);
  if (d?.tile) {
    tile.show(
      skin ? { ...d.tile, color: skinInk(skin, d.tile.color) } : d.tile,
    );
  }
  const textX = d?.tile ? NAME_X : TEXT_X;
  name.setPosition(textX, top + 16);
  subline.setPosition(textX, top + 46);
  if (d) return;
  name.setText("");
  subline.fit(hint, DETAIL_RIGHT - textX);
}

/**
 * The card name: the atlas label normally, replaced by a canvas Text the first
 * time an item needs the top-5% affix halo (only a canvas shadow can draw it).
 */
export function ensureName(
  card: DetailParts,
  glow: boolean,
  skin: ShopSkin | undefined,
): CardLabel {
  if (!glow || !card.name.bitmap) return card.name;
  const { kit } = card;
  const x = card.name.obj.x;
  const y = card.name.obj.y;
  card.name.obj.setVisible(false);
  card.name = textLabel(
    kit.text(x, y, "", { size: nameSize(skin), title: true }),
  );
  return card.name;
}

/** Paint one item: panel tint, name, then lines, info and compare rows. */

function hideDetailContent(content: DetailContent): void {
  for (const l of content.lines) {
    l.icon?.setVisible(false);
    for (const t of l.runs) t.setVisible(false);
    l.tag.setVisible(false);
  }
  for (const r of content.rows) {
    for (const t of [r.label, r.from, r.to, r.delta]) t.setVisible(false);
  }
  content.divider.g.setVisible(false);
  content.cmpTitle.setVisible(false);
  content.against.setVisible(false);
  content.info.setVisible(false);
}

/** Stat lines top-down at the pitch the fit allows. */
