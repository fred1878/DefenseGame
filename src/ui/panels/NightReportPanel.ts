/**
 * The night report screen: the night-end card's frames and type scale, holding
 * the run's result, KPI plates, ledger, wall and spoils, plus the Damage board
 * (damage dealt / taken and kills by source). Built once per open; Back / Esc
 * return to the night-end card (Enter still returns to town).
 */
import type Phaser from "phaser";
import { GAME } from "../../config";
import type {
  NightDamageSource,
  NightDamageTakenSource,
} from "../../combat/nightTelemetry";
import type { PresentationFamily } from "../../combat/rules/damageTypes";
import type {
  NightReport,
  NightReportDamage,
  NightReportDamageRow,
  NightReportField,
  NightReportLandedSource,
  NightReportMeter,
  NightReportMitigationCell,
  NightReportMoment,
  NightReportShape,
  NightReportSpells,
  NightReportTone,
} from "../../gear/nightReportView";
import { runDefenseUiFactory } from "../../world/defenseWorldAddHook";
import { DgKit, fitText } from "../gearPanel/dgPanelKit";
import { DG_THEME, hexToInt } from "../theme/dgTheme";
import { drawMedallion } from "./nightLootSummaryDraw";
import type { E2eTapTargets } from "./panelE2E";
import {
  layoutNightReport,
  layoutNightReportDamage,
  layoutNightReportField,
  layoutNightReportSpells,
  REPORT_ROW_H,
  REPORT_SPOIL_H,
  REPORT_TYPE as T,
  type NightReportCellsPanelLayout,
  type NightReportDamageLayout,
  type NightReportFieldLayout,
  type NightReportHeaderLayout,
  type NightReportLayout,
  type NightReportMeterPanelLayout,
  type NightReportSharePanelLayout,
  type NightReportSpellsLayout,
  type NightReportTableLayout,
} from "./nightReportLayout";

const FRAME = "dark";
const LOST_TEXT = "#FCA5A5";

/** Accent colour of a report number or line. */
const TONE_COLOR: Record<NightReportTone, string> = {
  plain: DG_THEME.textPrimary,
  gold: DG_THEME.accentGoldBright,
  good: DG_THEME.statePositive,
  bad: DG_THEME.stateNegative,
  cold: DG_THEME.schoolFrost,
};

/** Damage-tab shares: one colour per source / delivery / school bucket. */
type ShareSource =
  | NightDamageSource
  | NightDamageTakenSource
  | PresentationFamily
  | NightReportLandedSource;

const SHARE_COLOR: Record<ShareSource, string> = {
  weapon: DG_THEME.accentGoldBright,
  spells: "#A78BFA",
  structures: "#93C5FD",
  allies: "#86EFAC",
  other: DG_THEME.textMuted,
  melee: "#F87171",
  ranged: "#FB923C",
  lingering: "#C084FC",
  hero: "#FCA5A5",
  wall: "#A8A29E",
  physical: DG_THEME.textSecondary,
  fire: DG_THEME.schoolFire,
  frost: DG_THEME.schoolFrost,
  lightning: DG_THEME.accentGoldBright,
  water: "#60A5FA",
  shadow: "#C084FC",
  arcane: DG_THEME.schoolArcane,
};

export type ReportTab = "overview" | "damage" | "spells" | "field";

const REPORT_TABS: ReadonlyArray<readonly [ReportTab, string]> = [
  ["overview", "OVERVIEW"],
  ["damage", "DAMAGE"],
  ["spells", "SPELLS"],
  ["field", "FIELD"],
];

type ShareRow = NightReportDamageRow & { source: ShareSource };

export class NightReportPanel {
  readonly root: Phaser.GameObjects.Container;
  private tornDown = false;
  private readonly scene: Phaser.Scene;
  private readonly onClose: () => void;
  private readonly report: NightReport;
  private readonly unbindKeys: () => void;
  private readonly shutdownHandler: () => void;
  private overviewLayer: Phaser.GameObjects.Container | null = null;
  private damageLayer: Phaser.GameObjects.Container | null = null;
  private spellsLayer: Phaser.GameObjects.Container | null = null;
  private fieldLayer: Phaser.GameObjects.Container | null = null;
  private activeTab: ReportTab = "overview";

  constructor(scene: Phaser.Scene, report: NightReport, onClose: () => void) {
    this.scene = scene;
    this.report = report;
    this.onClose = onClose;
    this.root = runDefenseUiFactory(scene, () => this.build());
    this.unbindKeys = this.bindEscape();
    this.shutdownHandler = () => this.destroy();
    scene.events.once("shutdown", this.shutdownHandler);
  }

