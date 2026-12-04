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
export const REPORT_ROW_H = 24;
/** Height of one spoil row. */
export const REPORT_SPOIL_H = 42;
/** Height of the Overview / Damage tab bar. */
export const REPORT_TAB_H = 38;
const REPORT_TAB_GAP = 8;
const KPI_H = 72;
const KPI_GAP = 7;
const PANEL_PAD = 10;
const PANEL_HEAD = 22;
const WALL_BAR_H = 26;

export type NightReportTabsLayout = {
  y: number;
  h: number;
  gap: number;
  w: number;
};

/** What every report board shares: the framed card, header, tabs and footer. */
export type NightReportHeaderLayout = {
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
  tabs: NightReportTabsLayout | null;
  button: { y: number; w: number; h: number };
  hintY: number;
};

export type NightReportLayout = NightReportHeaderLayout & {
  verdict: { y: number; h: number };
  kpis: { y: number; w: number; h: number; gap: number };
  ledger: { y: number; h: number };
  wall: { y: number; h: number };
  spoils: { y: number; h: number };
  noteY: number | null;
};

/** One Damage-tab panel: its plate, share bar and row block. */
export type NightReportSharePanelLayout = {
  y: number;
  h: number;
  barY: number;
  rowsY: number;
};

export type NightReportDamageLayout = NightReportHeaderLayout & {
  dealt: NightReportSharePanelLayout;
  taken: NightReportSharePanelLayout;
  kills: NightReportSharePanelLayout;
};

/** Height of a panel holding a header plus `rows` label / value lines. */
function panelHeight(rows: number): number {
  return PANEL_PAD * 2 + PANEL_HEAD + rows * REPORT_ROW_H;
}

/** Header geometry above any board's body, in card-relative coordinates. */
function headerFrame(report: NightReport): {
  cardX: number;
  cardW: number;
  innerL: number;
  innerW: number;
  centerX: number;
  kickerY: number;
  titleY: number;
  subY: number;
  tabs: NightReportTabsLayout | null;
  contentY: number;
} {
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
  y += 20;
  let tabs: NightReportTabsLayout | null = null;
  if (report.damage) {
    tabs = {
      y: y + 4,
      h: REPORT_TAB_H,
      gap: REPORT_TAB_GAP,
      w: (innerW - REPORT_TAB_GAP) / 2,
    };
    y = tabs.y + tabs.h + 10;
  }
  return {
    cardX,
    cardW,
    innerL,
    innerW,
    centerX: GAME.width / 2,
    kickerY,
    titleY,
    subY,
    tabs,
    contentY: y,
  };
}

/** Offset every card-relative header value once the card's top is known. */
function placeHeader(
  f: ReturnType<typeof headerFrame>,
  cardTop: number,
  cardH: number,
  button: { y: number; w: number; h: number },
  hintY: number,
): NightReportHeaderLayout {
  const off = (v: number) => cardTop + v;
  return {
    cardX: f.cardX,
    cardW: f.cardW,
    cardTop,
    cardH,
    innerL: f.innerL,
    innerW: f.innerW,
    centerX: f.centerX,
    kickerY: off(f.kickerY),
    titleY: off(f.titleY),
    subY: off(f.subY),
    seal: {
      x: f.cardX + f.cardW - 22 - 128,
      y: off(f.kickerY) - 10,
      w: 128,
      h: 38,
    },
    tabs: f.tabs ? { ...f.tabs, y: off(f.tabs.y) } : null,
    button: { ...button, y: off(button.y) },
    hintY: off(hintY),
  };
}

/** Pure layout of the Overview board (absolute canvas coordinates). */
export function layoutNightReport(report: NightReport): NightReportLayout {
  const f = headerFrame(report);
  let y = f.contentY;

  const verdict = { y: y + 2, h: 78 };
  y = verdict.y + verdict.h + 14;

  const kpis = {
    y,
    w: (f.innerW - KPI_GAP * 2) / 3,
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

  const button = { y: y + 10, w: f.innerW, h: 52 };
  y = button.y + button.h + 8;
  const hintY = y;
  const cardH = hintY + 24;
  const cardTop = Math.max(28, Math.round((GAME.height - cardH) / 2));
  const off = (v: number) => cardTop + v;
  const header = placeHeader(f, cardTop, cardH, button, hintY);

  return {
    ...header,
    verdict: { ...verdict, y: off(verdict.y) },
    kpis: { ...kpis, y: off(kpis.y) },
    ledger: { ...ledger, y: off(ledger.y) },
    wall: { ...wall, y: off(wall.y) },
    spoils: { ...spoils, y: off(spoils.y) },
    noteY: noteY === null ? null : off(noteY),
  };
}

/** A Damage-tab panel: header, then a share bar, then its source rows. */
function sharePanel(y: number, rows: number): NightReportSharePanelLayout {
  const barY = y + PANEL_PAD + PANEL_HEAD + 2;
  const rowsY = barY + 10 + 8;
  return {
    y,
    h: rowsY - y + Math.max(1, rows) * REPORT_ROW_H + PANEL_PAD,
    barY,
    rowsY,
  };
}

/** Pure layout of the Damage board (absolute canvas coordinates). */
export function layoutNightReportDamage(
  report: NightReport,
): NightReportDamageLayout {
  const f = headerFrame(report);
  const damage = report.damage;
  const rows = (n: number) => Math.max(1, n);

  let y = f.contentY + 2;
  const dealt = sharePanel(y, rows(damage?.dealt.rows.length ?? 0));
  y += dealt.h + 10;
  const taken = sharePanel(y, rows(damage?.taken.rows.length ?? 0));
  y += taken.h + 10;
  const kills = sharePanel(y, rows(damage?.kills.rows.length ?? 0));
  y += kills.h + 8;

  const button = { y, w: f.innerW, h: 52 };
  y = button.y + button.h + 8;
  const hintY = y;
  const cardH = hintY + 24;
  const cardTop = Math.max(28, Math.round((GAME.height - cardH) / 2));
  const off = (v: number) => cardTop + v;
  const header = placeHeader(f, cardTop, cardH, button, hintY);

  return {
    ...header,
    dealt: {
      ...dealt,
      y: off(dealt.y),
      barY: off(dealt.barY),
      rowsY: off(dealt.rowsY),
    },
    taken: {
      ...taken,
      y: off(taken.y),
      barY: off(taken.barY),
      rowsY: off(taken.rowsY),
    },
    kills: {
      ...kills,
      y: off(kills.y),
      barY: off(kills.barY),
      rowsY: off(kills.rowsY),
    },
  };
}
