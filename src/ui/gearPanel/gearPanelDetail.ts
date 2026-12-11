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
import { type ShopSkin, skinInk } from "../theme/shopTheme";
import {
  type DgKit,
  fitText,
  type Box,
  type BoxStyle,
  type Tap,
  type Tile,
} from "./dgPanelKit";
import type { ItemInfoView } from "../../gear/itemInfo";
import type { CompareRow } from "../../gear/gearCompare";
import type { DetailView } from "./shopPanelView";
import { type CardLabel, textLabel } from "./cardLabelAtlas";

/** Stat lines and compare rows the card builds up front; more are added on demand. */
const INITIAL_LINES = 10;
const INITIAL_ROWS = 8;
/** Topmost the card may grow to when its table needs the room. */
const CARD_TOP_FLOOR = 8;
/** Row pitch for the detail lines: roomy by default, tighter when a roll is wide. */
const LINE_PITCH = 22;
const LINE_MIN_PITCH = 16;
/**
 * Fewest item lines the card keeps when it cannot hold the whole roll and the
 * whole table together; the rest of the roll moves to the expanded card.
 */
const DETAIL_MIN_LINES = 4;
/** Height of the "+N more in the expanded card" note a trimmed roll spends. */
const COMPARE_NOTE = 24;
/** Gaps around the compare title, in px. */
const CMP_DIVIDER_GAP = 2;
const CMP_TITLE_GAP = 14;
const CMP_ROWS_GAP = 20;
/** Row step of the compare table; the text is ~9 px either side of its line. */
const CMP_ROW_PITCH = 22;
const CMP_ROW_HALF = 9;
/** Bottom padding of the card, under its last row or stat line. */
const CARD_PAD = 14;
/** Title block above the first stat line, with and without an item tile. */
const HEADER_TILE = 90;
const HEADER_PLAIN = 74;

/** Room the compare block needs under the last stat line: divider to bottom. */
function compareBlock(rows: number): number {
  return (
    CMP_DIVIDER_GAP +
    CMP_TITLE_GAP +
    CMP_ROWS_GAP +
    CMP_ROW_PITCH * (rows - 1) +
    CMP_ROW_HALF +
    CARD_PAD
  );
}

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
/** Widest a line's tag may take, and the air between it and the line text. */
const TAG_MAX_W = 160;
const TAG_GAP = 8;
/** Inset of the compare table's value columns from the card's right edge. */
const CMP_DELTA_INSET = 68;
const CMP_FROM_INSET = 136;
/** Air between the compare title and the "against" name on its line. */
const CMP_TITLE_AIR = 8;

export type DetailBox = {
  show(d: DetailView | null, hint: string): void;
  /** Expanded-info button for the shown item; null when the panel has none. */
  readonly infoTap: Tap | null;
  /**
   * The card's own first object. A panel builds the sheet before the grid it
   * grows over, so slips built after it pass this to `createCard` and go under
   * the sheet's face instead of over it.
   */
  readonly under: Phaser.GameObjects.GameObject;
};

export type DetailLineFit = {
  /** Vertical step between lines, in px. */
  pitch: number;
  /** How many lines are drawn; below the request only when the card is small. */
  shown: number;
};

/**
 * How many of an item's text lines fit in `area` — the room between the title
 * block and the compare table (or the card's bottom when it has none). Roomy
 * pitch while the roll allows it, tighter once it is wide, and only trimmed
 * (spending a note line) when even the tight pitch will not fit. The open card
 * grows for every line, so this only trims the minimised card or a roll taller
 * than the screen.
 */
export function fitDetailLines(count: number, area: number): DetailLineFit {
  const cap = count;
  if (cap <= 0) return { pitch: LINE_PITCH, shown: 0 };
  if (cap * LINE_PITCH <= area) return { pitch: LINE_PITCH, shown: cap };
  if (cap * LINE_MIN_PITCH <= area) {
    return { pitch: Math.floor(area / cap), shown: cap };
  }
  // A trimmed roll says where the rest went, so it spends a note line too.
  const room = Math.max(0, area - COMPARE_NOTE);
  return {
    pitch: LINE_MIN_PITCH,
    shown: Math.min(cap, Math.floor(room / LINE_MIN_PITCH)),
  };
}

