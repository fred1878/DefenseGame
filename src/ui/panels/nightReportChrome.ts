/**
 * The night report card's shared chrome: its ornate frame, header and seal,
 * board tabs, panel headers, label / value rows, wall bar and footer. All four
 * boards draw through these, so the screens stay one card.
 */
import type Phaser from "phaser";
import { fitText, type DgKit } from "../gearPanel/dgPanelKit";
import { DG_THEME, hexToInt } from "../theme/dgTheme";
import type { NightReport } from "../../gear/nightReportView";
import {
  LOST_TEXT,
  REPORT_FRAME,
  REPORT_TABS,
  type ReportPaintCtx,
  type ReportTab,
  TONE_COLOR,
} from "./nightReportColors";
import { wallBar } from "./nightLootSummaryDraw";
import {
  REPORT_ROW_H,
  REPORT_TYPE as T,
  type NightReportHeaderLayout,
} from "./nightReportLayout";

/** The ornate card every board sits on. */
export function reportFrame(kit: DgKit, L: NightReportHeaderLayout): void {
  kit.box(L.cardX, L.cardTop, L.cardW, L.cardH, {
    fill: DG_THEME.bgPanel,
    stroke: DG_THEME.accentGold,
    strokeWidth: 2,
    radius: 10,
    frame: "ornate",
  });
}

/** Kicker, board title, subline and the result seal. */
export function reportHeader(
  kit: DgKit,
  L: NightReportHeaderLayout,
  report: NightReport,
  title: string,
  sub: string,
): void {
  const won = report.won;
  const ink = won ? DG_THEME.accentGoldBright : LOST_TEXT;
  kit.label(L.innerL, L.kickerY, report.kicker.toUpperCase(), {
    size: T.kicker,
    bold: true,
    letterSpacing: 2,
    color: DG_THEME.accentGold,
  });
  const titleText = kit
    .text(L.innerL, L.titleY, title, {
      size: T.title,
      title: true,
      color: ink,
    })
    .setStroke("#000000", 4);
  kit.whenTitleFontReady(() => fitText(titleText, title, L.innerW - 148));
  kit.label(L.innerL, L.subY, sub, {
    size: T.sub,
    color: DG_THEME.textSecondary,
  });
  seal(kit, L, report.seal.label, won);
}

function seal(
  kit: DgKit,
  L: NightReportHeaderLayout,
  label: string,
  won: boolean,
): void {
  const s = L.seal;
  const color = won ? DG_THEME.accentGold : "#A9333C";
  const text = won ? DG_THEME.accentGoldBright : "#F0A0A4";
  kit.box(s.x, s.y, s.w, s.h, {
    fill: DG_THEME.bgSlot,
    stroke: color,
    strokeWidth: 2,
    radius: 6,
    frame: REPORT_FRAME,
  });
  kit.icon(s.x + 20, s.y + s.h / 2, won ? "shield" : "flame", 16, text);
  kit.label(s.x + 34, s.y + s.h / 2, label.toUpperCase(), {
    size: T.seal,
    bold: true,
    letterSpacing: 1,
    color: text,
    originY: 0.5,
  });
}

/** Overview / Damage / Spells / Field tabs; drawn on every board. */
export function reportTabBar(
  kit: DgKit,
  L: NightReportHeaderLayout,
  active: ReportTab,
  ctx: ReportPaintCtx,
): void {
  const tabs = L.tabs;
  if (!tabs) return;
  REPORT_TABS.forEach(([tab, label], i) => {
    const x = L.innerL + i * (tabs.w + tabs.gap);
    const on = tab === active;
    kit.box(x, tabs.y, tabs.w, tabs.h, {
      fill: on ? DG_THEME.bgPanel : DG_THEME.bgSlot,
      stroke: on ? DG_THEME.accentGoldBright : DG_THEME.borderIron,
      strokeWidth: on ? 2 : 1,
      radius: 6,
      frame: REPORT_FRAME,
    });
    if (on) {
      const g = kit.scene.add.graphics();
      g.fillStyle(hexToInt(DG_THEME.accentGoldBright), 1);
      g.fillRect(x + 10, tabs.y + tabs.h - 4, tabs.w - 20, 2);
      kit.root.add(g);
    }
    kit.label(x + tabs.w / 2, tabs.y + tabs.h / 2, label, {
      size: T.tab,
      bold: true,
      letterSpacing: 1.5,
      color: on ? DG_THEME.accentGoldBright : DG_THEME.textMuted,
      originX: 0.5,
      originY: 0.5,
    });
    const tap = kit.tap(x, tabs.y, tabs.w, tabs.h, () => {
      if (!on) ctx.showTab(tab);
    });
    tap.zone.setData("testid", `defense-report-tab-${tab}`);
  });
}

