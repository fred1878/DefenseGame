/**
 * The night report's two small data shapes: a strip of mini-KPI cells, and a
 * panel of label / track / value rows. The Spells and Field boards share both.
 */
import type { DgKit } from "../gearPanel/dgPanelKit";
import { DG_THEME, hexToInt } from "../theme/dgTheme";
import type {
  NightReportMeter,
  NightReportSpells,
} from "../../gear/nightReportView";
import { REPORT_FRAME, TONE_COLOR } from "./nightReportColors";
import { reportPanelHeader } from "./nightReportChrome";
import {
  REPORT_TYPE as T,
  type NightReportCellsPanelLayout,
  type NightReportHeaderLayout,
  type NightReportMeterPanelLayout,
} from "./nightReportLayout";

/** A strip of mini-KPI cells (Spells tab's casts and notables). */
export function reportMiniCells(
  kit: DgKit,
  L: NightReportHeaderLayout,
  panel: NightReportCellsPanelLayout,
  cells: NightReportSpells["kpis"],
): void {
  const count = cells.length;
  if (count === 0) return;
  const w = (L.innerW - 24 - panel.gap * (count - 1)) / count;
  cells.forEach((cell, i) => {
    const x = L.innerL + 12 + i * (w + panel.gap);
    kit.box(x, panel.cellsY, w, panel.cellH, {
      fill: DG_THEME.bgPanel,
      stroke: DG_THEME.borderIron,
      radius: 4,
      frame: REPORT_FRAME,
    });
    kit
      .label(x + 8, panel.cellsY + 8, cell.key.toUpperCase(), {
        size: 8,
        bold: true,
        letterSpacing: 1,
        color: DG_THEME.textMuted,
      })
      .fit(cell.key.toUpperCase(), w - 14);
    kit
      .text(x + 8, panel.cellsY + 19, cell.value, {
        size: 16,
        title: true,
        color: TONE_COLOR[cell.tone],
      })
      .setStroke("#000000", 3);
    kit
      .label(x + 8, panel.cellsY + panel.cellH - 7, cell.sub, {
        size: 8,
        color: DG_THEME.textSecondary,
        originY: 0.5,
      })
      .fit(cell.sub, w - 12);
  });
}

/** A panel of label / track / value rows. */
export function reportMeterBlock(
  kit: DgKit,
  L: NightReportHeaderLayout,
  panel: NightReportMeterPanelLayout,
  label: string,
  meter: NightReportMeter,
): void {
  reportPanelHeader(kit, L, panel.y, panel.h, label, meter.text);
  if (meter.rows.length === 0) {
    kit.label(L.innerL + 12, panel.rowsY + panel.rowH / 2, "None.", {
      size: T.row,
      color: DG_THEME.textMuted,
      originY: 0.5,
    });
    return;
  }
  const trackX = L.innerL + 132;
  const trackW = L.innerW - 132 - 84;
  const marks = kit.scene.add.graphics();
  kit.root.add(marks);
  meter.rows.forEach((row, i) => {
    const cy = panel.rowsY + i * panel.rowH + panel.rowH / 2;
    marks.fillStyle(hexToInt(TONE_COLOR[row.tone]), 1);
    marks.fillRect(L.innerL + 12, cy - 3, 6, 6);
    marks.fillStyle(0x1a1613, 1).fillRect(trackX, cy - 4, trackW, 8);
    const fillW = Math.round((trackW - 2) * Math.max(0, Math.min(1, row.pct)));
    if (fillW > 0) {
      marks.fillStyle(hexToInt(TONE_COLOR[row.tone]), 1);
      marks.fillRect(trackX + 1, cy - 3, fillW, 6);
    }
    kit
      .label(L.innerL + 22, cy, row.label, {
        size: T.row,
        color: DG_THEME.textPrimary,
        originY: 0.5,
      })
      .fit(row.label, 106);
    kit.label(L.innerL + L.innerW - 12, cy, row.value, {
      size: T.row,
      color: DG_THEME.textPrimary,
      originX: 1,
      originY: 0.5,
    });
  });
}
