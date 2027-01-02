/**
 * The night report screen: the night-end card's frames and type scale, holding
 * the run's result, KPI plates, ledger, wall and spoils, plus the Damage board
 * (damage dealt / taken and kills by source). Built once per night: Back / Esc
 * hide it, so the card's link shows the same built screen again (Enter still
 * returns to town).
 *
 * The drawing lives in the `nightReport*` modules: this class only holds the
 * report, the board layers and the keys.
 */
import type Phaser from "phaser";
import { playUiSfx } from "../../audio/uiSfx";
import { GAME } from "../../config";
import type { NightReport } from "../../gear/nightReportView";
import { runDefenseUiFactory } from "../../world/defenseWorldAddHook";
import {
  REPORT_TABS,
  type ReportPaintCtx,
  type ReportTab,
} from "./nightReportColors";
import { paintBuffs } from "./nightReportBuffs";
import { paintDamage } from "./nightReportDamage";
import { paintField } from "./nightReportField";
import {
  layoutNightReport,
  layoutNightReportBuffs,
  layoutNightReportDamage,
  layoutNightReportField,
  layoutNightReportSpells,
  type NightReportHeaderLayout,
} from "./nightReportLayout";
import { paintOverview } from "./nightReportOverview";
import { paintSpells } from "./nightReportSpells";
import type { E2eTapTargets } from "./panelE2E";

export type { ReportTab } from "./nightReportColors";

export class NightReportPanel {
  readonly root: Phaser.GameObjects.Container;
  /** Up in front of the card, hidden but built, or destroyed. */
  private state: "open" | "hidden" | "gone" = "open";
  private readonly scene: Phaser.Scene;
  private readonly onClose: () => void;
  private readonly report: NightReport;
  /** Bound only while the screen is up; a hidden report holds no keys. */
  private unbindKeys: () => void;
  private readonly shutdownHandler: () => void;
  private overviewLayer: Phaser.GameObjects.Container | null = null;
  private damageLayer: Phaser.GameObjects.Container | null = null;
  private spellsLayer: Phaser.GameObjects.Container | null = null;
  private buffsLayer: Phaser.GameObjects.Container | null = null;
  private fieldLayer: Phaser.GameObjects.Container | null = null;
  private activeTab: ReportTab = "overview";

  constructor(scene: Phaser.Scene, report: NightReport, onClose: () => void) {
    this.scene = scene;
    this.report = report;
    this.onClose = onClose;
    this.root = runDefenseUiFactory(scene, () => this.build());
    playUiSfx(scene, "panelOpen");
    this.unbindKeys = this.bindEscape();
    this.shutdownHandler = () => this.destroy();
    scene.events.once("shutdown", this.shutdownHandler);
  }

  /** Which board is showing (the e2e tap-target probe). */
  board(): ReportTab {
    return this.activeTab;
  }

  /** True while the report is in front of the card (a closed one stays built). */
  get isOpen(): boolean {
    return this.state === "open";
  }

  /** E2E capture: keep report boards out of defense-world screenshots. */
  e2eHideForCapture(): void {
    this.root.setVisible(false);
  }

  /** Screen centres for e2e taps: every board tab and Back. */
  e2eTapTargets(out: E2eTapTargets): void {
    if (!this.isOpen) return;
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
    if (this.state === "gone") return;
    this.state = "gone";
    this.unbindKeys();
    this.scene.events.off("shutdown", this.shutdownHandler);
    this.root.destroy();
  }

  /** Esc goes back to the night-end card; Enter / Space are the card's own. */
  private bindEscape(): () => void {
    if (typeof window === "undefined") return () => {};
    const handler = (event: KeyboardEvent) => {
      if (this.state !== "open") return;
      if (event.key !== "Escape" && event.code !== "Escape") return;
      event.preventDefault();
      this.close();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }

  private close(): void {
    if (!this.isOpen) return;
    playUiSfx(this.scene, "panelClose");
    const go = this.onClose;
    this.hide();
    go();
  }

  /**
   * Hide the screen but keep every board built. The report is per night, so
   * the same data is valid until the card goes: the next open is a show, not
   * a rebuild of the frame and its boards.
   */
  hide(): void {
    if (this.state !== "open") return;
    this.state = "hidden";
    this.unbindKeys();
    // An invisible container is not an input candidate in Phaser, so no tap
    // reaches a hidden board's tabs or Back button.
    this.root.setVisible(false);
  }

  /** Show a hidden report again, on its cover board, with its own Esc keys. */
  show(): void {
    if (this.state !== "hidden") return;
    this.state = "open";
    playUiSfx(this.scene, "panelOpen");
    // A reopened report starts on Overview again, like a fresh open: the card's
    // link is the report's cover, not the board the player last read.
    this.showTab("overview");
    this.root.setVisible(true);
    this.unbindKeys = this.bindEscape();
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
      case "buffs":
        return layoutNightReportBuffs(this.report);
      case "field":
        return this.report.field
          ? layoutNightReportField(this.report)
          : layoutNightReport(this.report);
      default:
        return layoutNightReport(this.report);
    }
  }

  /** What a board may call: its tabs switch boards, its Back button closes. */
  private paintCtx(): ReportPaintCtx {
    return {
      close: () => this.close(),
      showTab: (tab) => {
        playUiSfx(this.scene, "tab");
        this.showTab(tab);
      },
    };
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
        this.damageLayer = paintDamage(
          this.scene,
          this.report,
          damage,
          this.paintCtx(),
        );
        this.root.add(this.damageLayer);
      }
      return this.damageLayer;
    }
    if (tab === "spells") {
      const spells = this.report.spells;
      if (!spells) return null;
      if (!this.spellsLayer) {
        this.spellsLayer = paintSpells(
          this.scene,
          this.report,
          spells,
          this.paintCtx(),
        );
        this.root.add(this.spellsLayer);
      }
      return this.spellsLayer;
    }
    if (tab === "buffs") {
      const buffs = this.report.buffs;
      if (!buffs) return null;
      if (!this.buffsLayer) {
        this.buffsLayer = paintBuffs(
          this.scene,
          this.report,
          buffs,
          this.paintCtx(),
        );
        this.root.add(this.buffsLayer);
      }
      return this.buffsLayer;
    }
    const field = this.report.field;
    if (!field) return null;
    if (!this.fieldLayer) {
      this.fieldLayer = paintField(
        this.scene,
        this.report,
        field,
        this.paintCtx(),
      );
      this.root.add(this.fieldLayer);
    }
    return this.fieldLayer;
  }

  private showOnly(tab: ReportTab): void {
    this.overviewLayer?.setVisible(tab === "overview");
    this.damageLayer?.setVisible(tab === "damage");
    this.spellsLayer?.setVisible(tab === "spells");
    this.buffsLayer?.setVisible(tab === "buffs");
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
    this.overviewLayer = paintOverview(scene, this.report, this.paintCtx());
    root.add(this.overviewLayer);
    return root;
  }
}
