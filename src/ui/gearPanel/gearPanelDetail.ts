/**
 * Detail + compare box of the Blacksmith / Trader and Inventory overlays:
 * tile, name, subline, stat lines, info text and the compare rows.
 * Kept apart from `gearPanelChrome` so neither module grows past its job.
 *
 * The card's slots are built on the first item it is asked to paint. An idle
 * card (nothing selected) only owns its panel, tile, name and hint, so opening
 * a shop does not pay for ten stat lines and eight compare rows.
 */
import type Phaser from "phaser";
import { DG_THEME, hexToInt } from "../theme/dgTheme";
import {
  type DgKit,
  fitText,
  setTextGlow,
  type Box,
  type Tap,
  type Tile,
} from "./dgPanelKit";
import type { ItemInfoView } from "../../gear/itemInfo";
import type { CompareRow } from "../../gear/gearCompare";
import type { DetailView } from "./shopPanelView";

const DETAIL_LINES = 10;
const DETAIL_ROWS = 8;
/** Row pitch for the detail lines: roomy by default, tighter when a roll is wide. */
const LINE_PITCH = 22;
const LINE_MIN_PITCH = 16;
/** Room kept under the lines for the compare title and its first rows. */
const COMPARE_RESERVE = 46;
/**
 * Room a wide roll leaves for the compare block when it can spare it: divider,
 * title and three rows, so a nine-line epic still reads as a table instead of
 * collapsing to a single leftover row.
 */
const COMPARE_TABLE_RESERVE = 96;
/**
 * The least a compare table can be: divider, title and two rows. A card too
 * short for the three-row block (the bag's 272 px box) settles for this.
 */
const COMPARE_TWO_ROWS = 64;
/**
 * Fewest item lines a wide roll keeps when the card is too short for both it
 * and a readable table. Below this the roll is the item's identity and the
 * table gives way instead.
 */
const DETAIL_MIN_LINES = 5;
/** Height of the "+N more in the expanded card" note a trimmed roll spends. */
const COMPARE_NOTE = 24;
/** Gaps around the compare title, in px: tight so the rows above the card's
 * bottom edge are the table's, not the spacing's. */
const CMP_DIVIDER_GAP = 2;
const CMP_TITLE_GAP = 14;
const CMP_ROWS_GAP = 20;

/** Right edge of the detail card's content column. */
const DETAIL_RIGHT = 508;
/**
 * Left edge of the card's content column. Stat-line text starts here, in line
 * with the tile, the compare rows and the info paragraph; the stat icon sits
 * in the gutter to its left.
 */
const TEXT_X = 36;
/** Content column width: the card's inner padding is 16 px on the right. */
const TEXT_W = DETAIL_RIGHT - TEXT_X;
/** Name/subline column, leaving 14 px beside the 60 px tile. */
const NAME_X = TEXT_X + 74;
/**
 * Stat icon centre and size, in the padding gutter left of `TEXT_X`. Kept
 * small so the glyph has air between the card's border and the line text.
 */
const STAT_ICON_X = 26;
const STAT_ICON_SIZE = 10;

export type DetailBox = {
  show(d: DetailView | null, hint: string): void;
  /** Expanded-info button for the shown item; null when the panel has none. */
  readonly infoTap: Tap | null;
};

export type DetailLineFit = {
  /** Vertical step between lines, in px. */
  pitch: number;
  /** How many lines are drawn; below the request only for absurd roll counts. */
  shown: number;
};

/**
 * How many of an item's text lines fit above the compare block. A five-affix
 * epic (or a plate base plus five affixes) is eight lines, which needs the
 * tighter pitch; the compare rows give up their room first, never the item.
 *
 * A wide roll on a short card cannot have both: the bag box holds nine lines
 * at 16 px (144 px of 168) but a two-row table needs 88 more once the "+N more"
 * note is counted. There the tail is trimmed to DETAIL_MIN_LINES so the table
 * keeps two rows instead of collapsing to one leftover row. Where even that
 * will not fit, the lines win the space.
 */