type DetailLineSlot = {
  icon: Phaser.GameObjects.Image | null;
  /**
   * Line runs: prefix, rolled value (band colour), suffix. Canvas Texts: a line
   * can ask for a smaller size than its neighbours (`setFontSize`), which the
   * atlas label does not offer.
   */
  runs: Phaser.GameObjects.Text[];
  tag: CardLabel;
};

type CompareRowSlot = {
  label: CardLabel;
  from: CardLabel;
  to: CardLabel;
  delta: CardLabel;
};

/** The lazily built half of the card: everything an item needs to be painted. */
type DetailContent = {
  lines: DetailLineSlot[];
  rows: CompareRowSlot[];
  divider: Box;
  cmpTitle: CardLabel;
  against: CardLabel;
  /** Wrapped paragraph: a canvas Text, the atlas draws one line. */
  info: Phaser.GameObjects.Text;
};

/** What the card will look like for one item: where it sits and what it keeps. */
export type CardPlan = {
  /** Card top, above `baseTop` when the card has to grow for its content. */
  top: number;
  /** Stat lines that fit under the title block. */
  lines: DetailLineFit;
  /** Compare rows the table shows; every row unless the card is minimised. */
  rows: number;
};

/** Always there: the card frame, its title area and the idle hint. */
type DetailParts = {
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
};

/** A view-model ink read on a material (identity without one). */
function skinInkOr(skin: ShopSkin | undefined, color: string): string {
  return skin ? skinInk(skin, color) : color;
}

/**
 * The card name's size: a shop's sheet names its item a step above the slips
 * beside it, the shared DG panels keep the 24px title. The glowing
 * (perfect-affix) name is a canvas Text drawn in place of the atlas label, so
 * it takes its size from here too and never jumps bigger than the plain name.
 */
function nameSize(skin: ShopSkin | undefined): number {
  return skin ? 17 : 24;
}

/**
 * The item sheet's face. Without a material it stays the shared dark DG card;
 * with one it is that shop's plate, so opening a slip reads as the slip made
 * bigger (oak at the stall, blued steel at the forge).
 */
function detailPlate(skin: ShopSkin | undefined, border?: string): BoxStyle {
  if (!skin) {
    return {
      fill: DG_THEME.bgPanel,
      stroke: border ?? DG_THEME.accentGold,
      strokeWidth: 1.5,
      radius: 14,
      frame: "dark",
    };
  }
  return {
    fill: skin.detailFace,
    stroke: skin.plateEdge,
    strokeWidth: 2,
    radius: 0,
    rim: border ?? skin.plateRim,
  };
}

/**
 * Detail + compare box (`top`..`bottom`): tile, name, subline, stat lines,
 * then "COMPARED WITH EQUIPPED" rows. The card keeps its base top for a short
 * item and grows over the panel's own content for one with more to say. A
 * minimise button gives that content back. `skin` paints it in a shop's
 * material; without one it keeps the DG panel look.
 */
