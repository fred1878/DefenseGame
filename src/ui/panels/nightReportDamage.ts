/**
 * The night report's Damage board: damage dealt, spell damage by school,
 * damage taken, mitigation and who got the kill.
 */
import type Phaser from "phaser";
import { DgKit, fitText } from "../gearPanel/dgPanelKit";
import { DG_THEME, hexToInt } from "../theme/dgTheme";
import type {
  NightReport,
  NightReportDamage,
  NightReportMitigationCell,
} from "../../gear/nightReportView";
import {
  type ReportPaintCtx,
  SHARE_COLOR,
  type ShareRow,
  TONE_COLOR,
} from "./nightReportColors";
import {
  reportFooter,
  reportFrame,
  reportHeader,
  reportPanelHeader,
  reportTabBar,
} from "./nightReportChrome";
import {
  layoutNightReportDamage,
  REPORT_TYPE as T,
  type NightReportDamageLayout,
  type NightReportSharePanelLayout,
} from "./nightReportLayout";

/** Build the Damage board on its own container. */
export function paintDamage(
  scene: Phaser.Scene,
  report: NightReport,
  damage: NightReportDamage,
  ctx: ReportPaintCtx,
): Phaser.GameObjects.Container {
  const layer = scene.add.container(0, 0);
  const kit = new DgKit(scene, layer);
  const L = layoutNightReportDamage(report);

  reportFrame(kit, L);
  reportHeader(kit, L, report, damage.title, damage.sub);
  reportTabBar(kit, L, "damage", ctx);

  sharePanel(
    kit,
    L,
    L.dealt,
    "Damage dealt",
    damage.dealt.rows,
    damage.dealt.text,
  );
  sharePanel(
    kit,
    L,
    L.spells,
    "Spell damage by school",
    damage.spells.rows,
    damage.spells.text,
  );
  sharePanel(
    kit,
    L,
    L.taken,
    "Damage taken",
    damage.taken.rows,
    damage.taken.text,
    DG_THEME.stateNegative,
  );
  mitigationPanel(kit, L, damage.mitigation);
  sharePanel(
    kit,
    L,
    L.kills,
    "Who got the kill",
    damage.kills.rows,
    damage.kills.text,
  );

  reportFooter(kit, L, ctx);
  return layer;
}

/**
 * One Damage-tab plate: labelled total, a stacked share bar and one row per
 * source with its own mini bar, amount and percent.
 */
function sharePanel(
  kit: DgKit,
  L: NightReportDamageLayout,
  panel: NightReportSharePanelLayout,
  label: string,
  rows: readonly ShareRow[],
  value: string,
  valueColor?: string,
): void {
  reportPanelHeader(kit, L, panel.y, panel.h, label, value, valueColor);
  shareBar(kit, L, panel, rows);
  if (rows.length === 0) {
    kit.label(L.innerL + 12, panel.rowsY + panel.rowH / 2, "None.", {
      size: T.row,
      color: DG_THEME.textMuted,
      originY: 0.5,
    });
    return;
  }
  const trackX = L.innerL + 142;
  const trackW = L.innerW - 142 - 96;
  rows.forEach((row, i) => {
    const cy = panel.rowsY + i * panel.rowH + panel.rowH / 2;
    const color = SHARE_COLOR[row.source];
    const g = kit.scene.add.graphics();
    g.fillStyle(hexToInt(color), 1);
    g.fillRect(L.innerL + 12, cy - 3, 6, 6);
    g.fillStyle(0x1a1613, 1).fillRect(trackX, cy - 4, trackW, 8);
    const fillW = Math.round((trackW - 2) * row.pct);
    if (fillW > 0) {
      g.fillStyle(hexToInt(color), 1);
      g.fillRect(trackX + 1, cy - 3, fillW, 6);
    }
    kit.root.add(g);
    kit
      .label(L.innerL + 26, cy, row.label, {
        size: T.row,
        color: DG_THEME.textPrimary,
        originY: 0.5,
      })
      .fit(row.label, 108);
    kit.label(L.innerL + L.innerW - 60, cy, row.text, {
      size: T.row,
      color: DG_THEME.textPrimary,
      originX: 1,
      originY: 0.5,
    });
    kit.label(L.innerL + L.innerW - 12, cy, row.pctText, {
      size: T.foot,
      color: DG_THEME.textMuted,
      originX: 1,
      originY: 0.5,
    });
  });
}

/**
 * The Damage tab's four-cell mitigation strip. Every cell keeps its number on
 * one column (the cell's left inset, under its label) and one baseline, so the
 * four of them read as a single row instead of four loose numbers.
 */
function mitigationPanel(
  kit: DgKit,
  L: NightReportDamageLayout,
  cells: readonly NightReportMitigationCell[],
): void {
  const panel = L.mitigation;
  reportPanelHeader(kit, L, panel.y, panel.h, "Mitigation");
  const count = Math.max(1, cells.length);
  const x0 = L.innerL + 12;
  const w = Math.round((L.innerW - 24 - panel.gap * (count - 1)) / count);
  // One baseline, clear of the label above it, for all four numbers.
  const valueY = Math.round(panel.cellsY + panel.cellH - 10);
  cells.forEach((cell, i) => {
    const x = Math.round(x0 + i * (w + panel.gap));
    kit.box(x, panel.cellsY, w, panel.cellH, {
      fill: DG_THEME.bgPanel,
      stroke: DG_THEME.borderIron,
      radius: 4,
      frame: "dark",
    });
    kit
      .label(x + 8, panel.cellsY + 8, cell.key.toUpperCase(), {
        size: 9,
        bold: true,
        letterSpacing: 1,
        color: DG_THEME.textMuted,
      })
      .fit(cell.key.toUpperCase(), w - 16);
    const value = kit
      .text(x + 8, valueY, cell.value, {
        size: 16,
        title: true,
        color: TONE_COLOR[cell.tone],
        originY: 1,
      })
      .setStroke("#000000", 3);
    fitText(value, cell.value, w - 16);
  });
}

/** The stacked bar above a Damage panel's rows. */
function shareBar(
  kit: DgKit,
  L: NightReportDamageLayout,
  panel: NightReportSharePanelLayout,
  rows: readonly ShareRow[],
): void {
  const barX = L.innerL + 12;
  const barW = L.innerW - 24;
  const bars = kit.scene.add.graphics();
  bars.fillStyle(0x000000, 0.7).fillRect(barX, panel.barY, barW, 10);
  let px = barX;
  for (const row of rows) {
    const segW = Math.min(Math.round(barW * row.pct), barX + barW - px);
    if (segW <= 0) continue;
    bars.fillStyle(hexToInt(SHARE_COLOR[row.source]), 1);
    bars.fillRect(px, panel.barY + 1, Math.max(1, segW - 1), 8);
    px += segW;
  }
  bars
    .lineStyle(1, hexToInt(DG_THEME.borderIron), 1)
    .strokeRect(barX, panel.barY, barW, 10);
  kit.root.add(bars);
}