export function fitDetailLines(count: number, area: number): DetailLineFit {
  const cap = Math.min(count, DETAIL_LINES);
  if (cap <= 0) return { pitch: LINE_PITCH, shown: 0 };
  // Six lines read better at the roomy pitch; anything wider earns its space,
  // but a roll that still fits at the tightest pitch leaves the compare block
  // a whole table.
  let shown = cap;
  let reserve = COMPARE_RESERVE;
  if (cap > 6) {
    const tight = cap * LINE_MIN_PITCH;
    if (tight + COMPARE_TABLE_RESERVE <= area) {
      reserve = COMPARE_TABLE_RESERVE;
    } else if (tight + COMPARE_TWO_ROWS <= area) {
      reserve = COMPARE_TWO_ROWS;
    } else {
      // The roll gets trimmed, so the card also spends a line on "+N more …";
      // the two-row table has to fit under both.
      const room = Math.floor(
        (area - COMPARE_TWO_ROWS - COMPARE_NOTE) / LINE_MIN_PITCH,
      );
      shown = Math.max(DETAIL_MIN_LINES, Math.min(cap, room));
      const needed = COMPARE_TWO_ROWS + COMPARE_NOTE;
      reserve = shown * LINE_MIN_PITCH + needed <= area ? needed : 0;
    }
  }
  const usable = Math.max(0, area - reserve);
  const pitch = Math.max(
    LINE_MIN_PITCH,
    Math.min(LINE_PITCH, Math.floor(usable / shown)),
  );
  return { pitch, shown: Math.min(shown, Math.floor(usable / pitch)) };
}

type DetailLineSlot = {
  icon: Phaser.GameObjects.Image | null;
  /** Line runs: prefix, rolled value (band colour), suffix. */
  runs: Phaser.GameObjects.Text[];
  tag: Phaser.GameObjects.Text;
};

type CompareRowSlot = {
  label: Phaser.GameObjects.Text;
  from: Phaser.GameObjects.Text;
  to: Phaser.GameObjects.Text;
  delta: Phaser.GameObjects.Text;
};

/** The lazily built half of the card: everything an item needs to be painted. */
type DetailContent = {
  lines: readonly DetailLineSlot[];
  rows: readonly CompareRowSlot[];
  divider: Box;
  cmpTitle: Phaser.GameObjects.Text;
  against: Phaser.GameObjects.Text;
  info: Phaser.GameObjects.Text;
};

/** Always there: the card frame, its title area and the idle hint. */
type DetailParts = {
  kit: DgKit;
  top: number;
  bottom: number;
  panel: Box;
  tile: Tile;
  name: Phaser.GameObjects.Text;
  subline: Phaser.GameObjects.Text;
  content: DetailContent | null;
};

/**
 * Detail + compare box (`top`..`bottom`): tile, name, subline, stat lines,
 * then "COMPARED WITH EQUIPPED" rows; flows top-down and drops what doesn't fit.
 */
export function createDetailBox(
  kit: DgKit,
  top: number,
  bottom: number,
  onInfo: ((view: ItemInfoView) => void) | null = null,
): DetailBox {
  const panel = kit.box(16, top, DETAIL_RIGHT, bottom - top, {
    fill: DG_THEME.bgPanel,
    stroke: DG_THEME.accentGold,
    strokeWidth: 1.5,
    radius: 14,
    frame: "dark",
  });
  const tile = kit.tile(TEXT_X, top + 16, 60, null);
  const name = kit.text(NAME_X, top + 15, "", { size: 24, title: true });
  const subline = kit.text(NAME_X, top + 46, "", {
    size: 12,
    color: DG_THEME.textSecondary,
  });
  // Expanded-info button in the top-right corner of the detail card.
  const infoBox = kit.box(DETAIL_RIGHT - 34, top + 14, 22, 22, {
    fill: DG_THEME.bgSlot,
    stroke: DG_THEME.borderSteel,
    strokeWidth: 1,
    radius: 11,
  });
  const infoGlyph = kit.text(DETAIL_RIGHT - 23, top + 25, "i", {
    size: 12,
    title: true,
    bold: true,
    color: DG_THEME.accentGold,
    originX: 0.5,
    originY: 0.5,
  });
  infoBox.g.setVisible(false);
  infoGlyph.setVisible(false);
  let currentInfo: ItemInfoView | null = null;
  const infoTap = onInfo
    ? kit.tap(DETAIL_RIGHT - 36, top + 12, 26, 26, (event) => {
        event?.stopPropagation?.();
        if (currentInfo) onInfo(currentInfo);
      })
    : null;
  infoTap?.setEnabled(false);
  const card: DetailParts = {
    kit,
    top,
    bottom,
    panel,
    tile,
    name,
    subline,
    content: null,
  };

  return {
    infoTap,
    show: (d, hint) => {
      currentInfo = d?.infoView ?? null;
      const showInfo = !!currentInfo && !!onInfo;
      infoBox.g.setVisible(showInfo);
      infoGlyph.setVisible(showInfo);
      infoTap?.setEnabled(showInfo);
      resetCard(card, d, hint);
      if (d) paintCard(card, d, showInfo);
    },
  };
}

