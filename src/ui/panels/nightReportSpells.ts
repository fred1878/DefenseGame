/**
 * The night report's Spells board: casts and notables, the every-spell table,
 * allies raised, cast discipline and utility upkeep.
 */
import type Phaser from "phaser";
import { DgKit } from "../gearPanel/dgPanelKit";
import { DG_THEME, hexToInt } from "../theme/dgTheme";
import type {
  NightReport,
  NightReportSpells,
} from "../../gear/nightReportView";
import { SHARE_COLOR, type ReportPaintCtx } from "./nightReportColors";
import {
  reportFooter,
  reportFrame,
  reportHeader,
  reportPanelHeader,
  reportRows,
  reportTabBar,
} from "./nightReportChrome";
import {
  layoutNightReportSpells,
  REPORT_TYPE as T,
  type NightReportSpellsLayout,
  type NightReportTableLayout,
} from "./nightReportLayout";
import { reportMeterBlock, reportMiniCells } from "./nightReportMeters";

/** Build the Spells board on its own container. */
export function paintSpells(
  scene: Phaser.Scene,
  report: NightReport,
  spells: NightReportSpells,
  ctx: ReportPaintCtx,
): Phaser.GameObjects.Container {
  const layer = scene.add.container(0, 0);
  const kit = new DgKit(scene, layer);
  const L = layoutNightReportSpells(report);

  reportFrame(kit, L);
  reportHeader(kit, L, report, spells.title, spells.sub);
  reportTabBar(kit, L, "spells", ctx);

  reportMiniCells(kit, L, L.kpis, spells.kpis);
  spellTable(kit, L, L.table, spells);
  reportMiniCells(kit, L, L.notable, spells.notable);
  // A night that raised no allies has nothing to report: no empty panel.
  const allies = spells.allies;
  const alliesPanel = L.allies;
  if (allies && alliesPanel) {
    reportPanelHeader(
      kit,
      L,
      alliesPanel.y,
      alliesPanel.h,
      "Allies raised",
      allies.text,
    );
    reportRows(kit, L, alliesPanel.y, allies.lines);
    /* v8 ignore next -- an allies panel always reserves its foot line */
    if (alliesPanel.footY !== null) {
      kit
        .label(L.innerL + 12, alliesPanel.footY, allies.foot, {
          size: T.foot,
          color: DG_THEME.textMuted,
          originY: 0.5,
        })
        .fit(allies.foot, L.innerW - 24);
    }
  }
  reportMeterBlock(kit, L, L.discipline, "Cast discipline", spells.discipline);
  reportMeterBlock(kit, L, L.upkeep, "Utility & upkeep", spells.upkeep);

  reportFooter(kit, L, ctx);
  return layer;
}

/** The Spells tab's "Every spell" table. */
function spellTable(
  kit: DgKit,
  L: NightReportSpellsLayout,
  panel: NightReportTableLayout,
  spells: NightReportSpells,
): void {
  reportPanelHeader(kit, L, panel.y, panel.h, "Every spell", spells.totalText);
  const colX = (dx: number) => L.innerL + L.innerW + dx;
  kit.label(L.innerL + 12, panel.headY + 8, "SPELL", {
    size: 8,
    bold: true,
    letterSpacing: 1,
    color: DG_THEME.textMuted,
    originY: 0.5,
  });
  const heads: ReadonlyArray<readonly [string, number]> = [
    ["CASTS", -128],
    ["HIT", -92],
    ["CRIT", -58],
    ["DMG", -12],
  ];
  heads.forEach(([label, dx]) => {
    kit.label(colX(dx), panel.headY + 8, label, {
      size: 8,
      bold: true,
      letterSpacing: 1,
      color: DG_THEME.textMuted,
      originX: 1,
      originY: 0.5,
    });
  });
  if (spells.rows.length === 0) {
    kit.label(
      L.innerL + 12,
      panel.rowsY + panel.rowH / 2,
      "No casts this night.",
      {
        size: T.row,
        color: DG_THEME.textMuted,
        originY: 0.5,
      },
    );
  }
  spells.rows.forEach((row, i) => {
    const cy = panel.rowsY + i * panel.rowH + panel.rowH / 2;
    const dot = kit.scene.add.graphics();
    dot.fillStyle(hexToInt(SHARE_COLOR[row.family ?? "physical"]), 1);
    dot.fillRect(L.innerL + 12, cy - 3, 6, 6);
    kit.root.add(dot);
    kit
      .label(L.innerL + 22, cy, row.name, {
        size: T.row,
        color: DG_THEME.textPrimary,
        originY: 0.5,
      })
      .fit(row.name, 148);
    kit
      .label(L.innerL + 176, cy, row.school, {
        size: 9,
        color: DG_THEME.textMuted,
        originY: 0.5,
      })
      .fit(row.school, 68);
    const values = [row.casts, row.hits, row.crits, row.damage];
    values.forEach((value, j) => {
      kit.label(colX(heads[j]![1]), cy, value, {
        size: T.row,
        color: DG_THEME.textPrimary,
        originX: 1,
        originY: 0.5,
      });
    });
  });
  if (panel.footY !== null && spells.moreNote) {
    kit
      .label(L.innerL + 12, panel.footY, spells.moreNote, {
        size: T.foot,
        color: DG_THEME.textMuted,
        originY: 0.5,
      })
      .fit(spells.moreNote, L.innerW - 24);
  }
}