  /** Which board is showing (the e2e tap-target probe). */
  board(): ReportTab {
    return this.activeTab;
  }

  /** Screen centres for e2e taps: both board tabs and Back. */
  e2eTapTargets(out: E2eTapTargets): void {
    if (this.tornDown) return;
    const L = this.activeLayout();
    const tabs = L.tabs;
    if (tabs) {
      REPORT_TABS.forEach(([tab], i) => {
        out[`defense-report-tab-${tab}`] = {
          x: L.innerL + i * (tabs.w + tabs.gap) + tabs.w / 2,
          y: tabs.y + tabs.h / 2,
        };
      });
    }
    out["defense-report-close"] = {
      x: L.centerX,
      y: L.button.y + L.button.h / 2,
    };
  }

  /** Close the screen (also tears down on scene shutdown). */
  destroy(): void {
    if (this.tornDown) return;
    this.tornDown = true;
    this.unbindKeys();
    this.scene.events.off("shutdown", this.shutdownHandler);
    this.root.destroy();
  }

  /** Esc goes back to the night-end card; Enter / Space are the card's own. */
  private bindEscape(): () => void {
    if (typeof window === "undefined") return () => {};
    const handler = (event: KeyboardEvent) => {
      if (this.tornDown) return;
      if (event.key !== "Escape" && event.code !== "Escape") return;
      event.preventDefault();
      this.close();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }

  private close(): void {
    if (this.tornDown) return;
    const go = this.onClose;
    this.destroy();
    go();
  }

  /** Header geometry of the board on screen (all boards share one frame). */
  private activeLayout(): NightReportHeaderLayout {
    switch (this.activeTab) {
      case "damage":
        return this.report.damage
          ? layoutNightReportDamage(this.report)
          : layoutNightReport(this.report);
      case "spells":
        return this.report.spells
          ? layoutNightReportSpells(this.report)
          : layoutNightReport(this.report);
      case "field":
        return this.report.field
          ? layoutNightReportField(this.report)
          : layoutNightReport(this.report);
      default:
        return layoutNightReport(this.report);
    }
  }

  /** Switch boards; each extra board is built the first time it is opened. */
  private showTab(tab: ReportTab): void {
    if (tab === "overview") {
      this.activeTab = "overview";
      this.showOnly("overview");
      return;
    }
    const layer = this.ensureLayer(tab);
    if (!layer) return;
    this.activeTab = tab;
    this.showOnly(tab);
  }

  /** Build (once) and return the board's layer, or null when it has no data. */
  private ensureLayer(tab: ReportTab): Phaser.GameObjects.Container | null {
    if (tab === "damage") {
      const damage = this.report.damage;
      if (!damage) return null;
      if (!this.damageLayer) {
        this.damageLayer = this.buildDamage(damage);
        this.root.add(this.damageLayer);
      }
      return this.damageLayer;
    }
    if (tab === "spells") {
      const spells = this.report.spells;
      if (!spells) return null;
      if (!this.spellsLayer) {
        this.spellsLayer = this.buildSpells(spells);
        this.root.add(this.spellsLayer);
      }
      return this.spellsLayer;
    }
    const field = this.report.field;
    if (!field) return null;
    if (!this.fieldLayer) {
      this.fieldLayer = this.buildField(field);
      this.root.add(this.fieldLayer);
    }
    return this.fieldLayer;
  }

  private showOnly(tab: ReportTab): void {
    this.overviewLayer?.setVisible(tab === "overview");
    this.damageLayer?.setVisible(tab === "damage");
    this.spellsLayer?.setVisible(tab === "spells");
    this.fieldLayer?.setVisible(tab === "field");
  }

  private build(): Phaser.GameObjects.Container {
    const scene = this.scene;
    const root = scene.add.container(0, 0).setDepth(402).setScrollFactor(0);
    root.setData("testid", "defense-night-report");
    root.add(
      scene.add.rectangle(
        GAME.width / 2,
        GAME.height / 2,
        GAME.width,
        GAME.height,
        0x0c0a09,
        0.8,
      ),
    );
    this.overviewLayer = this.buildOverview();
    root.add(this.overviewLayer);
    return root;
  }

  private buildOverview(): Phaser.GameObjects.Container {
    const scene = this.scene;
    const report = this.report;
    const layer = scene.add.container(0, 0);
    const kit = new DgKit(scene, layer);
    const L = layoutNightReport(report);

    this.frame(kit, L);
    this.header(kit, L, report.title, report.sub);
    this.tabBar(kit, L, "overview");
    this.verdictPlate(kit, L, report);

    // Six KPI plates on the report's 3 x 2 grid.
    const kpiH = (L.kpis.h - L.kpis.gap) / 2;
    report.kpis.forEach((kpi, i) => {
      const x = L.innerL + (i % 3) * (L.kpis.w + L.kpis.gap);
      const y = L.kpis.y + Math.floor(i / 3) * (kpiH + L.kpis.gap);
      kit.box(x, y, L.kpis.w, kpiH, {
        fill: DG_THEME.bgSlot,
        stroke: DG_THEME.borderIron,
        radius: 6,
        frame: FRAME,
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

    if (report.shape) this.shapePanel(kit, L, report.shape);
    if (report.moments.length > 0) {
      this.momentsPanel(kit, L, report.moments);
    }

    // Night ledger.
    this.panelHeader(kit, L, L.ledger.y, L.ledger.h, "Night ledger");
    this.rows(kit, L, L.ledger.y, report.ledger);

    // The wall: value, bar, then damage and dawn HP.
    this.panelHeader(kit, L, L.wall.y, L.wall.h, "The wall", report.wall.value);
    const barY = L.wall.y + 10 + 22 + report.wall.lines.length * REPORT_ROW_H;
    this.wallBar(kit, L, barY, report.wall.ratio, report.wall.fill);
    if (report.wall.note) {
      kit
        .label(L.innerL + 12, barY + 18, report.wall.note, {
          size: T.foot,
          color: DG_THEME.textMuted,
          originY: 0.5,
        })
        .fit(report.wall.note, L.innerW - 24);
    }

    this.spoils(kit, L, report);

    if (L.noteY !== null) {
      kit.text(L.innerL, L.noteY, report.progressNote, {
        size: T.foot,
        color: DG_THEME.textMuted,
        wrap: L.innerW,
        lineSpacing: 2,
      });
    }

    this.footer(kit, L);
    return layer;
  }

  private buildDamage(damage: NightReportDamage): Phaser.GameObjects.Container {
    const scene = this.scene;
    const layer = scene.add.container(0, 0);
    const kit = new DgKit(scene, layer);
    const L = layoutNightReportDamage(this.report);

    this.frame(kit, L);
    this.header(kit, L, damage.title, damage.sub);
    this.tabBar(kit, L, "damage");

    this.sharePanel(
      kit,
      L,
      L.dealt,
      "Damage dealt",
      damage.dealt.rows,
      damage.dealt.text,
    );
    this.sharePanel(
      kit,
      L,
      L.spells,
      "Spell damage by school",
      damage.spells.rows,
      damage.spells.text,
    );
    this.sharePanel(
      kit,
      L,
      L.taken,
      "Damage taken",
      damage.taken.rows,
      damage.taken.text,
      DG_THEME.stateNegative,
    );
    // The mockup leaves this panel's header without a total: its bar is the
    // whole story (the hero's share is the damage-taken total).
    this.sharePanel(
      kit,
      L,
      L.landed,
      "Where it landed",
      damage.landed.rows,
      "",
    );
    this.mitigationPanel(kit, L, damage.mitigation);
    this.sharePanel(
      kit,
      L,
      L.kills,
      "Who got the kill",
      damage.kills.rows,
      damage.kills.text,
    );

    this.footer(kit, L);
    return layer;
  }

  private buildSpells(spells: NightReportSpells): Phaser.GameObjects.Container {
    const scene = this.scene;
    const layer = scene.add.container(0, 0);
    const kit = new DgKit(scene, layer);
    const L = layoutNightReportSpells(this.report);

    this.frame(kit, L);
    this.header(kit, L, spells.title, spells.sub);
    this.tabBar(kit, L, "spells");

    this.miniCells(kit, L, L.kpis, spells.kpis);
    this.spellTable(kit, L, L.table, spells);
    this.miniCells(kit, L, L.notable, spells.notable);
    this.panelHeader(
      kit,
      L,
      L.allies.y,
      L.allies.h,
      "Allies raised",
      spells.allies.text,
    );
    this.rows(kit, L, L.allies.y, spells.allies.lines);
    if (L.allies.footY !== null) {
      kit
        .label(L.innerL + 12, L.allies.footY, spells.allies.foot, {
          size: T.foot,
          color: DG_THEME.textMuted,
          originY: 0.5,
        })
        .fit(spells.allies.foot, L.innerW - 24);
    }
    this.meterBlock(kit, L, L.discipline, "Cast discipline", spells.discipline);
    this.meterBlock(kit, L, L.upkeep, "Utility & upkeep", spells.upkeep);

    this.footer(kit, L);
    return layer;
  }

  private buildField(field: NightReportField): Phaser.GameObjects.Container {
    const scene = this.scene;
    const layer = scene.add.container(0, 0);
    const kit = new DgKit(scene, layer);
    const L = layoutNightReportField(this.report);

    this.frame(kit, L);
    this.header(kit, L, field.title, field.sub);
    this.tabBar(kit, L, "field");

    this.meterBlock(kit, L, L.dealt, "Damage from buildings", field.dealt);
    this.meterBlock(kit, L, L.taken, "Damage to buildings", field.taken);
    this.meterBlock(kit, L, L.slain, "Enemies slain", field.slain);

    this.panelHeader(kit, L, L.wall.y, L.wall.h, "The wall", field.wall.value);
    this.wallBar(kit, L, L.wall.barY, field.wall.ratio, field.wall.fill);
    this.lineRows(kit, L, L.wall.rowsY, field.wall.lines);

    this.panelHeader(kit, L, L.log.y, L.log.h, "Breach log");
    this.breachLog(kit, L, field.log);

    this.footer(kit, L);
    return layer;
  }

  /** The ornate card every board sits on. */
  private frame(kit: DgKit, L: NightReportHeaderLayout): void {
    kit.box(L.cardX, L.cardTop, L.cardW, L.cardH, {
      fill: DG_THEME.bgPanel,
      stroke: DG_THEME.accentGold,
      strokeWidth: 2,
      radius: 10,
      frame: "ornate",
    });
  }

  /** Kicker, board title, subline and the result seal. */
  private header(
    kit: DgKit,
    L: NightReportHeaderLayout,
    title: string,
    sub: string,
  ): void {
    const report = this.report;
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
    this.seal(kit, L, report.seal.label, won);
  }

  /** Overview / Damage tabs; drawn on both boards, active one gold. */
  private tabBar(
    kit: DgKit,
    L: NightReportHeaderLayout,
    active: ReportTab,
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
        frame: FRAME,
      });
      if (on) {
        const g = this.scene.add.graphics();
        g.fillStyle(hexToInt(DG_THEME.accentGoldBright), 1);
        g.fillRect(x + 10, tabs.y + tabs.h - 4, tabs.w - 20, 2);
        kit.root.add(g);
      }
      kit.label(x + tabs.w / 2, tabs.y + tabs.h / 2, label, {
        size: T.kicker,
        bold: true,
        letterSpacing: 1.5,
        color: on ? DG_THEME.accentGoldBright : DG_THEME.textMuted,
        originX: 0.5,
        originY: 0.5,
      });
      const tap = kit.tap(x, tabs.y, tabs.w, tabs.h, () => {
        if (!on) this.showTab(tab);
      });
      tap.zone.setData("testid", `defense-report-tab-${tab}`);
    });
  }

  private seal(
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
      frame: FRAME,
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

  private verdictPlate(
    kit: DgKit,
    L: NightReportLayout,
    report: NightReport,
  ): void {
    const v = report.verdict;
    kit.box(L.innerL, L.verdict.y, L.innerW, L.verdict.h, {
      fill: v.lost ? "#3B1218" : DG_THEME.bgSlot,
      fillAlpha: v.lost ? 0.55 : 1,
      frame: FRAME,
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

  private panelHeader(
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
      frame: FRAME,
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

  private rows(
    kit: DgKit,
    L: NightReportHeaderLayout,
    panelY: number,
    lines: NightReport["ledger"],
  ): void {
    this.lineRows(kit, L, panelY + 8 + 20, lines);
  }

  /** Label / value lines starting at an absolute y (no panel header). */
  private lineRows(
    kit: DgKit,
    L: NightReportHeaderLayout,
    top: number,
    lines: NightReport["ledger"],
  ): void {
    const g = this.scene.add.graphics();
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

  private wallBar(
    kit: DgKit,
    L: NightReportHeaderLayout,
    y: number,
    ratio: number,
    fill: number,
  ): void {
    const x = L.innerL + 12;
    const w = L.innerW - 24;
    const g = this.scene.add.graphics();
    g.fillStyle(0x000000, 0.7).fillRect(x, y, w, 10);
    const fw = Math.round((w - 4) * Math.max(0, Math.min(1, ratio)));
    if (fw > 0) g.fillStyle(fill, 1).fillRect(x + 2, y + 2, fw, 6);
    g.lineStyle(1, hexToInt(DG_THEME.accentGold), 1).strokeRect(x, y, w, 10);
    kit.root.add(g);
  }

  private spoils(kit: DgKit, L: NightReportLayout, report: NightReport): void {
    const { y, h } = L.spoils;
    const kept = report.spoils.filter((s) => !s.sold).length;
    this.panelHeader(kit, L, y, h, "Spoils of the night", `${kept} kept`);
    const x = L.innerL;
    const w = L.innerW;
    const top = y + 10 + 22;
    if (report.spoils.length === 0) {
      kit.icon(
        x + 26,
        top + REPORT_SPOIL_H / 2,
        "lock",
        20,
        DG_THEME.textMuted,
      );
      kit.label(x + 44, top + REPORT_SPOIL_H / 2, report.emptyLootText, {
        size: T.row,
        color: DG_THEME.textSecondary,
        originY: 0.5,
      });
    }
    report.spoils.forEach((drop, i) => {
      const ry = top + i * REPORT_SPOIL_H;
      kit.box(x, ry, w, REPORT_SPOIL_H - 6, {
        fill: DG_THEME.bgPanel,
        radius: 6,
        frame: FRAME,
      });
      kit.box(x + 8, ry + 5, 28, 28, {
        fill: DG_THEME.bgSlot,
        stroke: drop.color,
        strokeWidth: 2,
        radius: 4,
        frame: "slot",
      });
      kit
        .label(x + 44, ry + 8, drop.name, { size: 13, color: drop.color })
        .fit(drop.name, w - 160);
      kit.label(
        x + 44,
        ry + 25,
        `${drop.rarity} · ${drop.sold ? "SOLD" : "KEPT"}`,
        {
          size: 10,
          color: drop.sold ? DG_THEME.textMuted : DG_THEME.textSecondary,
        },
      );
    });
    if (report.spoilsNote) {
      kit
        .label(x + 12, y + h - 14, report.spoilsNote, {
          size: T.foot,
          color: DG_THEME.textMuted,
          originY: 0.5,
        })
        .fit(report.spoilsNote, w - 24);
    }
  }

  /** The Overview's per-wave bar chart and its peak / wall-floor line. */
  private shapePanel(
    kit: DgKit,
    L: NightReportLayout,
    shape: NightReportShape,
  ): void {
    const p = L.shape;
    if (!p) return;
    this.panelHeader(kit, L, p.y, p.h, shape.title);
    kit
      .label(L.innerL + L.innerW - 12, p.y + 12, shape.sub.toUpperCase(), {
        size: 8,
        bold: true,
        letterSpacing: 1,
        color: DG_THEME.textMuted,
        originX: 1,
      })
      .fit(shape.sub.toUpperCase(), L.innerW - 160);
    const areaX = L.innerL + 12;
    const areaW = L.innerW - 24;
    const count = shape.bars.length;
    const gap = 4;
    const barW = count > 0 ? (areaW - gap * (count - 1)) / count : 0;
    const barH = p.barsH - 12;
    const base = p.barsY + barH;
    const bars = this.scene.add.graphics();
    kit.root.add(bars);
    shape.bars.forEach((bar, i) => {
      const x = areaX + i * (barW + gap);
      bars.fillStyle(0x1a1613, 1).fillRect(x, base - barH, barW, barH);
      const h = Math.max(2, Math.round(barH * bar.pct));
      bars.fillStyle(
        hexToInt(bar.peak ? DG_THEME.accentGoldBright : "#8A6A2F"),
        1,
      );
      bars.fillRect(x, base - h, barW, h);
      kit.label(x + barW / 2, base + 7, bar.label.replace(/^Wave /, ""), {
        size: 8,
        color: DG_THEME.textMuted,
        originX: 0.5,
        originY: 0.5,
      });
    });
    const foot = `${shape.peakText} ${shape.lowText}`;
    kit
      .label(L.innerL + 12, p.footY, foot, {
        size: T.foot,
        color: DG_THEME.textMuted,
        originY: 0.5,
      })
      .fit(foot, L.innerW - 24);
  }

  /** The Overview's four "significant moments" cells. */
  private momentsPanel(
    kit: DgKit,
    L: NightReportLayout,
    moments: readonly NightReportMoment[],
  ): void {
    const p = L.moments;
    if (!p) return;
    this.panelHeader(kit, L, p.y, p.h, "Significant moments");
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

  /** A strip of mini-KPI cells (Spells tab's casts and notables). */
  private miniCells(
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
        frame: FRAME,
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

  /** The Spells tab's "Every spell" table. */
  private spellTable(
    kit: DgKit,
    L: NightReportSpellsLayout,
    panel: NightReportTableLayout,
    spells: NightReportSpells,
  ): void {
    this.panelHeader(kit, L, panel.y, panel.h, "Every spell", spells.totalText);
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
      const dot = this.scene.add.graphics();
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

  /** A panel of label / track / value rows. */
  private meterBlock(
    kit: DgKit,
    L: NightReportHeaderLayout,
    panel: NightReportMeterPanelLayout,
    label: string,
    meter: NightReportMeter,
  ): void {
    this.panelHeader(kit, L, panel.y, panel.h, label, meter.text);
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
    const marks = this.scene.add.graphics();
    kit.root.add(marks);
    meter.rows.forEach((row, i) => {
      const cy = panel.rowsY + i * panel.rowH + panel.rowH / 2;
      marks.fillStyle(hexToInt(TONE_COLOR[row.tone]), 1);
      marks.fillRect(L.innerL + 12, cy - 3, 6, 6);
      marks.fillStyle(0x1a1613, 1).fillRect(trackX, cy - 4, trackW, 8);
      const fillW = Math.round(
        (trackW - 2) * Math.max(0, Math.min(1, row.pct)),
      );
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

  /** The Field tab's breach log, one dated line per event. */
  private breachLog(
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

  /**
   * One Damage-tab plate: labelled total, a stacked share bar and one row per
   * source with its own mini bar, amount and percent.
   */
  private sharePanel(
    kit: DgKit,
    L: NightReportDamageLayout,
    panel: NightReportSharePanelLayout,
    label: string,
    rows: readonly ShareRow[],
    value: string,
    valueColor?: string,
  ): void {
    this.panelHeader(kit, L, panel.y, panel.h, label, value, valueColor);
    this.shareBar(kit, L, panel, rows);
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
      const g = this.scene.add.graphics();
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

  /** The Damage tab's four-cell mitigation strip. */
  private mitigationPanel(
    kit: DgKit,
    L: NightReportDamageLayout,
    cells: readonly NightReportMitigationCell[],
  ): void {
    const panel = L.mitigation;
    this.panelHeader(kit, L, panel.y, panel.h, "Mitigation");
    const x0 = L.innerL + 12;
    const w = (L.innerW - 24 - panel.gap * 3) / 4;
    cells.forEach((cell, i) => {
      const x = x0 + i * (w + panel.gap);
      kit.box(x, panel.cellsY, w, panel.cellH, {
        fill: DG_THEME.bgPanel,
        stroke: DG_THEME.borderIron,
        radius: 4,
        frame: FRAME,
      });
      kit
        .label(x + 8, panel.cellsY + 8, cell.key.toUpperCase(), {
          size: 9,
          bold: true,
          letterSpacing: 1,
          color: DG_THEME.textMuted,
        })
        .fit(cell.key.toUpperCase(), w - 16);
      kit
        .text(x + w - 8, panel.cellsY + panel.cellH - 10, cell.value, {
          size: 16,
          title: true,
          color: TONE_COLOR[cell.tone],
          originX: 1,
          originY: 0.5,
        })
        .setStroke("#000000", 3);
    });
  }

  /** The stacked bar above a Damage panel's rows. */
  private shareBar(
    kit: DgKit,
    L: NightReportDamageLayout,
    panel: NightReportSharePanelLayout,
    rows: readonly ShareRow[],
  ): void {
    const barX = L.innerL + 12;
    const barW = L.innerW - 24;
    const bars = this.scene.add.graphics();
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

  /** Back to the night-end card: the card's inset plate, not a second primary. */
  private footer(kit: DgKit, L: NightReportHeaderLayout): void {
    kit.box(L.innerL, L.button.y, L.button.w, L.button.h, {
      fill: "#151110",
      fillAlpha: 0.6,
      frame: FRAME,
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
      this.close(),
    );
    back.zone.setData("testid", "defense-report-close");
    kit.label(L.centerX, L.hintY, "Esc to close · Enter returns to town", {
      size: T.hint,
      color: DG_THEME.textMuted,
      originX: 0.5,
    });
  }
}