/** Build the card's slots once, the first time there is an item to show. */
function ensureContent(card: DetailParts): DetailContent {
  if (card.content) return card.content;
  const { kit } = card;
  const lines: DetailLineSlot[] = Array.from({ length: DETAIL_LINES }, () => ({
    icon: kit.icon(STAT_ICON_X, 0, "star", STAT_ICON_SIZE),
    runs: Array.from({ length: 3 }, () =>
      kit.text(TEXT_X, 0, "", { size: 14, originY: 0.5 }),
    ),
    tag: kit.text(DETAIL_RIGHT, 0, "", {
      size: 12,
      color: DG_THEME.textSecondary,
      originX: 1,
      originY: 0.5,
    }),
  }));
  const info = kit.text(TEXT_X, 0, "", {
    size: 13,
    color: DG_THEME.textSecondary,
    wrap: TEXT_W,
    lineSpacing: 4,
  });
  const divider = kit.box(TEXT_X, 0, TEXT_W, 1, {
    fill: DG_THEME.borderIron,
    radius: 0,
  });
  const cmpTitle = kit
    .text(TEXT_X, 0, "", {
      size: 12,
      bold: true,
      color: DG_THEME.accentGold,
      originY: 0.5,
    })
    .setLetterSpacing(1.5);
  const against = kit.text(DETAIL_RIGHT, 0, "", {
    size: 12,
    originX: 1,
    originY: 0.5,
  });
  const rows: CompareRowSlot[] = Array.from({ length: DETAIL_ROWS }, () => ({
    label: kit.text(TEXT_X, 0, "", {
      size: 14,
      color: DG_THEME.textSecondary,
      originY: 0.5,
    }),
    from: kit.text(370, 0, "", {
      size: 14,
      color: DG_THEME.textMuted,
      originX: 1,
      originY: 0.5,
    }),
    to: kit.text(438, 0, "", {
      size: 14,
      bold: true,
      originX: 1,
      originY: 0.5,
    }),
    delta: kit.text(DETAIL_RIGHT, 0, "", {
      size: 13,
      bold: true,
      originX: 1,
      originY: 0.5,
    }),
  }));
  card.content = { lines, rows, divider, cmpTitle, against, info };
  return card.content;
}

/** Hide the previous item, place the title, or show the empty hint. */
function resetCard(
  card: DetailParts,
  d: DetailView | null,
  hint: string,
): void {
  const { tile, name, subline, top } = card;
  if (card.content) hideDetailContent(card.content);
  tile.setVisible(!!d?.tile);
  if (d?.tile) tile.show(d.tile);
  const textX = d?.tile ? NAME_X : TEXT_X;
  name.setPosition(textX, top + 16);
  subline.setPosition(textX, top + 46);
  if (d) return;
  name.setText("");
  fitText(subline, hint, DETAIL_RIGHT - textX);
}

/** Paint one item: panel tint, name, then lines, info and compare rows. */
function paintCard(card: DetailParts, d: DetailView, showInfo: boolean): void {
  const { kit, top, panel, name, subline } = card;
  const content = ensureContent(card);
  const textX = d.tile ? NAME_X : TEXT_X;
  panel.paint({
    fill: DG_THEME.bgPanel,
    stroke: d.borderColor ?? DG_THEME.accentGold,
    strokeWidth: 1.5,
    radius: 14,
    frame: "dark",
  });
  name.setColor(d.nameColor);
  setTextGlow(name, d.nameColor, !!d.glow);
  const nameRight = DETAIL_RIGHT - textX - (showInfo ? 46 : 16);
  fitText(name, d.name, nameRight);
  fitText(subline, d.subline, nameRight);
  const limit = card.bottom - 14;
  // The lines start under the title block, with or without a tile beside it.
  let y = d.tile ? top + 90 : top + 74;
  // The item's own lines win the space; the compare block takes what is left.
  const lineFit = fitDetailLines(d.lines.length, limit - y);
  y = layoutStatLines(kit, content.lines, d.lines, y, lineFit);
  // A roll too wide for the box says so instead of dropping lines silently.
  const hidden = d.lines.length - lineFit.shown;
  const notes =
    hidden > 0 ? [...d.info, `+${hidden} more in the expanded card`] : d.info;
  y = layoutInfoBlock(content.info, notes, y);
  if (!d.compareTitle || y + 40 > limit) return;
  layoutCompareRows({
    rows: content.rows,
    detail: d,
    divider: content.divider,
    cmpTitle: content.cmpTitle,
    against: content.against,
    y: y + CMP_DIVIDER_GAP,
    limit,
  });
}