export function createDetailBox(
  kit: DgKit,
  top: number,
  bottom: number,
  onInfo: ((view: ItemInfoView) => void) | null = null,
  skin?: ShopSkin,
): DetailBox {
  const panel = kit.box(16, top, DETAIL_RIGHT, bottom - top, detailPlate(skin));
  // The card may grow over the panel's grid, so its own area swallows taps: a
  // press on the card must never select the item behind it. The scene hands
  // events to the newest zone first, so this is created before the corner
  // buttons — they still win over it, and stop propagation themselves.
  const blockTap = kit.tap(16, top, DETAIL_RIGHT, bottom - top, (event) => {
    event?.stopPropagation?.();
  });
  const tile = kit.tile(
    TEXT_X,
    top + 16,
    60,
    null,
    skin
      ? {
          skin: {
            fill: skin.tileFace,
            rim: skin.tileRim,
            radius: 30,
            rarityMark: true,
          },
        }
      : {},
  );
  // Bitmap labels from the shared atlas: the card no longer uploads a texture
  // per name/subline, and the empty card still paints them for nothing.
  const name = kit.label(NAME_X, top + 15, "", {
    size: nameSize(skin),
    title: true,
    ...(skin ? { color: skin.titleInk } : {}),
  });
  const subline = kit.label(NAME_X, top + 46, "", {
    size: 12,
    color: skin?.inkSoft ?? DG_THEME.textSecondary,
  });
  let currentInfo: ItemInfoView | null = null;
  const infoTap = onInfo
    ? kit.tap(DETAIL_RIGHT - 36, top + 12, 26, 26, (event) => {
        event?.stopPropagation?.();
        if (currentInfo) onInfo(currentInfo);
      })
    : null;
  infoTap?.setEnabled(false);
  let shrunk = false;
  let shown: DetailView | null = null;
  let shownHint = "";
  const card: DetailParts = {
    kit,
    top,
    baseTop: top,
    bottom,
    panel,
    blockTap,
    tile,
    name,
    subline,
    infoBox: null,
    infoGlyph: null,
    infoTap,
    shrinkBox: null,
    shrinkGlyph: null,
    shrinkTap: null,
    content: null,
  };
  // Expanded-info and minimise buttons in the card's top-right corner. Their
  // frames and glyphs are built when an item first earns them: an idle card
  // used to pay for a Text and two boxes that never reached a pixel. The taps
  // stay (they carry the e2e ids and the hit order) but disabled. Both live on
  // `card`, so `setCardTop` moves them with the rest of the card.
  const ensureInfoButton = (atTop: number): void => {
    if (card.infoGlyph) return;
    card.infoBox = kit.box(DETAIL_RIGHT - 34, atTop + 14, 22, 22, {
      fill: DG_THEME.bgSlot,
      stroke: DG_THEME.borderSteel,
      strokeWidth: 1,
      radius: 11,
    });
    card.infoGlyph = kit.label(DETAIL_RIGHT - 23, atTop + 25, "i", {
      size: 12,
      title: true,
      bold: true,
      color: DG_THEME.accentGold,
      originX: 0.5,
      originY: 0.5,
    });
  };
  // Minimise button: the card may cover the panel's content to show a whole
  // table, and this is how a player gets at that content again.
  const ensureShrinkButton = (atTop: number): void => {
    if (card.shrinkGlyph) return;
    card.shrinkBox = kit.box(DETAIL_RIGHT - 64, atTop + 14, 22, 22, {
      fill: DG_THEME.bgSlot,
      stroke: DG_THEME.borderSteel,
      strokeWidth: 1,
      radius: 11,
    });
    card.shrinkGlyph = kit.label(DETAIL_RIGHT - 53, atTop + 25, "–", {
      size: 13,
      bold: true,
      color: DG_THEME.accentGoldBright,
      originX: 0.5,
      originY: 0.5,
    });
  };
  /** The card's plan for this view; `atBaseTop` asks for the un-grown height. */
  const planFor = (d: DetailView | null, atBaseTop: boolean) =>
    d
      ? planCard({
          baseTop: card.baseTop,
          bottom: card.bottom,
          header: d.tile ? HEADER_TILE : HEADER_PLAIN,
          lineCount: d.lines.length,
          rowCount: d.rows.length,
          hasTable: !!d.compareTitle,
          grow: !atBaseTop,
        })
      : null;
  /** Corner buttons: built on first need, then kept in sync with the card. */
  const paintCorners = (
    atTop: number,
    showInfo: boolean,
    canShrink: boolean,
    /** Some shown line had to be cut with "…": the card has more to tell. */
    trimmed: boolean,
  ): void => {
    if (showInfo) ensureInfoButton(atTop);
    if (canShrink) ensureShrinkButton(atTop);
    card.infoBox?.g.setVisible(showInfo);
    // The button keeps its "i" while every line reads whole; an ellipsis means
    // a shown line was cut, and the tap opens the whole text.
    card.infoGlyph?.setText(trimmed ? "…" : "i").setVisible(showInfo);
    card.infoTap?.setEnabled(showInfo);
    card.shrinkBox?.g.setVisible(canShrink);
    card.shrinkGlyph?.setText(shrunk ? "+" : "–").setVisible(canShrink);
    card.shrinkTap?.setEnabled(canShrink);
  };
  const repaint = (): void => {
    const d = shown;
    currentInfo = d?.infoView ?? null;
    const showInfo = !!currentInfo && !!onInfo;
    const open = planFor(d, false);
    // The button only earns its place when growing actually shows more.
    const canShrink = !!open && open.top < card.baseTop;
    const plan = shrunk ? planFor(d, true) : open;
    setCardTop(card, plan?.top ?? card.baseTop);
    resetCard(card, d, shownHint, skin);
    // Painted before the corners so the info button knows whether a line was
    // cut; the buttons are built on top of the text either way.
    const trimmed =
      d && plan ? paintCard(card, d, showInfo, canShrink, plan, skin) : false;
    paintCorners(card.top, showInfo, canShrink, trimmed);
  };
  const shrinkTap = kit.tap(DETAIL_RIGHT - 66, top + 12, 26, 26, (event) => {
    event?.stopPropagation?.();
    shrunk = !shrunk;
    repaint();
  });
  shrinkTap.setEnabled(false);
  card.shrinkTap = shrinkTap;

  return {
    infoTap,
    under: panel.g,
    show: (d, hint) => {
      shown = d;
      shownHint = hint;
      repaint();
    },
  };
}

