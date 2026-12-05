/**
 * The report screen's type scale and its pure layout, taken from the restyled
 * mockup (`mockups/night-stats`): one gold tracked label, one pixel title,
 * compact numbers and 12 px rows on the dark nine-slice plates. Every board
 * (Overview, Damage, Spells, Field) shares the Overview's frame.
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
  kpiValue: 20,
  kpiSub: 10,
  panelLabel: 10,
  panelValue: 22,
  row: 12,
  foot: 11,
  button: 14,
  hint: 11,
} as const;

/** Row height of a label / value line (and of the report's link on the card). */
export const REPORT_ROW_H = 22;
/** Height of one spoil row. */
export const REPORT_SPOIL_H = 32;
/** Height of the report's tab bar. */
const REPORT_TAB_H = 34;
const REPORT_TAB_GAP = 6;
const KPI_H = 62;
const KPI_GAP = 6;
const PANEL_PAD = 8;
const PANEL_HEAD = 20;
const WALL_BAR_H = 20;
const SECTION_GAP = 8;
const SHAPE_BARS_H = 42;
const SHAPE_FOOT_H = 16;
const MOMENT_CELL_H = 42;
const MINI_CELL_H = 48;
const TABLE_HEAD_H = 18;
const TABLE_FOOT_H = 16;
const LOG_ROW_H = 28;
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

/** The Overview's per-wave bars. */
export type NightReportShapeLayout = {
  y: number;
  h: number;
  barsY: number;
  barsH: number;
  footY: number;
};

/** The Overview's four moment cells. */
export type NightReportMomentsLayout = {
  y: number;
  h: number;
  cellsY: number;
  cellH: number;
  gap: number;
};