/** Hide every optional part before the next `show` (the card is reused). */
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
function layoutStatLines(
  kit: DgKit,
  slots: readonly DetailLineSlot[],
  lines: DetailView["lines"],
  startY: number,
  fit: DetailLineFit,
): number {
  let y = startY;
  lines.slice(0, fit.shown).forEach((line, i) => {
    const slot = slots[i]!;
    slot.icon?.setPosition(STAT_ICON_X, y).setVisible(true);
    kit.setIcon(slot.icon, line.icon, STAT_ICON_SIZE);
    slot.icon?.setTint(hexToInt(line.iconColor));
    // Absolute right edges: the text may run right up to the tag's column.
    const right = line.tag ? 342 : 432;
    layoutStatRuns(line, slot, right, y);
    slot.tag
      .setPosition(DETAIL_RIGHT, y)
      .setText(line.tag)
      .setVisible(!!line.tag);
    y += fit.pitch;
  });
  return y;
}

/** Runs grow left to right until the line is full; a trimmed run ends it. */
function layoutStatRuns(
  line: DetailView["lines"][number],
  slot: DetailLineSlot,
  right: number,
  y: number,
): void {
  const style = line.tag ? "bold" : "normal";
  const runs = line.segments ?? [{ text: line.text }];
  let px = TEXT_X;
  for (let ri = 0; ri < runs.length && ri < slot.runs.length; ri++) {
    const seg = runs[ri]!;
    const t = slot.runs[ri]!;
    if (px >= right) break;
    t.setPosition(px, y)
      .setColor(
        seg.value
          ? (line.valueColor ?? DG_THEME.textPrimary)
          : DG_THEME.textPrimary,
      )
      .setFontStyle(style)
      .setVisible(true);
    fitText(t, seg.text, right - px);
    px += t.width || 0;
    // A trimmed run ends in "…", so nothing after it can fit either.
    if (t.text !== seg.text) break;
  }
}

/**
 * The rows to draw when only `fit` of them have room: the pinned ones (the
 * gold row) first, then the leading rows, in their original order. A trimmed
 * table keeps what moved most instead of an arbitrary last row.
 */
export function fitCompareRows(
  rows: readonly CompareRow[],
  fit: number,
): readonly CompareRow[] {
  if (rows.length <= fit) return rows;
  const pinned = rows.filter((r) => r.keep);
  const rest = rows.filter((r) => !r.keep);
  const keptPinned = pinned.slice(0, Math.max(1, fit - 1));
  const room = Math.max(0, fit - keptPinned.length);
  const kept = new Set<CompareRow>([...keptPinned, ...rest.slice(0, room)]);
  return rows.filter((r) => kept.has(r));
}

/** Wrapped info paragraph; returns the y after it. */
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

/** Divider, "compared with" title and the fitted compare rows. */
function layoutCompareRows(input: {
  rows: readonly CompareRowSlot[];
  detail: DetailView;
  divider: Box;
  cmpTitle: Phaser.GameObjects.Text;
  against: Phaser.GameObjects.Text;
  y: number;
  limit: number;
}): void {
  const { rows, detail, divider, cmpTitle, against } = input;
  let y = input.y;
  divider.move(TEXT_X, y, TEXT_W, 1);
  divider.g.setVisible(true);
  y += CMP_TITLE_GAP;
  cmpTitle
    .setPosition(TEXT_X, y)
    .setText(detail.compareTitle!.toUpperCase())
    .setVisible(true);
  against.setPosition(DETAIL_RIGHT, y).setColor(detail.againstColor);
  against.setVisible(true);
  fitText(against, detail.against, 260);
  y += CMP_ROWS_GAP;
  if (detail.rows.length === 0) {
    rows[0]!.label.setPosition(TEXT_X, y).setText("No stat change");
    rows[0]!.label.setVisible(true);
    return;
  }
  const fit = Math.max(
    1,
    Math.min(DETAIL_ROWS, Math.floor((input.limit - y + 12) / 20)),
  );
  fitCompareRows(detail.rows, fit).forEach((row, i) => {
    const slot = rows[i]!;
    const color = row.better ? DG_THEME.statePositive : DG_THEME.stateNegative;
    slot.label.setPosition(TEXT_X, y).setText(row.label).setVisible(true);
    slot.from.setPosition(372, y).setText(`${row.from} →`).setVisible(true);
    slot.to
      .setPosition(440, y)
      .setText(row.to)
      .setColor(color)
      .setVisible(true);
    slot.delta
      .setPosition(DETAIL_RIGHT, y)
      .setText(row.delta)
      .setColor(color)
      .setVisible(true);
    y += 22;
  });
}