/**
 * Grow the card upward for an item whose roll and table need more room. The
 * open card keeps every compare row and grows over the panel's content to make
 * the space; only a minimised card (or a table taller than the screen) trims.
 */
export function planCard(input: {
  baseTop: number;
  bottom: number;
  header: number;
  lineCount: number;
  rowCount: number;
  hasTable: boolean;
  /** False asks for the card's base box: the minimise button cut it down. */
  grow?: boolean;
}): CardPlan {
  const cap = input.lineCount;
  // A table with no rows still prints "No stat change", so it keeps one row.
  const rowCount = input.hasTable ? Math.max(1, input.rowCount) : 0;
  const table = input.hasTable ? compareBlock(rowCount) : 0;
  const full = input.header + cap * LINE_MIN_PITCH + table + CARD_PAD;
  const grow = input.grow ?? true;
  // Every row has a place: the card takes the height it needs, up to the top
  // of the screen. A minimised card, or a table taller than the screen, is the
  // only case that trims.
  const top = grow
    ? Math.max(CARD_TOP_FLOOR, Math.min(input.baseTop, input.bottom - full))
    : input.baseTop;
  const area = input.bottom - CARD_PAD - (top + input.header);
  let rows = rowCount;
  if (!grow || input.bottom - full < CARD_TOP_FLOOR) {
    // What the roll needs before the table may take the rest: every line it can
    // keep at the tight pitch, plus the note when some are trimmed.
    const floorLines = Math.min(cap, DETAIL_MIN_LINES);
    const rollFloor =
      floorLines * LINE_MIN_PITCH + (cap > floorLines ? COMPARE_NOTE : 0);
    while (rows > 0 && area - compareBlock(rows) < rollFloor) rows--;
  }
  const lines = fitDetailLines(
    input.lineCount,
    area - (rows ? compareBlock(rows) : 0),
  );
  return { top, lines, rows };
}

