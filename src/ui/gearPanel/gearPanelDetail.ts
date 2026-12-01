/**
 * Detail + compare box of the Blacksmith / Trader and Inventory overlays:
 * tile, name, subline, stat lines, pills, info text and the compare rows.
 * Kept apart from `gearPanelChrome` so neither module grows past its job.
 *
 * The card's slots are built on the first item it is asked to paint. An idle
 * card (nothing selected) only owns its panel, tile, name and hint, so opening
 * a shop does not pay for ten stat lines, six pills and eight compare rows.
 */
import type Phaser from "phaser";
import { DG_ICON_TINT, DG_THEME, hexToInt } from "../theme/dgTheme";
import {
  type DgKit,
  fitText,
  setTextGlow,
  type Box,
  type Tap,
  type Tile,
} from "./dgPanelKit";
import type { ItemInfoView } from "../../gear/itemInfo";
import type { DetailView } from "./shopPanelView";

const DETAIL_LINES = 10;
const DETAIL_ROWS = 8;
const DETAIL_PILLS = 6;
/** Row pitch for the detail lines: roomy by default, tighter when a roll is wide. */
const LINE_PITCH = 22;
const LINE_MIN_PITCH = 16;
/** Room kept under the lines for the compare title and its first rows. */
const COMPARE_RESERVE = 46;

/** Right edge of the detail card's content column. */
const DETAIL_RIGHT = 508;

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
 */
export function fitDetailLines(count: number, area: number): DetailLineFit {
  const cap = Math.min(count, DETAIL_LINES);
  if (cap <= 0) return { pitch: LINE_PITCH, shown: 0 };
  // Six lines read better at the roomy pitch; anything wider earns its space.
  const reserve = cap <= 6 ? COMPARE_RESERVE : 0;
  const usable = Math.max(0, area - reserve);
  const pitch = Math.max(
    LINE_MIN_PITCH,
    Math.min(LINE_PITCH, Math.floor(usable / cap)),
  );
  return { pitch, shown: Math.min(cap, Math.floor(usable / pitch)) };
}

