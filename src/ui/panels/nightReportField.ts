/**
 * The night report's Field board: damage from and to buildings, enemies slain,
 * the wall bar and the breach log.
 */
import type Phaser from "phaser";
import { DgKit } from "../gearPanel/dgPanelKit";
import { DG_THEME } from "../theme/dgTheme";
import type { NightReport, NightReportField } from "../../gear/nightReportView";
import type { ReportPaintCtx } from "./nightReportColors";
import {
  reportFooter,
  reportFrame,
  reportHeader,
  reportLineRows,
  reportPanelHeader,
  reportTabBar,
  reportWallBar,
} from "./nightReportChrome";
import {
  layoutNightReportField,
  REPORT_TYPE as T,
  type NightReportFieldLayout,
} from "./nightReportLayout";
import { reportMeterBlock } from "./nightReportMeters";

/** Build the Field board on its own container. */
export function paintField(
  scene: Phaser.Scene,
  report: NightReport,
  field: NightReportField,
  ctx: ReportPaintCtx,
): Phaser.GameObjects.Container {
  const layer = scene.add.container(0, 0);
  const kit = new DgKit(scene, layer);
  const L = layoutNightReportField(report);

  reportFrame(kit, L);
  reportHeader(kit, L, report, field.title, field.sub);
  reportTabBar(kit, L, "field", ctx);

  reportMeterBlock(kit, L, L.dealt, "Damage from buildings", field.dealt);
  reportMeterBlock(kit, L, L.taken, "Damage to buildings", field.taken);
  reportMeterBlock(kit, L, L.slain, "Enemies slain", field.slain);

  reportPanelHeader(kit, L, L.wall.y, L.wall.h, "The wall", field.wall.value);
  reportWallBar(kit, L, L.wall.barY, field.wall.ratio, field.wall.fill);
  reportLineRows(kit, L, L.wall.rowsY, field.wall.lines);

  reportPanelHeader(kit, L, L.log.y, L.log.h, "Breach log");
  breachLog(kit, L, field.log);

  reportFooter(kit, L, ctx);
  return layer;
}

/** The Field tab's breach log, one dated line per event. */
function breachLog(
  kit: DgKit,
  L: NightReportFieldLayout,
  log: NightReportField["log"],
): void {
  if (log.length === 0) {
    kit.label(
      L.innerL + 12,
      L.log.rowsY + L.log.rowH / 2,
      "No breaches or walls lost this night.",
      { size: T.row, color: DG_THEME.textMuted, originY: 0.5 },
    );
    return;
  }
  log.forEach((entry, i) => {
    const cy = L.log.rowsY + i * L.log.rowH + L.log.rowH / 2;
    kit.label(L.innerL + 12, cy, entry.at, {
      size: 9,
      bold: true,
      color: DG_THEME.accentGold,
      originY: 0.5,
    });
    kit
      .label(L.innerL + 52, cy, entry.text, {
        size: 10,
        color: DG_THEME.textSecondary,
        originY: 0.5,
      })
      .fit(entry.text, L.innerW - 64);
  });
}
