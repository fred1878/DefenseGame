import { GAME } from "../../config";
import type { NightLootSummary } from "../../gear/nightLootSummary";

const NIGHT_ROW_H = 64;
/**
 * Where a row's text column ends, leaving clear air before the verdict icon and
 * its label so a trimmed stat roll never reads as part of "NEW"/"BETTER".
 */
export const ROW_TEXT_RIGHT = 256;
/** Name / subline width (ends the same distance short of the verdict column). */
export const ROW_NAME_W = 200;
export const ROW_GAP = 8;
export const TIP_H = 56;

/** Pure layout of the night-end card (absolute canvas coordinates). */
export type NightSummaryLayout = {
  cardX: number;
  cardW: number;
  cardTop: number;
  cardH: number;
  innerL: number;
  innerW: number;
  centerX: number;
  titleY: number;
  flavorY: number;
  dividerY: number;
  stats: { y: number; h: number; w: number; gap: number };
  spoilsY: number;
  rows: { y: number; h: number; gap: number; count: number };
  emptyY: number | null;
  soldY: number | null;
  structuresY: number | null;
  tips: { headerY: number; y: number; h: number; gap: number } | null;
  /** "Night report" link under the spoils; null until the scene reports counters. */
  reportRow: { y: number; h: number } | null;
  /** "Repair all" offer above Back to Town; null when there is nothing to repair. */
  repair: { y: number; w: number; h: number } | null;
  /** Back to Town. `y` is its top edge, like every other block here. */
  button: { y: number; w: number; h: number };
  hintY: number;
};

export function layoutNightLootSummary(
  summary: NightLootSummary,
  counts: {
    rows?: number;
    tips?: number;
    report?: boolean;
    repair?: boolean;
  } = {},
): NightSummaryLayout {
  const cardX = 16;
  const cardW = GAME.width - cardX * 2;
  const innerL = cardX + 22;
  const innerW = cardW - 44;
  const rowCount = counts.rows ?? summary.items.filter((i) => !i.sold).length;
  const tipCount = counts.tips ?? 0;
  let y = 50;
  const titleY = y;
  y += 40;
  const flavorY = y;
  y += 28;
  const dividerY = y;
  y += 16;
  const stats = { y, h: 74, w: (innerW - 16) / 3, gap: 8 };
  y += stats.h + 12;
  y += 4;
  const spoilsY = y;
  y += 22;
  const rows = { y, h: NIGHT_ROW_H, gap: ROW_GAP, count: rowCount };
  let emptyY: number | null = null;
  if (rowCount === 0) {
    emptyY = y;
    y += 56 + ROW_GAP;
  } else {
    y += rowCount * (NIGHT_ROW_H + ROW_GAP);
  }
  let soldY: number | null = null;
  if (summary.soldNote) {
    soldY = y;
    y += 26;
  }
  let structuresY: number | null = null;
  if (summary.structureNote) {
    structuresY = y;
    y += 26;
  }
  let tips: NightSummaryLayout["tips"] = null;
  if (tipCount > 0) {
    tips = { headerY: y + 4, y: y + 26, h: TIP_H, gap: ROW_GAP };
    y += 26 + tipCount * (TIP_H + ROW_GAP);
  }
  let reportRow: { y: number; h: number } | null = null;
  y += 8;
  if (counts.report) {
    y += 6;
    reportRow = { y, h: 44 };
    y += 44;
  }
  let repair: { y: number; w: number; h: number } | null = null;
  if (counts.repair) {
    y += 8;
    repair = { y, w: innerW, h: 52 };
    y += 52 + 16; // Clear air, so Back to Town cannot touch the plate.
  }
  const button = { y, w: innerW, h: 60 };
  y += 60 + 10;
  const hintY = y;
  y += 30;
  const cardH = y;
  const cardTop = Math.max(56, Math.round((GAME.height - cardH) / 2));
  const off = (v: number) => cardTop + v;
  return {
    cardX,
    cardW,
    cardTop,
    cardH,
    innerL,
    innerW,
    centerX: GAME.width / 2,
    titleY: off(titleY),
    flavorY: off(flavorY),
    dividerY: off(dividerY),
    stats: { ...stats, y: off(stats.y) },
    spoilsY: off(spoilsY),
    rows: { ...rows, y: off(rows.y) },
    emptyY: emptyY === null ? null : off(emptyY),
    soldY: soldY === null ? null : off(soldY),
    structuresY: structuresY === null ? null : off(structuresY),
    tips: tips ? { ...tips, headerY: off(tips.headerY), y: off(tips.y) } : null,
    reportRow: reportRow ? { ...reportRow, y: off(reportRow.y) } : null,
    repair: repair ? { ...repair, y: off(repair.y) } : null,
    button: { ...button, y: off(button.y) },
    hintY: off(hintY),
  };
}
