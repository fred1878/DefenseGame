import { GAME } from "../../config";

/** Save menu action buttons, in creation (and draw) order. */
export type SaveMenuButtonId =
  | "save"
  | "load"
  | "delete"
  | "startNew"
  | "confirm"
  | "cancel";

/** Button treatment, matching the gear / shop panels' action styles. */
export type SaveMenuButtonStyle = "buy" | "equip" | "sell" | "neutral";

export type SaveMenuButtonSpec = {
  id: SaveMenuButtonId;
  label: string;
  /** Top-left corner (the DgKit buttons take a box, not a centre). */
  x: number;
  y: number;
  width: number;
  height: number;
  fontSizePx: number;
  style: SaveMenuButtonStyle;
};

export type SaveMenuLayout = {
  /** Slot rows: centred, `rowW` wide, stacked from `listTop` with `gap`. */
  rowW: number;
  rowH: number;
  gap: number;
  listLeft: number;
  listTop: number;
  /** Slot number plate inside the row's left edge. */
  rowPlateInsetX: number;
  rowPlateSize: number;
  rowPlateFontPx: number;
  /** Title / meta text left edge, measured from the row's left edge. */
  rowTextInsetX: number;
  rowTitleOffsetY: number;
  rowMetaOffsetY: number;
  /** Centre y of each meta line (two atlas labels per row). */
  rowMetaLine1OffsetY: number;
  rowMetaLine2OffsetY: number;
  rowTitleFontPx: number;
  rowMetaFontPx: number;
  rowMetaLineSpacing: number;
  /** Right-aligned pill on the slot the live run autosaves into. */
  rowBadgeInsetX: number;
  rowBadgeW: number;
  rowBadgeH: number;
  rowBadgeOffsetY: number;
  rowBadgeFontPx: number;
  /** Header title / subtitle (applied after `kit.header`). */
  headerTitleFontPx: number;
  headerSubtitleFontPx: number;
  /** "SAVE SLOTS" label + slot count above the list. */
  sectionY: number;
  sectionFontPx: number;
  /** Save status / confirm question under the list. */
  promptY: number;
  promptFontPx: number;
  promptWrapW: number;
  hintY: number;
  hintFontPx: number;
  /** Bottom action bar. */
  actionY: number;
  actionH: number;
  buttons: SaveMenuButtonSpec[];
};

/** Centre y of slot row `index`. */
export function saveMenuRowCenterY(l: SaveMenuLayout, index: number): number {
  return l.listTop + index * (l.rowH + l.gap) + l.rowH / 2;
}

/**
 * Where everything in the Town save menu goes (pure; drawn by `SaveMenuPanel`).
 * Absolute coordinates on the 540×1200 canvas, like the other DG Theme panels,
 * with 16 px side margins so no control is clipped.
 */
export function saveMenuLayout(): SaveMenuLayout {
  const margin = 16;
  const rowW = GAME.width - margin * 2;
  const listLeft = (GAME.width - rowW) / 2;
  const rowH = 148;
  const gap = 12;
  const actionY = 1082;
  const actionH = 54;
  const btnW = 164;
  const btnGap = 8;
  const action = (
    id: SaveMenuButtonId,
    label: string,
    x: number,
    style: SaveMenuButtonStyle,
    width = btnW,
  ): SaveMenuButtonSpec => ({
    id,
    label,
    x,
    y: actionY,
    width,
    height: actionH,
    fontSizePx: 21,
    style,
  });
  const rowMetaOffsetY = 16;
  const rowMetaFontPx = 16;
  const rowMetaLineSpacing = 4;
  const metaBlockHalf =
    (rowMetaFontPx + rowMetaLineSpacing + rowMetaFontPx) / 2 -
    rowMetaFontPx / 2;
  return {
    rowW,
    rowH,
    gap,
    listLeft,
    listTop: 186,
    rowPlateInsetX: 20,
    rowPlateSize: 48,
    rowPlateFontPx: 24,
    rowTextInsetX: 84,
    rowTitleOffsetY: -34,
    rowMetaOffsetY,
    rowMetaLine1OffsetY: rowMetaOffsetY - metaBlockHalf,
    rowMetaLine2OffsetY: rowMetaOffsetY + metaBlockHalf,
    rowTitleFontPx: 26,
    rowMetaFontPx,
    rowMetaLineSpacing,
    rowBadgeInsetX: 18,
    rowBadgeW: 148,
    rowBadgeH: 30,
    rowBadgeOffsetY: -34,
    rowBadgeFontPx: 13,
    headerTitleFontPx: 20,
    headerSubtitleFontPx: 11,
    sectionY: 168,
    sectionFontPx: 11,
    promptY: 1004,
    promptFontPx: 17,
    promptWrapW: rowW,
    hintY: 1038,
    hintFontPx: 14,
    actionY,
    actionH,
    buttons: [
      action("save", "Save", margin, "equip"),
      action("load", "Load", margin + btnW + btnGap, "buy"),
      action("delete", "Delete", margin + (btnW + btnGap) * 2, "sell"),
      action("startNew", "Start New Save", margin, "equip", rowW),
      action("confirm", "Confirm", margin, "equip", 250),
      action("cancel", "Cancel", margin + 258, "neutral", 250),
    ],
  };
}
