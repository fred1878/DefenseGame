import type { CompareRow } from "../../gear/gearCompare";

export const INITIAL_LINES = 10;

export const INITIAL_ROWS = 8;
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

export const CMP_DIVIDER_GAP = 2;

export const CMP_TITLE_GAP = 14;

export const CMP_ROWS_GAP = 20;
/** Row step of the compare table; the text is ~9 px either side of its line. */

export const CMP_ROW_PITCH = 22;

const CMP_ROW_HALF = 9;
/** Bottom padding of the card, under its last row or stat line. */

export const CARD_PAD = 14;
/** Title block above the first stat line, with and without an item tile. */

export const HEADER_TILE = 90;

export const HEADER_PLAIN = 74;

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

export const DETAIL_RIGHT = 508;

/** Corner buttons (info / minimise): box size, gap between them, right inset, tap size. */

export const DETAIL_BUTTON = 44;

export const DETAIL_BUTTON_GAP = 8;

export const DETAIL_BUTTON_INSET = 12;

export const DETAIL_BUTTON_TAP = 52;

/** How far the tap zone reaches past its button box on every side. */

export const DETAIL_BUTTON_TAP_PAD = (DETAIL_BUTTON_TAP - DETAIL_BUTTON) / 2;

/** Title-row width one corner button takes: its box plus the gap to the next one. */

export const DETAIL_BUTTON_FOOTPRINT = DETAIL_BUTTON + DETAIL_BUTTON_GAP;

/**
 * Left edge of the card's content column. Stat-line text starts here, in line
 * with the tile, the compare rows and the info paragraph; the stat icon sits
 * in the gutter to its left.
 */
export const TEXT_X = 36;
/** Content column width: the card's inner padding is 16 px on the right. */

export const TEXT_W = DETAIL_RIGHT - TEXT_X;
/** Name/subline column, leaving 14 px beside the 60 px tile. */

export const NAME_X = TEXT_X + 74;

/**
 * Stat icon centre and size, in the padding gutter left of `TEXT_X`. Kept
 * small so the glyph has air between the card's border and the line text.
 */
export const STAT_ICON_X = 26;

export const STAT_ICON_SIZE = 10;
/** Widest a line's tag may take, and the air between it and the line text. */

export const TAG_MAX_W = 160;

const TAG_GAP = 8;
/** Inset of the compare table's value columns from the card's right edge. */

const CMP_DELTA_INSET = 68;

const CMP_FROM_INSET = 136;
/** Air between the compare title and the "against" name on its line. */
export const CMP_TITLE_AIR = 8;

/** Width and height of one ring / trinket compare-slot chip, in px. */
export const CMP_SLOT_W = 68;
export const CMP_SLOT_H = 20;
/** Air between the compare title and the chips, and between the two chips. */
export const CMP_SLOT_GAP = 10;
export const CMP_SLOT_GAP_X = 4;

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

export type CardPlan = {
  /** Card top, above `baseTop` when the card has to grow for its content. */
  top: number;
  /** Stat lines that fit under the title block. */
  lines: DetailLineFit;
  /** Compare rows the table shows; every row unless the card is minimised. */
  rows: number;
};

/** Always there: the card frame, its title area and the idle hint. */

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
