/**
 * The night report screen: the night-end card's frames and type scale, holding
 * the run's result, KPI plates, ledger, wall and spoils. Built once per open;
 * Back / Esc return to the night-end card (Enter still returns to town).
 */
import type Phaser from "phaser";
import { GAME } from "../../config";
import type { NightReport, NightReportTone } from "../../gear/nightReportView";
import { runDefenseUiFactory } from "../../world/defenseWorldAddHook";
import { DgKit, fitText } from "../gearPanel/dgPanelKit";
import { DG_THEME, hexToInt } from "../theme/dgTheme";
import { drawMedallion } from "./nightLootSummaryDraw";
import {
  layoutNightReport,
  REPORT_ROW_H,
  REPORT_SPOIL_H,
  REPORT_TYPE as T,
  type NightReportLayout,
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

export class NightReportPanel {
  readonly root: Phaser.GameObjects.Container;
  private tornDown = false;
  private readonly scene: Phaser.Scene;
  private readonly onClose: () => void;
  private readonly unbindKeys: () => void;
  private readonly shutdownHandler: () => void;

  constructor(scene: Phaser.Scene, report: NightReport, onClose: () => void) {
    this.scene = scene;
    this.onClose = onClose;
    this.root = runDefenseUiFactory(scene, () => this.build(report));
    this.unbindKeys = this.bindEscape();
    this.shutdownHandler = () => this.destroy();
    scene.events.once("shutdown", this.shutdownHandler);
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

  private build(report: NightReport): Phaser.GameObjects.Container {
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
    const kit = new DgKit(scene, root);
    const L = layoutNightReport(report);
    const won = report.won;
    const ink = won ? DG_THEME.accentGoldBright : LOST_TEXT;

    kit.box(L.cardX, L.cardTop, L.cardW, L.cardH, {
      fill: DG_THEME.bgPanel,
      stroke: DG_THEME.accentGold,
      strokeWidth: 2,
      radius: 10,
      frame: "ornate",
    });

    // Header: kicker, night title, subline, result seal.
    kit.label(L.innerL, L.kickerY, report.kicker.toUpperCase(), {
      size: T.kicker,
      bold: true,
      letterSpacing: 2,
      color: DG_THEME.accentGold,
    });
    const title = kit
      .text(L.innerL, L.titleY, report.title, {
        size: T.title,
        title: true,
        color: ink,
      })
      .setStroke("#000000", 4);
    kit.whenTitleFontReady(() => fitText(title, report.title, L.innerW - 148));
    kit.label(L.innerL, L.subY, report.sub, {
      size: T.sub,
      color: DG_THEME.textSecondary,
    });
    this.seal(kit, L, report.seal.label, won);

    this.verdictPlate(kit, L, report);

    // Six KPI plates on the report's 3 x 2 grid.
    report.kpis.forEach((kpi, i) => {
      const x = L.innerL + (i % 3) * (L.kpis.w + L.kpis.gap);
      const y = L.kpis.y + Math.floor(i / 3) * (72 + L.kpis.gap);
      kit.box(x, y, L.kpis.w, 72, {
        fill: DG_THEME.bgSlot,
        stroke: DG_THEME.borderIron,
        radius: 6,
        frame: FRAME,
      });
      kit
        .label(x + 12, y + 14, kpi.key, {
          size: T.kpiKey,
          bold: true,
          letterSpacing: 1,
          color: DG_THEME.accentGold,
          originY: 0.5,
        })
        .fit(kpi.key, L.kpis.w - 20);
      kit
        .text(x + 12, y + 33, kpi.value, {
          size: T.kpiValue,
          title: true,
          color: TONE_COLOR[kpi.tone],
        })
        .setStroke("#000000", 3);
      kit
        .label(x + 12, y + 62, kpi.sub, {
          size: T.kpiSub,
          color: DG_THEME.textSecondary,
          originY: 0.5,
        })
        .fit(kpi.sub, L.kpis.w - 16);
    });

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

    // Back to the night-end card: the card's inset plate, not a second primary.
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
    return root;
  }

  private seal(
    kit: DgKit,
    L: NightReportLayout,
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
      .text(tx, L.verdict.y + 16, v.title, {
        size: T.verdictTitle,
        title: true,
        color: v.lost ? LOST_TEXT : DG_THEME.textPrimary,
      })
      .setStroke("#000000", 3);
    kit.text(tx, L.verdict.y + 44, v.body, {
      size: T.verdictBody,
      color: DG_THEME.textSecondary,
      wrap: L.innerW - 96,
      lineSpacing: 2,
    });
  }

  private panelHeader(
    kit: DgKit,
    L: NightReportLayout,
    y: number,
    h: number,
    label: string,
    value?: string,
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
          color: DG_THEME.accentGoldBright,
          originX: 1,
        })
        .setStroke("#000000", 3);
    }
  }

  private rows(
    kit: DgKit,
    L: NightReportLayout,
    panelY: number,
    lines: NightReport["ledger"],
  ): void {
    const top = panelY + 10 + 22;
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
    L: NightReportLayout,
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
}
