/**
 * The night report's Buffs board: top uptime, total buff time, peak stacks and
 * each buff's uptime and average stacks for the night.
 */
import type Phaser from "phaser";
import { DgKit } from "../gearPanel/dgPanelKit";
import { DG_THEME, hexToInt } from "../theme/dgTheme";
import type { NightReport, NightReportBuffs } from "../../gear/nightReportView";
import type { ReportPaintCtx } from "./nightReportColors";
import {
  reportBarRow,
  reportFooter,
  reportFrame,
  reportHeader,
  reportPanelHeader,
  reportTabBar,
} from "./nightReportChrome";
import {
  layoutNightReportBuffs,
  REPORT_TYPE as T,
  type NightReportBuffsLayout,
} from "./nightReportLayout";
import { reportMiniCells } from "./nightReportMeters";

/** Build the Buffs board on its own container. */
export function paintBuffs(
  scene: Phaser.Scene,
  report: NightReport,
  buffs: NightReportBuffs,
  ctx: ReportPaintCtx,
): Phaser.GameObjects.Container {
  const layer = scene.add.container(0, 0);
  const kit = new DgKit(scene, layer);
  const L = layoutNightReportBuffs(report);

  reportFrame(kit, L);
  reportHeader(kit, L, report, buffs.title, buffs.sub);
  reportTabBar(kit, L, "buffs", ctx);
  reportMiniCells(kit, L, L.kpis, buffs.kpis);
  uptimePanel(kit, L, buffs);
  reportFooter(kit, L, ctx);
  return layer;
}

/** The uptime table: label, draining uptime bar, uptime percent and avg stacks. */
function uptimePanel(
  kit: DgKit,
  L: NightReportBuffsLayout,
  buffs: NightReportBuffs,
): void {
  const panel = L.uptime;
  reportPanelHeader(kit, L, panel.y, panel.h, "Uptime by buff");
  const headY = panel.headY + 8;
  const uptimeX = L.innerL + L.innerW - 84;
  const avgX = L.innerL + L.innerW - 12;
  kit.label(L.innerL + 12, headY, "BUFF", {
    size: 8,
    bold: true,
    letterSpacing: 1,
    color: DG_THEME.textMuted,
    originY: 0.5,
  });
  kit.label(uptimeX, headY, "UPTIME", {
    size: 8,
    bold: true,
    letterSpacing: 1,
    color: DG_THEME.textMuted,
    originX: 1,
    originY: 0.5,
  });
  kit.label(avgX, headY, "AVG STACKS", {
    size: 8,
    bold: true,
    letterSpacing: 1,
    color: DG_THEME.textMuted,
    originX: 1,
    originY: 0.5,
  });
  if (buffs.rows.length === 0) {
    kit.label(
      L.innerL + 12,
      panel.rowsY + panel.rowH / 2,
      "No buffs recorded this night.",
      { size: T.row, color: DG_THEME.textMuted, originY: 0.5 },
    );
    return;
  }
  const trackX = L.innerL + 180;
  const trackW = L.innerW - 180 - 180;
  const marks = kit.scene.add.graphics();
  kit.root.add(marks);
  buffs.rows.forEach((row, i) => {
    const cy = panel.rowsY + i * panel.rowH + panel.rowH / 2;
    reportBarRow(marks, {
      cy,
      dotX: L.innerL + 12,
      trackX,
      trackW,
      pct: row.pct,
      color: hexToInt(DG_THEME.accentGoldBright),
    });
    kit
      .label(L.innerL + 22, cy, row.label, {
        size: T.row,
        color: DG_THEME.textPrimary,
        originY: 0.5,
      })
      .fit(row.label, 150);
    kit.label(uptimeX, cy, row.uptime, {
      size: T.row,
      color: DG_THEME.textPrimary,
      originX: 1,
      originY: 0.5,
    });
    kit.label(avgX, cy, row.average, {
      size: T.row,
      color: DG_THEME.textPrimary,
      originX: 1,
      originY: 0.5,
    });
  });
  if (panel.footY !== null) {
    // The layout sets the foot position only when the report has a note.
    const note = buffs.moreNote!;
    kit
      .label(L.innerL + 12, panel.footY, note, {
        size: T.foot,
        color: DG_THEME.textMuted,
        originY: 0.5,
      })
      .fit(note, L.innerW - 24);
  }
}
