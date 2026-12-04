/**
 * The report screen's type scale and its pure layout, taken from the restyled
 * mockup (`mockups/night-stats`): one gold tracked label, one pixel title,
 * 22 px numbers and 12 px rows on the dark nine-slice plates.
 */
import { GAME } from "../../config";
import type { NightReport } from "../../gear/nightReportView";

/** Type scale of the report, matching the night-end card's own scale. */
export const REPORT_TYPE = {
  kicker: 10,
  title: 28,
  sub: 11,
  seal: 10,
  verdictTitle: 20,
  verdictBody: 12,
  kpiKey: 10,
  kpiValue: 22,
  kpiSub: 11,
  panelLabel: 10,
  panelValue: 22,
  row: 12,
  foot: 11,
  button: 14,
  hint: 11,
} as const;

/** Row height of a label / value line (and of the report's link on the card). */
export const REPORT_ROW_H = 26;
/** Height of one spoil row. */
export const REPORT_SPOIL_H = 44;
const KPI_H = 72;
const KPI_GAP = 7;
const PANEL_PAD = 10;
const PANEL_HEAD = 22;
const WALL_BAR_H = 26;

export type NightReportLayout = {
  cardX: number;
  cardW: number;
  cardTop: number;
  cardH: number;
  innerL: number;
  innerW: number;
  centerX: number;
  kickerY: number;
  titleY: number;
  subY: number;
  seal: { x: number; y: number; w: number; h: number };
  verdict: { y: number; h: number };
  kpis: { y: number; w: number; h: number; gap: number };
  ledger: { y: number; h: number };
  wall: { y: number; h: number };
  spoils: { y: number; h: number };
  noteY: number | null;
  button: { y: number; w: number; h: number };
  hintY: number;
};

/** Height of a panel holding a header plus `rows` label / value lines. */
function panelHeight(rows: number): number {
  return PANEL_PAD * 2 + PANEL_HEAD + rows * REPORT_ROW_H;
}

/** Pure layout of the report card (absolute canvas coordinates). */
export function layoutNightReport(report: NightReport): NightReportLayout {
  const cardX = 16;
  const cardW = GAME.width - cardX * 2;
  const innerL = cardX + 22;
  const innerW = cardW - 44;
  let y = 34;
  const kickerY = y;
  y += 18;
  const titleY = y;
  y += 34;
  const subY = y;
  y += 22;

  const verdict = { y: y + 2, h: 78 };
  y = verdict.y + verdict.h + 14;

  const kpis = {
    y,
    w: (innerW - KPI_GAP * 2) / 3,
    h: KPI_H * 2 + KPI_GAP,
    gap: KPI_GAP,
  };
  y += kpis.h + 14;

  const ledger = { y, h: panelHeight(report.ledger.length) };
  y += ledger.h + 10;

  const wallLines = report.wall.lines.length;
  const wall = {
    y,
    h:
      panelHeight(wallLines) +
      WALL_BAR_H +
      (report.wall.note === null ? 0 : 20),
  };
  y += wall.h + 10;

  const spoils = {
    y,
    h:
      PANEL_PAD * 2 +
      PANEL_HEAD +
      Math.max(1, report.spoils.length) * REPORT_SPOIL_H +
      18,
  };
  y += spoils.h + 10;

  const noteY = report.progressNote ? y + 2 : null;
  if (noteY !== null) y = noteY + 48;

  const button = { y: y + 10, w: innerW, h: 52 };
  y = button.y + button.h + 8;
  const hintY = y;
  const cardH = hintY + 24;
  const cardTop = Math.max(28, Math.round((GAME.height - cardH) / 2));
  const off = (v: number) => cardTop + v;

  return {
    cardX,
    cardW,
    cardTop,
    cardH,
    innerL,
    innerW,
    centerX: GAME.width / 2,
    kickerY: off(kickerY),
    titleY: off(titleY),
    subY: off(subY),
    seal: {
      x: cardX + cardW - 22 - 128,
      y: off(kickerY) - 10,
      w: 128,
      h: 38,
    },
    verdict: { ...verdict, y: off(verdict.y) },
    kpis: { ...kpis, y: off(kpis.y) },
    ledger: { ...ledger, y: off(ledger.y) },
    wall: { ...wall, y: off(wall.y) },
    spoils: { ...spoils, y: off(spoils.y) },
    noteY: noteY === null ? null : off(noteY),
    button: { ...button, y: off(button.y) },
    hintY: off(hintY),
  };
}
