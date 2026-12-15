/**
 * The night report's cover board: verdict plate, six KPI plates, significant
 * moments, the night ledger and the footer.
 */
import type Phaser from "phaser";
import { DgKit } from "../gearPanel/dgPanelKit";
import { DG_THEME } from "../theme/dgTheme";
import type {
  NightReport,
  NightReportMoment,
} from "../../gear/nightReportView";
import {
  LOST_TEXT,
  type ReportPaintCtx,
  TONE_COLOR,
} from "./nightReportColors";
import {
  reportFooter,
  reportFrame,
  reportHeader,
  reportPanelHeader,
  reportRows,
  reportTabBar,
} from "./nightReportChrome";
import {
  layoutNightReport,
  REPORT_TYPE as T,
  type NightReportLayout,
} from "./nightReportLayout";
import { drawMedallion } from "./nightLootSummaryDraw";

/** Build the cover board on its own container. */
export function paintOverview(
  scene: Phaser.Scene,
  report: NightReport,
  ctx: ReportPaintCtx,
): Phaser.GameObjects.Container {
  const layer = scene.add.container(0, 0);
  const kit = new DgKit(scene, layer);
  const L = layoutNightReport(report);

  reportFrame(kit, L);
  reportHeader(kit, L, report, report.title, report.sub);
  reportTabBar(kit, L, "overview", ctx);
  verdictPlate(kit, L, report);

  // Six KPI plates on the report's 3 x 2 grid.
  const kpiH = (L.kpis.h - L.kpis.gap) / 2;
  report.kpis.forEach((kpi, i) => {
    const x = L.innerL + (i % 3) * (L.kpis.w + L.kpis.gap);
    const y = L.kpis.y + Math.floor(i / 3) * (kpiH + L.kpis.gap);
    kit.box(x, y, L.kpis.w, kpiH, {
      fill: DG_THEME.bgSlot,
      stroke: DG_THEME.borderIron,
      radius: 6,
      frame: "dark",
    });
    kit
      .label(x + 12, y + 10, kpi.key, {
        size: T.kpiKey,
        bold: true,
        letterSpacing: 1,
        color: DG_THEME.accentGold,
        originY: 0.5,
      })
      .fit(kpi.key, L.kpis.w - 20);
    kit
      .text(x + 12, y + 24, kpi.value, {
        size: T.kpiValue,
        title: true,
        color: TONE_COLOR[kpi.tone],
      })
      .setStroke("#000000", 3);
    kit
      .label(x + 12, y + 50, kpi.sub, {
        size: T.kpiSub,
        color: DG_THEME.textSecondary,
        originY: 0.5,
      })
      .fit(kpi.sub, L.kpis.w - 16);
  });

  if (report.moments.length > 0) {
    momentsPanel(kit, L, report.moments);
  }

  // Night ledger.
  reportPanelHeader(kit, L, L.ledger.y, L.ledger.h, "Night ledger");
  reportRows(kit, L, L.ledger.y, report.ledger);

  if (L.noteY !== null) {
    kit.text(L.innerL, L.noteY, report.progressNote, {
      size: T.foot,
      color: DG_THEME.textMuted,
      wrap: L.innerW,
      lineSpacing: 2,
    });
  }

  reportFooter(kit, L, ctx);
  return layer;
}

function verdictPlate(
  kit: DgKit,
  L: NightReportLayout,
  report: NightReport,
): void {
  const v = report.verdict;
  kit.box(L.innerL, L.verdict.y, L.innerW, L.verdict.h, {
    fill: v.lost ? "#3B1218" : DG_THEME.bgSlot,
    fillAlpha: v.lost ? 0.55 : 1,
    frame: "dark",
  });
  drawMedallion(
    kit,
    L.innerL + 40,
    L.verdict.y + L.verdict.h / 2,
    v.lost ? "flame" : "shield",
    !v.lost,
  );
  const tx = L.innerL + 78;
  kit
    .text(tx, L.verdict.y + 14, v.title, {
      size: T.verdictTitle,
      title: true,
      color: v.lost ? LOST_TEXT : DG_THEME.textPrimary,
    })
    .setStroke("#000000", 3);
  kit.text(tx, L.verdict.y + 40, v.body, {
    size: T.verdictBody,
    color: DG_THEME.textSecondary,
    wrap: L.innerW - 96,
    lineSpacing: 2,
  });
}

/** The Overview's four "significant moments" cells. */
function momentsPanel(
  kit: DgKit,
  L: NightReportLayout,
  moments: readonly NightReportMoment[],
): void {
  // paintOverview builds `L` from the same report, so a non-empty moments list
  // means the layout built these cells.
  const p = L.moments!;
  reportPanelHeader(kit, L, p.y, p.h, "Significant moments");
  const w = (L.innerW - 24 - p.gap * 3) / 4;
  moments.slice(0, 4).forEach((moment, i) => {
    const x = L.innerL + 12 + i * (w + p.gap);
    kit
      .label(x, p.cellsY + 2, moment.key.toUpperCase(), {
        size: 8,
        bold: true,
        letterSpacing: 1,
        color: DG_THEME.textMuted,
      })
      .fit(moment.key.toUpperCase(), w);
    kit
      .text(x, p.cellsY + 16, moment.value, {
        size: 16,
        title: true,
        color: TONE_COLOR[moment.tone],
      })
      .setStroke("#000000", 3);
    kit
      .label(x, p.cellsY + 34, moment.sub, {
        size: 8,
        color: DG_THEME.textSecondary,
      })
      .fit(moment.sub, w);
  });
}
