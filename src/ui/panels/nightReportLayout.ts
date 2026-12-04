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
const REPORT_TAB_H = 38;
const REPORT_TAB_GAP = 8;
const KPI_H = 72;
const KPI_GAP = 7;
const PANEL_PAD = 10;
const PANEL_HEAD = 22;
const WALL_BAR_H = 26;
/**
 * The Damage board's tighter rows, panel gaps and mitigation cells: its body
 * is the taller of the two, and these are what keep it on a 1,200 px screen.
 */
const DAMAGE_ROW_H = 22;
const DAMAGE_PANEL_GAP = 8;
const MITIGATION_CELL_H = 30;
const MITIGATION_CELL_GAP = 8;

type NightReportTabsLayout = {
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
  /** Row pitch of this panel's sources. */
  rowH: number;
};

export type NightReportMitigationPanelLayout = {
  y: number;
  h: number;
  cellsY: number;
  cellH: number;
  gap: number;
};

export type NightReportDamageLayout = NightReportHeaderLayout & {
  dealt: NightReportSharePanelLayout;
  spells: NightReportSharePanelLayout;
  taken: NightReportSharePanelLayout;
  landed: NightReportSharePanelLayout;
  mitigation: NightReportMitigationPanelLayout;
  kills: NightReportSharePanelLayout;
};

/** Height of a panel holding a header plus `rows` label / value lines. */
function panelHeight(rows: number): number {
  return PANEL_PAD * 2 + PANEL_HEAD + rows * REPORT_ROW_H;
}

/** Header geometry above any board's body, in card-relative coordinates. */
type HeaderFrame = {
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
};