/** A panel's bordered plate, its gold label and an optional value. */
export function reportPanelHeader(
  kit: DgKit,
  L: NightReportHeaderLayout,
  y: number,
  h: number,
  label: string,
  value?: string,
  valueColor: string = DG_THEME.accentGoldBright,
): void {
  kit.box(L.innerL, y, L.innerW, h, {
    fill: DG_THEME.bgSlot,
    stroke: DG_THEME.borderIron,
    radius: 6,
    frame: REPORT_FRAME,
  });
  kit
    .label(L.innerL + 12, y + 12, label.toUpperCase(), {
      size: T.panelLabel,
      bold: true,
      letterSpacing: 1.5,
      color: DG_THEME.accentGold,
    })
    .fit(label.toUpperCase(), L.innerW - 160);
  if (value) {
    kit
      .text(L.innerL + L.innerW - 12, y + 7, value, {
        size: T.panelValue,
        title: true,
        color: valueColor,
        originX: 1,
      })
      .setStroke("#000000", 3);
  }
}

/** Label / value rows inside a panel whose header is already drawn. */
export function reportRows(
  kit: DgKit,
  L: NightReportHeaderLayout,
  panelY: number,
  lines: NightReport["ledger"],
): void {
  reportLineRows(kit, L, panelY + 8 + 20, lines);
}

/** Label / value lines starting at an absolute y (no panel header). */
export function reportLineRows(
  kit: DgKit,
  L: NightReportHeaderLayout,
  top: number,
  lines: NightReport["ledger"],
): void {
  const g = kit.scene.add.graphics();
  g.lineStyle(1, hexToInt("#2F2B1E"), 1);
  kit.root.add(g);
  lines.forEach((line, i) => {
    const y = top + i * REPORT_ROW_H;
    kit
      .label(L.innerL + 12, y + REPORT_ROW_H / 2, line.label, {
        size: T.row,
        color: DG_THEME.textSecondary,
        originY: 0.5,
      })
      .fit(line.label, L.innerW - 180);
    kit.text(L.innerL + L.innerW - 12, y + REPORT_ROW_H / 2, line.value, {
      size: T.row,
      color: TONE_COLOR[line.tone ?? "plain"],
      originX: 1,
      originY: 0.5,
    });
    if (i < lines.length - 1) {
      g.lineBetween(
        L.innerL + 12,
        y + REPORT_ROW_H,
        L.innerL + L.innerW - 12,
        y + REPORT_ROW_H,
      );
    }
  });
}

/** The muted "None." line a rows panel shows when it has nothing to list. */
export function reportNoneRow(
  kit: DgKit,
  L: NightReportHeaderLayout,
  rowsY: number,
  rowH: number,
): void {
  kit.label(L.innerL + 12, rowsY + rowH / 2, "None.", {
    size: T.row,
    color: DG_THEME.textMuted,
    originY: 0.5,
  });
}

/**
 * One bar row drawn into the caller's graphics: colour dot, dark track, then
 * its filled share. Both boards that show such rows pass their own geometry.
 */
export function reportBarRow(
  g: Phaser.GameObjects.Graphics,
  row: {
    cy: number;
    dotX: number;
    trackX: number;
    trackW: number;
    pct: number;
    color: number;
  },
): void {
  g.fillStyle(row.color, 1);
  g.fillRect(row.dotX, row.cy - 3, 6, 6);
  g.fillStyle(0x1a1613, 1).fillRect(row.trackX, row.cy - 4, row.trackW, 8);
  const fillW = Math.round(
    (row.trackW - 2) * Math.max(0, Math.min(1, row.pct)),
  );
  if (fillW > 0) {
    g.fillStyle(row.color, 1);
    g.fillRect(row.trackX + 1, row.cy - 3, fillW, 6);
  }
}

/** The wall's fill bar: the share of the wall left standing. */
export function reportWallBar(
  kit: DgKit,
  L: NightReportHeaderLayout,
  y: number,
  ratio: number,
  fill: number,
): void {
  wallBar(kit, L.innerL + 12, y, L.innerW - 24, ratio, fill);
}

/** Back to the night-end card: the card's inset plate, not a second primary. */
export function reportFooter(
  kit: DgKit,
  L: NightReportHeaderLayout,
  ctx: ReportPaintCtx,
): void {
  kit.box(L.innerL, L.button.y, L.button.w, L.button.h, {
    fill: "#151110",
    fillAlpha: 0.6,
    frame: REPORT_FRAME,
  });
  kit.label(L.centerX, L.button.y + L.button.h / 2, "Back to summary", {
    size: T.button,
    bold: true,
    letterSpacing: 1,
    color: DG_THEME.accentGold,
    originX: 0.5,
    originY: 0.5,
  });
  const back = kit.tap(L.innerL, L.button.y, L.button.w, L.button.h, () =>
    ctx.close(),
  );
  back.zone.setData("testid", "defense-report-close");
}