/** Move the frame and its title block to the top the plan settled on. */
function setCardTop(card: DetailParts, top: number): void {
  if (card.top === top) return;
  card.top = top;
  card.panel.move(16, top, DETAIL_RIGHT, card.bottom - top);
  card.blockTap.move(16, top, DETAIL_RIGHT, card.bottom - top);
  card.tile.move(TEXT_X, top + 16);
  card.infoBox?.move(DETAIL_RIGHT - 34, top + 14, 22, 22);
  card.infoGlyph?.setPosition(DETAIL_RIGHT - 23, top + 25);
  card.infoTap?.move(DETAIL_RIGHT - 36, top + 12, 26, 26);
  card.shrinkBox?.move(DETAIL_RIGHT - 64, top + 14, 22, 22);
  card.shrinkGlyph?.setPosition(DETAIL_RIGHT - 53, top + 25);
  card.shrinkTap?.move(DETAIL_RIGHT - 66, top + 12, 26, 26);
}

/** Build the card's slots once, the first time there is an item to show. */
function ensureContent(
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
function ensureLines(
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
function ensureRows(
  content: DetailContent,
  kit: DgKit,
  count: number,
  skin: ShopSkin | undefined,
): void {
  if (content.rows.length >= count) return;
  content.rows.push(...rowSlots(kit, count - content.rows.length, skin));
}

/** Hide the previous item, place the title, or show the empty hint. */
function resetCard(
  card: DetailParts,
  d: DetailView | null,
  hint: string,
  skin: ShopSkin | undefined,
): void {
  const { tile, name, subline, top } = card;
  if (card.content) hideDetailContent(card.content);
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
function ensureName(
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
function paintCard(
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
  const textX = d.tile ? NAME_X : TEXT_X;
  panel.paint(detailPlate(skin, d.borderColor));
  name
    .setColor(skin ? skin.titleInk : d.nameColor)
    .setGlow(skinInkOr(skin, d.nameColor), !!d.glow);
  // Each corner button takes 30 px of the title row, plus the card's padding.
  const buttons = (showInfo ? 30 : 0) + (showShrink ? 30 : 0);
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
  });
  return laid.trimmed;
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
 * Right edge a line's text may reach: the whole content column for an
 * untagged line, else the edge just short of its tag (fitted to TAG_MAX_W).
 */
export function detailTextRight(tagWidth: number | undefined): number {
  if (tagWidth === undefined) return DETAIL_RIGHT;
  return DETAIL_RIGHT - tagWidth - TAG_GAP;
}

/**
 * Right edges of the compare table's columns, measured from the card's own
 * right edge so the table moves with the card instead of sitting on numbers
 * written for one width (the bug the stat-line column had).
 */
export function compareColumns(): {
  from: number;
  delta: number;
  right: number;
} {
  return {
    from: DETAIL_RIGHT - CMP_FROM_INSET,
    delta: DETAIL_RIGHT - CMP_DELTA_INSET,
    right: DETAIL_RIGHT,
  };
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
}): void {
  const { rows, detail, divider, cmpTitle, against, skin } = input;
  const good = skin?.good ?? DG_THEME.statePositive;
  const bad = skin?.bad ?? DG_THEME.stateNegative;
  const cols = compareColumns();
  let y = input.y;
  divider.move(TEXT_X, y, TEXT_W, 1);
  divider.g.setVisible(true);
  y += CMP_TITLE_GAP;
  cmpTitle
    .setPosition(TEXT_X, y)
    .setText(detail.compareTitle!.toUpperCase())
    .setVisible(true);
  // The "against" name heads the old-value column the rows read from, and
  // takes the room the title leaves on that line: a width tuned to one title
  // would collide the day the title changes.
  against
    .setPosition(cols.from, y)
    .setColor(skinInkOr(skin, detail.againstColor))
    .fit(detail.against, cols.from - TEXT_X - cmpTitle.width() - CMP_TITLE_AIR)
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