function headerFrame(report: NightReport): HeaderFrame {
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

/**
 * The framed card and footer under a board's body. A board-sized card centres
 * on the canvas (never above 28 px); `frame` instead borrows another board's
 * card top and takes its height as a floor, so switching tabs does not move
 * the header and only a taller body pushes the footer down. A body too tall for
 * the borrowed top shifts the card up, but never above 28 px.
 */
function cardLayout(
  f: HeaderFrame,
  bodyEndY: number,
  gapBeforeButton: number,
  frame?: { cardTop: number; cardH: number },
): { header: NightReportHeaderLayout; off: (v: number) => number } {
  const contentH = bodyEndY + gapBeforeButton + 52 + 8 + 24;
  const cardH = Math.max(contentH, frame?.cardH ?? 0);
  const cardTop = frame
    ? Math.max(28, Math.min(frame.cardTop, GAME.height - 28 - cardH))
    : Math.max(28, Math.round((GAME.height - cardH) / 2));
  const off = (v: number) => cardTop + v;
  // A borrowed frame pins the footer to its bottom edge, so both boards share
  // the same button and hint; a board-sized card keeps the button after its body.
  const buttonRelY = frame ? cardH - 24 - 8 - 52 : bodyEndY + gapBeforeButton;
  const hintRelY = buttonRelY + 52 + 8;
  return {
    off,
    header: {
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
      button: { y: off(buttonRelY), w: f.innerW, h: 52 },
      hintY: off(hintRelY),
    },
  };
}

type OverviewBodyLayout = {
  verdict: NightReportLayout["verdict"];
  kpis: NightReportLayout["kpis"];
  ledger: NightReportLayout["ledger"];
  wall: NightReportLayout["wall"];
  spoils: NightReportLayout["spoils"];
  noteY: number | null;
  bodyEndY: number;
};

/** The Overview body, in card-relative coordinates. */
function overviewBody(report: NightReport, f: HeaderFrame): OverviewBodyLayout {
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

  return { verdict, kpis, ledger, wall, spoils, noteY, bodyEndY: y };
}

/** Height a card needs for a body ending at `bodyEndY`. */
function cardContentHeight(bodyEndY: number, gapBeforeButton: number): number {
  return bodyEndY + gapBeforeButton + 52 + 8 + 24;
}

/**
 * The Overview's own card, sized to its body and centred on the canvas. The
 * Damage board borrows this top and height as a floor: on a typical night the
 * header, tabs and footer stay put when tabs switch, and only a taller Damage
 * body grows the card (and moves its footer) downwards. A body that would then
 * leave the screen shifts the whole card up instead.
 */
function overviewCard(
  f: HeaderFrame,
  report: NightReport,
): { cardTop: number; cardH: number } {
  const cardH = cardContentHeight(overviewBody(report, f).bodyEndY, 10);
  return {
    cardH,
    cardTop: Math.max(28, Math.round((GAME.height - cardH) / 2)),
  };
}

/** Pure layout of the Overview board (absolute canvas coordinates). */
export function layoutNightReport(report: NightReport): NightReportLayout {
  const f = headerFrame(report);
  const body = overviewBody(report, f);
  // Overview keeps its own body-sized card; Damage borrows it.
  const { header, off } = cardLayout(f, body.bodyEndY, 10);

  return {
    ...header,
    verdict: { ...body.verdict, y: off(body.verdict.y) },
    kpis: { ...body.kpis, y: off(body.kpis.y) },
    ledger: { ...body.ledger, y: off(body.ledger.y) },
    wall: { ...body.wall, y: off(body.wall.y) },
    spoils: { ...body.spoils, y: off(body.spoils.y) },
    noteY: body.noteY === null ? null : off(body.noteY),
  };
}

/** A Damage-tab panel: header, then a share bar, then its source rows. */
function sharePanel(y: number, rows: number): NightReportSharePanelLayout {
  const barY = y + PANEL_PAD + PANEL_HEAD + 2;
  const rowsY = barY + 10 + 8;
  return {
    y,
    barY,
    rowsY,
    rowH: DAMAGE_ROW_H,
    h: rowsY - y + rows * DAMAGE_ROW_H + PANEL_PAD,
  };
}

/** A Damage strip of four mini-KPI cells under one panel header. */
function mitigationPanel(y: number): NightReportMitigationPanelLayout {
  const cellsY = y + PANEL_PAD + PANEL_HEAD;
  return {
    y,
    cellsY,
    cellH: MITIGATION_CELL_H,
    gap: MITIGATION_CELL_GAP,
    h: cellsY - y + MITIGATION_CELL_H + PANEL_PAD,
  };
}

type DamageBodyLayout = {
  dealt: NightReportSharePanelLayout;
  spells: NightReportSharePanelLayout;
  taken: NightReportSharePanelLayout;
  landed: NightReportSharePanelLayout;
  mitigation: NightReportMitigationPanelLayout;
  kills: NightReportSharePanelLayout;
  bodyEndY: number;
};

/** The Damage body, in card-relative coordinates. */
function damageBody(report: NightReport, f: HeaderFrame): DamageBodyLayout {
  const damage = report.damage;

  let y = f.contentY + 2;
  const dealt = sharePanel(y, Math.max(1, damage?.dealt.rows.length ?? 0));
  y += dealt.h + DAMAGE_PANEL_GAP;
  const spells = sharePanel(y, Math.max(1, damage?.spells.rows.length ?? 0));
  y += spells.h + DAMAGE_PANEL_GAP;
  const taken = sharePanel(y, Math.max(1, damage?.taken.rows.length ?? 0));
  y += taken.h + DAMAGE_PANEL_GAP;
  const landed = sharePanel(y, Math.max(1, damage?.landed.rows.length ?? 0));
  y += landed.h + DAMAGE_PANEL_GAP;
  const mitigation = mitigationPanel(y);
  y += mitigation.h + DAMAGE_PANEL_GAP;
  const kills = sharePanel(y, Math.max(1, damage?.kills.rows.length ?? 0));

  return {
    dealt,
    spells,
    taken,
    landed,
    mitigation,
    kills,
    bodyEndY: kills.y + kills.h,
  };
}

/** Pure layout of the Damage board (absolute canvas coordinates). */
export function layoutNightReportDamage(
  report: NightReport,
): NightReportDamageLayout {
  const f = headerFrame(report);
  const body = damageBody(report, f);
  const { header, off } = cardLayout(
    f,
    body.bodyEndY,
    8,
    overviewCard(f, report),
  );
  const place = (panel: NightReportSharePanelLayout) => ({
    ...panel,
    y: off(panel.y),
    barY: off(panel.barY),
    rowsY: off(panel.rowsY),
  });

  return {
    ...header,
    dealt: place(body.dealt),
    spells: place(body.spells),
    taken: place(body.taken),
    landed: place(body.landed),
    mitigation: {
      ...body.mitigation,
      y: off(body.mitigation.y),
      cellsY: off(body.mitigation.cellsY),
    },
    kills: place(body.kills),
  };
}