type PillSlot = {
  bg: Box;
  icon: Phaser.GameObjects.Image | null;
  text: Phaser.GameObjects.Text;
};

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
  pillSlots: readonly PillSlot[];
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
  const tile = kit.tile(32, top + 16, 60, null);
  const name = kit.text(106, top + 15, "", { size: 24, title: true });
  const subline = kit.text(106, top + 46, "", {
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
    icon: kit.icon(42, 0, "star", 16),
    runs: Array.from({ length: 3 }, () =>
      kit.text(52, 0, "", { size: 14, originY: 0.5 }),
    ),
    tag: kit.text(DETAIL_RIGHT, 0, "", {
      size: 12,
      color: DG_THEME.textSecondary,
      originX: 1,
      originY: 0.5,
    }),
  }));
  const pillSlots: PillSlot[] = Array.from({ length: DETAIL_PILLS }, () => ({
    bg: kit.box(0, 0, 80, 24, {
      fill: DG_THEME.bgRaised,
      stroke: DG_THEME.borderIron,
      strokeWidth: 1,
      radius: 10,
      frame: "plate",
    }),
    icon: kit.icon(0, 0, "star", 14),
    text: kit.text(0, 0, "", { size: 12, bold: true, originY: 0.5 }),
  }));
  const info = kit.text(32, 0, "", {
    size: 13,
    color: DG_THEME.textSecondary,
    wrap: 476,
    lineSpacing: 4,
  });
  const divider = kit.box(32, 0, 476, 1, {
    fill: DG_THEME.borderIron,
    radius: 0,
  });
  const cmpTitle = kit
    .text(32, 0, "", {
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
    label: kit.text(32, 0, "", {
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
  card.content = { pillSlots, lines, rows, divider, cmpTitle, against, info };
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
  const textX = d?.tile ? 106 : 32;
  name.setPosition(textX, top + 16);
  subline.setPosition(textX, top + 46);
  if (d) return;
  name.setText("");
  fitText(subline, hint, 476);
}

/** Paint one item: panel tint, name, then pills, lines, info and compare rows. */
function paintCard(card: DetailParts, d: DetailView, showInfo: boolean): void {
  const { kit, top, panel, name, subline } = card;
  const content = ensureContent(card);
  const textX = d.tile ? 106 : 32;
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
  const contentTop = top + (d.tile ? 68 : 52);
  let y = d.pills?.length
    ? layoutPills(kit, content.pillSlots, d.pills, textX, contentTop, limit)
    : d.tile
      ? top + 90
      : top + 74;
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
    y: y + 4,
    limit,
  });
}

/** Hide every optional part before the next `show` (the card is reused). */
function hideDetailContent(content: DetailContent): void {
  for (const p of content.pillSlots) {
    p.bg.g.setVisible(false);
    p.icon?.setVisible(false);
    p.text.setVisible(false);
  }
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

/** Pills wrap at the card's right edge; returns the y after the pill block. */
function layoutPills(
  kit: DgKit,
  slots: readonly PillSlot[],
  pills: NonNullable<DetailView["pills"]>,
  textX: number,
  startY: number,
  limit: number,
): number {
  let px = textX;
  let pillRowY = startY;
  for (let i = 0; i < Math.min(pills.length, DETAIL_PILLS); i++) {
    const pill = pills[i]!;
    const slot = slots[i]!;
    const labelW = Math.min(132, Math.max(64, pill.text.length * 7 + 36));
    if (px + labelW > DETAIL_RIGHT && px > textX) {
      px = textX;
      pillRowY += 28;
    }
    if (pillRowY + 14 > limit) break;
    slot.bg.move(px, pillRowY - 12, labelW, 24);
    slot.bg.g.setVisible(true);
    slot.icon?.setPosition(px + 14, pillRowY).setVisible(true);
    kit.setIcon(slot.icon, pill.icon, 14);
    slot.icon?.setTint(hexToInt(DG_ICON_TINT));
    slot.text
      .setPosition(px + 26, pillRowY)
      .setText(pill.text)
      .setColor(DG_THEME.textPrimary)
      .setVisible(true);
    fitText(slot.text, pill.text, labelW - 30);
    px += labelW + 8;
  }
  return pillRowY + 22;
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
    slot.icon?.setPosition(32, y).setVisible(true);
    kit.setIcon(slot.icon, line.icon, 16);
    slot.icon?.setTint(hexToInt(line.iconColor));
    const right = 52 + (line.tag ? 290 : 380);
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
  let px = 52;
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

/** Wrapped info paragraph; returns the y after it. */
function layoutInfoBlock(
  info: Phaser.GameObjects.Text,
  lines: readonly string[],
  y: number,
): number {
  if (lines.length === 0) return y;
  info
    .setPosition(32, y - 6)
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
  divider.move(32, y, 476, 1);
  divider.g.setVisible(true);
  y += 16;
  cmpTitle
    .setPosition(32, y)
    .setText(detail.compareTitle!.toUpperCase())
    .setVisible(true);
  against.setPosition(DETAIL_RIGHT, y).setColor(detail.againstColor);
  against.setVisible(true);
  fitText(against, detail.against, 260);
  y += 22;
  if (detail.rows.length === 0) {
    rows[0]!.label.setPosition(32, y).setText("No stat change");
    rows[0]!.label.setVisible(true);
    return;
  }
  // Keep the last row (gold after) when the list is trimmed.
  const fit = Math.max(
    1,
    Math.min(DETAIL_ROWS, Math.floor((input.limit - y + 12) / 20)),
  );
  const shown =
    detail.rows.length > fit
      ? [...detail.rows.slice(0, fit - 1), detail.rows[detail.rows.length - 1]!]
      : detail.rows;
  shown.forEach((row, i) => {
    const slot = rows[i]!;
    const color = row.better ? DG_THEME.statePositive : DG_THEME.stateNegative;
    slot.label.setPosition(32, y).setText(row.label).setVisible(true);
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