export type NightReportLayout = NightReportHeaderLayout & {
  verdict: { y: number; h: number };
  kpis: { y: number; w: number; h: number; gap: number };
  shape: NightReportShapeLayout | null;
  moments: NightReportMomentsLayout | null;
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

/** A strip of mini-KPI cells (three or four across). */
export type NightReportCellsPanelLayout = {
  y: number;
  h: number;
  cellsY: number;
  cellH: number;
  gap: number;
};

/** A panel holding a header and label / value rows, with an optional foot. */
export type NightReportRowsPanelLayout = {
  y: number;
  h: number;
  rowsY: number;
  rowH: number;
  footY: number | null;
};

/** A panel of label / track / value rows. */
export type NightReportMeterPanelLayout = {
  y: number;
  h: number;
  rowsY: number;
  rowH: number;
};

/** The Spells tab's table: a column head, rows and an optional foot. */
export type NightReportTableLayout = {
  y: number;
  h: number;
  headY: number;
  rowsY: number;
  rowH: number;
  footY: number | null;
};

export type NightReportSpellsLayout = NightReportHeaderLayout & {
  kpis: NightReportCellsPanelLayout;
  table: NightReportTableLayout;
  notable: NightReportCellsPanelLayout;
  allies: NightReportRowsPanelLayout;
  discipline: NightReportMeterPanelLayout;
  upkeep: NightReportMeterPanelLayout;
};

export type NightReportFieldLayout = NightReportHeaderLayout & {
  dealt: NightReportMeterPanelLayout;
  taken: NightReportMeterPanelLayout;
  slain: NightReportMeterPanelLayout;
  wall: { y: number; h: number; barY: number; rowsY: number; rowH: number };
  log: { y: number; h: number; rowsY: number; rowH: number };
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

/** Tabs the report draws: every board once the night has telemetry. */
const TAB_COUNT = 4;

function headerFrame(report: NightReport): HeaderFrame {
  const cardX = 16;
  const cardW = GAME.width - cardX * 2;
  const innerL = cardX + 22;
  const innerW = cardW - 44;
  let y = 30;
  const kickerY = y;
  y += 16;
  const titleY = y;
  y += 32;
  const subY = y;
  y += 18;
  let tabs: NightReportTabsLayout | null = null;
  if (report.damage) {
    tabs = {
      y,
      h: REPORT_TAB_H,
      gap: REPORT_TAB_GAP,
      w: (innerW - REPORT_TAB_GAP * (TAB_COUNT - 1)) / TAB_COUNT,
    };
    y = tabs.y + tabs.h + SECTION_GAP;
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
  shape: NightReportShapeLayout | null;
  moments: NightReportMomentsLayout | null;
  ledger: NightReportLayout["ledger"];
  wall: NightReportLayout["wall"];
  spoils: NightReportLayout["spoils"];
  noteY: number | null;
  bodyEndY: number;
};

/** A panel's header block: the first content row starts below it. */
function panelContentY(y: number): number {
  return y + PANEL_PAD + PANEL_HEAD;
}

/** The Overview body, in card-relative coordinates. */
function overviewBody(report: NightReport, f: HeaderFrame): OverviewBodyLayout {
  let y = f.contentY;

  const verdict = { y: y + 2, h: 66 };
  y = verdict.y + verdict.h + SECTION_GAP;

  const kpis = {
    y,
    w: (f.innerW - KPI_GAP * 2) / 3,
    h: KPI_H * 2 + KPI_GAP,
    gap: KPI_GAP,
  };
  y += kpis.h + SECTION_GAP;

  let shape: NightReportShapeLayout | null = null;
  if (report.shape) {
    const h = PANEL_PAD * 2 + PANEL_HEAD + SHAPE_BARS_H + SHAPE_FOOT_H;
    shape = {
      y,
      h,
      barsY: panelContentY(y),
      barsH: SHAPE_BARS_H,
      footY: y + h - PANEL_PAD - 2,
    };
    y += h + SECTION_GAP;
  }

  let moments: NightReportMomentsLayout | null = null;
  if (report.moments.length > 0) {
    const h = PANEL_PAD * 2 + PANEL_HEAD + MOMENT_CELL_H;
    moments = {
      y,
      h,
      cellsY: panelContentY(y),
      cellH: MOMENT_CELL_H,
      gap: 6,
    };
    y += h + SECTION_GAP;
  }

  const ledger = { y, h: panelHeight(report.ledger.length) };
  y += ledger.h + SECTION_GAP;

  const wallLines = report.wall.lines.length;
  const wall = {
    y,
    h:
      panelHeight(wallLines) +
      WALL_BAR_H +
      (report.wall.note === null ? 0 : 14),
  };
  y += wall.h + SECTION_GAP;

  const spoils = {
    y,
    h:
      PANEL_PAD * 2 +
      PANEL_HEAD +
      Math.max(1, report.spoils.length) * REPORT_SPOIL_H +
      16,
  };
  y += spoils.h + SECTION_GAP;

  const noteY = report.progressNote ? y + 2 : null;
  if (noteY !== null) y = noteY + 34;

  return {
    verdict,
    kpis,
    shape,
    moments,
    ledger,
    wall,
    spoils,
    noteY,
    bodyEndY: y,
  };
}

/** Height a card needs for a body ending at `bodyEndY`. */
function cardContentHeight(bodyEndY: number, gapBeforeButton: number): number {
  return bodyEndY + gapBeforeButton + 52 + 8 + 24;
}

/**
 * The Overview's own card, sized to its body and centred on the canvas. Every
 * other board borrows this top and height as a floor: the header, tabs and
 * footer stay put when tabs switch, and only a taller body grows the card (and
 * moves its footer) downwards. A body that would then leave the screen shifts
 * the whole card up instead.
 */
function overviewCard(
  f: HeaderFrame,
  report: NightReport,
): { cardTop: number; cardH: number } {
  const cardH = cardContentHeight(overviewBody(report, f).bodyEndY, 8);
  return {
    cardH,
    cardTop: Math.max(28, Math.round((GAME.height - cardH) / 2)),
  };
}

/** Pure layout of the Overview board (absolute canvas coordinates). */
export function layoutNightReport(report: NightReport): NightReportLayout {
  const f = headerFrame(report);
  const body = overviewBody(report, f);
  // Overview keeps its own body-sized card; the other boards borrow it.
  const { header, off } = cardLayout(f, body.bodyEndY, 8);

  return {
    ...header,
    verdict: { ...body.verdict, y: off(body.verdict.y) },
    kpis: { ...body.kpis, y: off(body.kpis.y) },
    shape: body.shape
      ? {
          ...body.shape,
          y: off(body.shape.y),
          barsY: off(body.shape.barsY),
          footY: off(body.shape.footY),
        }
      : null,
    moments: body.moments
      ? {
          ...body.moments,
          y: off(body.moments.y),
          cellsY: off(body.moments.cellsY),
        }
      : null,
    ledger: { ...body.ledger, y: off(body.ledger.y) },
    wall: { ...body.wall, y: off(body.wall.y) },
    spoils: { ...body.spoils, y: off(body.spoils.y) },
    noteY: body.noteY === null ? null : off(body.noteY),
  };
}

/** A Damage-tab panel: header, then a share bar, then its source rows. */
function sharePanel(y: number, rows: number): NightReportSharePanelLayout {
  const barY = panelContentY(y) + 2;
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
  const cellsY = panelContentY(y);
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

/** A four-across strip of mini-KPI cells. */
function cellsPanel(y: number, gap = 6): NightReportCellsPanelLayout {
  return {
    y,
    h: PANEL_PAD * 2 + MINI_CELL_H,
    cellsY: y + PANEL_PAD,
    cellH: MINI_CELL_H,
    gap,
  };
}

/** A panel of label / value rows with a foot line. */
function rowsPanel(
  y: number,
  rows: number,
  foot: boolean,
): NightReportRowsPanelLayout {
  const rowsY = panelContentY(y);
  const h =
    rowsY - y + rows * REPORT_ROW_H + (foot ? TABLE_FOOT_H : 0) + PANEL_PAD;
  return {
    y,
    h,
    rowsY,
    rowH: REPORT_ROW_H,
    footY: foot ? y + h - PANEL_PAD - 2 : null,
  };
}

/** A panel of label / track / value rows (one row reserved for "None."). */
function meterPanel(y: number, rows: number): NightReportMeterPanelLayout {
  const rowsY = panelContentY(y);
  return {
    y,
    h: rowsY - y + Math.max(1, rows) * REPORT_ROW_H + PANEL_PAD,
    rowsY,
    rowH: REPORT_ROW_H,
  };
}

type SpellsBodyLayout = Omit<
  NightReportSpellsLayout,
  keyof NightReportHeaderLayout
>;

/** The Spells body, in card-relative coordinates. */
function spellsBody(report: NightReport, f: HeaderFrame): SpellsBodyLayout {
  const spells = report.spells;
  let y = f.contentY + 2;

  const kpis = cellsPanel(y);
  y += kpis.h + SECTION_GAP;

  const tableRows = spells?.rows.length ?? 0;
  const tableHeadY = panelContentY(y);
  const rowsY = tableHeadY + TABLE_HEAD_H;
  const footY =
    spells?.moreNote === null || spells?.moreNote === undefined
      ? null
      : rowsY + tableRows * REPORT_ROW_H + 2;
  const table: NightReportTableLayout = {
    y,
    h:
      PANEL_PAD * 2 +
      PANEL_HEAD +
      TABLE_HEAD_H +
      // An empty table still holds the "No casts" line.
      Math.max(1, tableRows) * REPORT_ROW_H +
      (footY === null ? 0 : TABLE_FOOT_H),
    headY: tableHeadY,
    rowsY,
    rowH: REPORT_ROW_H,
    footY,
  };
  y += table.h + SECTION_GAP;

  const notable = cellsPanel(y);
  y += notable.h + SECTION_GAP;

  const allies = rowsPanel(y, spells?.allies.lines.length ?? 0, true);
  y += allies.h + SECTION_GAP;

  const discipline = meterPanel(y, spells?.discipline.rows.length ?? 0);
  y += discipline.h + SECTION_GAP;

  const upkeep = meterPanel(y, spells?.upkeep.rows.length ?? 0);

  return { kpis, table, notable, allies, discipline, upkeep };
}

/** Pure layout of the Spells board (absolute canvas coordinates). */
export function layoutNightReportSpells(
  report: NightReport,
): NightReportSpellsLayout {
  const f = headerFrame(report);
  const body = spellsBody(report, f);
  const { header, off } = cardLayout(
    f,
    body.upkeep.y + body.upkeep.h,
    8,
    overviewCard(f, report),
  );
  const place = <T extends { y: number }>(panel: T): T => ({
    ...panel,
    y: off(panel.y),
  });
  return {
    ...header,
    kpis: { ...place(body.kpis), cellsY: off(body.kpis.cellsY) },
    table: {
      ...place(body.table),
      headY: off(body.table.headY),
      rowsY: off(body.table.rowsY),
      footY: body.table.footY === null ? null : off(body.table.footY),
    },
    notable: { ...place(body.notable), cellsY: off(body.notable.cellsY) },
    allies: {
      ...place(body.allies),
      rowsY: off(body.allies.rowsY),
      footY: body.allies.footY === null ? null : off(body.allies.footY),
    },
    discipline: {
      ...place(body.discipline),
      rowsY: off(body.discipline.rowsY),
    },
    upkeep: { ...place(body.upkeep), rowsY: off(body.upkeep.rowsY) },
  };
}

type FieldBodyLayout = Omit<
  NightReportFieldLayout,
  keyof NightReportHeaderLayout
>;

/** The Field body, in card-relative coordinates. */
function fieldBody(report: NightReport, f: HeaderFrame): FieldBodyLayout {
  const field = report.field;
  let y = f.contentY + 2;

  const dealt = meterPanel(y, field?.dealt.rows.length ?? 0);
  y += dealt.h + SECTION_GAP;
  const taken = meterPanel(y, field?.taken.rows.length ?? 0);
  y += taken.h + SECTION_GAP;
  const slain = meterPanel(y, field?.slain.rows.length ?? 0);
  y += slain.h + SECTION_GAP;

  const wallRowsY = panelContentY(y);
  const wallLines = field?.wall.lines.length ?? 0;
  const wallBarY = wallRowsY + wallLines * REPORT_ROW_H + 4;
  const wall = {
    y,
    h:
      panelContentY(y) -
      y +
      wallLines * REPORT_ROW_H +
      4 +
      WALL_BAR_H +
      PANEL_PAD,
    barY: wallBarY,
    rowsY: wallRowsY,
    rowH: REPORT_ROW_H,
  };
  y += wall.h + SECTION_GAP;

  const logRowsY = panelContentY(y);
  const logRows = Math.max(1, field?.log.length ?? 0);
  const log = {
    y,
    h: logRowsY - y + logRows * LOG_ROW_H + PANEL_PAD,
    rowsY: logRowsY,
    rowH: LOG_ROW_H,
  };

  return { dealt, taken, slain, wall, log };
}

/** Pure layout of the Field board (absolute canvas coordinates). */
export function layoutNightReportField(
  report: NightReport,
): NightReportFieldLayout {
  const f = headerFrame(report);
  const body = fieldBody(report, f);
  const { header, off } = cardLayout(
    f,
    body.log.y + body.log.h,
    8,
    overviewCard(f, report),
  );
  return {
    ...header,
    dealt: {
      ...body.dealt,
      y: off(body.dealt.y),
      rowsY: off(body.dealt.rowsY),
    },
    taken: {
      ...body.taken,
      y: off(body.taken.y),
      rowsY: off(body.taken.rowsY),
    },
    slain: {
      ...body.slain,
      y: off(body.slain.y),
      rowsY: off(body.slain.rowsY),
    },
    wall: {
      ...body.wall,
      y: off(body.wall.y),
      barY: off(body.wall.barY),
      rowsY: off(body.wall.rowsY),
    },
    log: { ...body.log, y: off(body.log.y), rowsY: off(body.log.rowsY) },
  };
}
