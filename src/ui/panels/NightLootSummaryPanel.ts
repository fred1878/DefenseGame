import type Phaser from "phaser";
import { GAME } from "../../config";
import type { NightLootSummary } from "../../gear/nightLootSummary";
import {
  buildNightReport,
  type NightReportCounters,
} from "../../gear/nightReportView";
import type { EquipSlot, GearCatalog } from "../../gear/gearTypes";
import type { SaveGame } from "../../core/save/saveTypes";
import { relicSlotUnlocked } from "../../systems/permanents";
import { playUiSfx } from "../../audio/uiSfx";
import { runDefenseUiFactory } from "../../world/defenseWorldAddHook";
import type { TouchButtonHandle } from "../touch/touchButton";
import { DgKit, type Tap } from "../gearPanel/dgPanelKit";
import {
  nightDropCompare,
  nightDropRows,
  type NightDropRow,
  type NightTip,
} from "../gearPanel/nightDropView";
import { DG_THEME } from "../theme/dgTheme";
import { createCodexToast, type CodexToast } from "../gearPanel/codexToast";
import {
  layoutNightLootSummary,
  type NightSummaryLayout,
} from "./nightLootSummaryLayout";
import {
  noteAfterRepair,
  paintCardHead,
  paintEmptySpoils,
  paintItemRows,
  paintRepairButton,
  paintReportLink,
  paintReturnButton,
  paintSoldNote,
  paintSpoilsHeader,
  paintStatPlates,
  paintStructureLine,
  paintTips,
} from "./nightLootSummaryCard";
import { type DropRowHooks, paintDropRowView } from "./nightLootSummaryRows";
import { type CompareTipResult, paintCompareTip } from "./nightLootSummaryTip";
import { NightReportPanel, type ReportTab } from "./NightReportPanel";
import {
  addButtonTapTarget,
  addTapTarget,
  type E2eTapTargets,
} from "./panelE2E";
import {
  bindReturnKeys,
  type DropRowView,
  paintDropRow,
} from "./nightLootSummaryDraw";
export {
  layoutNightLootSummary,
  type NightSummaryLayout,
} from "./nightLootSummaryLayout";

/** Kept drops on a won night: rows with verdicts, compare tooltip and Equip (swap). */
export type NightDropsContext = {
  catalog: GearCatalog;
  getSave: () => SaveGame;
  /** Equip `uid` (a swap) into `slot` when chosen, persist, and return the save. */
  equip: (uid: number, slot?: EquipSlot) => SaveGame;
  uids: readonly number[];
};

export type NightSummaryExtras = {
  drops?: NightDropsContext;
  /** Lost-night Tips (from {@link nightLossTips}). */
  tips?: readonly NightTip[];
  /** Run counters: with these the card links to the night report screen. */
  report?: NightReportCounters;
  /**
   * "Repair all" on the card: the bill now, and the action that pays it and
   * returns the gold paid (0 when it could not pay). The offer shows only when
   * `cost` is at most the card's total gold.
   */
  repair?: { cost: number; run: () => number };
  /** Toast for uniques this night added to the codex (empty/none: no toast). */
  codexNotice?: string;
};

/**
 * Campaign night-end overlay (DG Theme): result medallion, gold / total / wall
 * plates, the night's kept drops (verdict, compare tooltip, Equip swap), the
 * auto-sold note, Tips on a lost night, and Back to Town (Enter / Space).
 * Built once; Equip only re-texts the rows, so the panel stays cheap to draw.
 */
export class NightLootSummaryPanel {
  readonly root: Phaser.GameObjects.Container;
  readonly returnBtn: TouchButtonHandle;
  /** "Repair all" offer, or null when the card has nothing to repair. */
  readonly repairBtn: TouchButtonHandle | null;
  private tornDown = false;
  private readonly unbindKeys: () => void;
  private readonly shutdownHandler: () => void;
  private readonly scene: Phaser.Scene;
  private readonly onReturnToTown: () => void;
  private readonly rows: DropRowView[] = [];
  private readonly drops: NightDropsContext | undefined;
  private readonly summary: NightLootSummary;
  private readonly reportCounters: NightReportCounters | undefined;
  private reportPanel: NightReportPanel | null = null;
  private reportTap: Tap | null = null;
  private repair: { cost: number; run: () => number } | null = null;
  private codexToast: CodexToast | null = null;
  private repairNote: Phaser.GameObjects.Text | null = null;
  private repairDone = false;
  private goldText: Phaser.GameObjects.Text | null = null;
  private goldTotal = 0;
  private layout!: NightSummaryLayout;
  private tip: {
    layer: Phaser.GameObjects.Container;
    uid: number;
    pinned: boolean;
    /** The pinned tooltip's own action buttons (e2e taps; none while hovering). */
    buttons: { id: string; tap: Tap }[];
  } | null = null;

  constructor(
    scene: Phaser.Scene,
    summary: NightLootSummary,
    onReturnToTown: () => void,
    extras: NightSummaryExtras = {},
  ) {
    this.scene = scene;
    this.onReturnToTown = onReturnToTown;
    this.drops = extras.drops;
    this.summary = summary;
    this.reportCounters = extras.report;
    const built = runDefenseUiFactory(scene, () => this.build(summary, extras));
    this.root = built.root;
    this.returnBtn = built.returnBtn;
    this.repairBtn = built.repairBtn;
    this.unbindKeys = bindReturnKeys(
      () => this.returnToTown(),
      () => this.tornDown,
    );
    this.shutdownHandler = () => this.destroy();
    scene.events.once("shutdown", this.shutdownHandler);
  }

  /** Screen centres of a drop row's "i" and Equip (e2e / screenshots). */
  dropTargets(): {
    uid: number;
    info: { x: number; y: number };
    equip: { x: number; y: number };
  }[] {
    return this.rows.map((r) => ({
      uid: r.uid,
      info: r.info.center(),
      equip: r.equip.tap.center(),
    }));
  }

  /** Open the compare tooltip for a kept drop (same as tapping its "i"). */
  openCompare(uid: number): void {
    this.showTip(uid, true);
  }

  /** e2e taps: the card's rows and report link, or the open report's tabs and Back. */
  e2eTapTargets(out: E2eTapTargets): void {
    if (this.tornDown) return;
    if (this.reportPanel?.isOpen) {
      this.reportPanel.e2eTapTargets(out);
      return;
    }
    addTapTarget(out, "defense-night-report-link", this.reportTap, {
      requireVisible: true,
    });
    for (const row of this.rows) {
      addTapTarget(out, `defense-drop-info-${row.uid}`, row.info, {
        requireVisible: true,
      });
      addTapTarget(out, `defense-drop-equip-${row.uid}`, row.equip.tap, {
        requireVisible: true,
      });
    }
    for (const button of this.tip?.buttons ?? []) {
      addTapTarget(out, button.id, button.tap, { requireVisible: true });
    }
    this.addRepairTarget(out);
  }

  /** e2e tap for the repair offer, until it has been paid. */
  private addRepairTarget(out: E2eTapTargets): void {
    if (this.repairDone) return;
    addButtonTapTarget(out, "defense-repair-all", this.repairBtn?.container);
  }

  /** Which report board is showing, or null when the card is up. */
  e2eReportBoard(): ReportTab | null {
    return this.reportPanel?.isOpen ? this.reportPanel.board() : null;
  }

  /** E2E capture: hide loot chrome so defense-world clips stay clean. */
  e2eHideForCapture(): void {
    this.hideTip();
    this.root.setVisible(false);
    this.returnBtn.container.setVisible(false).disableInteractive();
    this.reportPanel?.e2eHideForCapture();
  }

  private returnToTown(): void {
    if (this.tornDown) return;
    playUiSfx(this.scene, "panelClose");
    const go = this.onReturnToTown;
    this.destroy();
    go();
  }

  /**
   * Pay the repair bill once. The note always changes, so a tap that cannot
   * pay says why instead of doing nothing.
   */
  repairAll(): void {
    if (this.tornDown || this.repairDone || !this.repair) return;
    playUiSfx(this.scene, "click");
    const paid = this.repair.run();
    this.repairDone = true;
    this.setRepairVisible(false);
    this.repairNote?.setText(noteAfterRepair(this.summary, paid));
    if (paid > 0) {
      this.goldTotal -= paid;
      this.goldText?.setText(`${this.goldTotal}`);
    }
  }

  /** Show or hide the offer; never shown again once it is paid or failed. */
  private setRepairVisible(visible: boolean): void {
    const btn = this.repairBtn;
    if (!btn || (visible && this.repairDone)) return;
    btn.container.setVisible(visible);
    if (visible) btn.container.setInteractive();
    else btn.container.disableInteractive();
  }

  destroy(): void {
    if (this.tornDown) return;
    this.tornDown = true;
    this.unbindKeys();
    this.scene.events.off("shutdown", this.shutdownHandler);
    this.reportPanel?.destroy();
    this.reportPanel = null;
    this.codexToast?.destroy();
    this.codexToast = null;
    this.root.destroy();
    if (this.returnBtn.container.active !== false) {
      this.returnBtn.container.destroy();
    }
    if (this.repairBtn && this.repairBtn.container.active !== false) {
      this.repairBtn.container.destroy();
    }
  }

  private build(
    summary: NightLootSummary,
    extras: NightSummaryExtras,
  ): {
    root: Phaser.GameObjects.Container;
    returnBtn: TouchButtonHandle;
    repairBtn: TouchButtonHandle | null;
  } {
    const scene = this.scene;
    // Only offer the repair when the player can pay: a tap that fails must not
    // be possible. The bill stays on the note, so the cost is still visible.
    const offer = extras.repair;
    this.repair =
      offer && offer.cost > 0 && offer.cost <= summary.goldTotal ? offer : null;
    const root = scene.add.container(0, 0).setDepth(400).setScrollFactor(0);
    root.setData("testid", "defense-night-summary");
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
    const dropsSave = extras.drops?.getSave();
    const dropRows =
      extras.drops && dropsSave
        ? nightDropRows(
            extras.drops.catalog,
            dropsSave.gear,
            extras.drops.uids,
            dropsSave.night,
            relicSlotUnlocked(dropsSave),
          )
        : null;
    const fallbackRows = summary.items.filter((i) => !i.sold);
    const tips = summary.won ? [] : (extras.tips ?? []);
    const L = layoutNightLootSummary(summary, {
      rows: dropRows ? dropRows.length : fallbackRows.length,
      tips: tips.length,
      report: !!this.reportCounters,
      repair: this.repair !== null,
    });
    this.layout = L;

    kit.box(L.cardX, L.cardTop, L.cardW, L.cardH, {
      fill: DG_THEME.bgPanel,
      stroke: DG_THEME.accentGold,
      strokeWidth: 2,
      radius: 10,
      frame: "ornate",
    });
    paintCardHead(kit, L, summary);

    // Gold earned / total gold / wall plates.
    this.goldTotal = summary.goldTotal;
    this.goldText = paintStatPlates(kit, L, summary);

    paintSpoilsHeader(kit, L, dropRows !== null);
    this.spoils(kit, L, summary, dropRows, fallbackRows);

    paintSoldNote(kit, L, summary);
    if (summary.structureNote) {
      this.repairNote = paintStructureLine(kit, L, summary.structureNote);
    }
    if (tips.length > 0) paintTips(kit, L, tips);

    if (L.reportRow) {
      this.reportTap = paintReportLink(
        scene,
        kit,
        L,
        L.reportRow.y,
        L.reportRow.h,
        () => this.openReport(),
      );
    }

    const repairBtn =
      L.repair && this.repair
        ? paintRepairButton(scene, L.repair, this.repair.cost, () =>
            this.repairAll(),
          )
        : null;

    const returnBtn = paintReturnButton(scene, L, () => this.returnToTown());
    if (extras.codexNotice) {
      this.codexToast = createCodexToast(kit, {
        x: 70,
        y: 8,
        w: 400,
        h: 40,
      });
      this.codexToast.show(extras.codexNotice);
    }
    return { root, returnBtn, repairBtn };
  }

  /** The spoils block: the empty note, the drop rows, or plain item names. */
  private spoils(
    kit: DgKit,
    L: NightSummaryLayout,
    summary: NightLootSummary,
    dropRows: NightDropRow[] | null,
    fallbackRows: NightLootSummary["items"],
  ): void {
    if (L.emptyY !== null) {
      paintEmptySpoils(kit, L, summary);
      return;
    }
    if (dropRows) {
      dropRows.forEach((row, i) => {
        const y = L.rows.y + i * (L.rows.h + L.rows.gap);
        this.rows.push(
          paintDropRowView(this.scene, kit, {
            x: L.innerL,
            y,
            w: L.innerW,
            h: L.rows.h,
            row,
            hooks: this.rowHooks,
          }),
        );
      });
      return;
    }
    paintItemRows(kit, L, fallbackRows);
  }

  /** What a row's zones report back: hover, the "i" pin, and Equip. */
  private readonly rowHooks: DropRowHooks = {
    onInfoTap: (uid: number): void => {
      playUiSfx(this.scene, "click");
      if (this.tip?.uid === uid && this.tip.pinned) this.hideTip();
      else this.showTip(uid, true);
    },
    onInfoOver: (uid: number): void => {
      if (!this.tip) this.showTip(uid, false);
    },
    onInfoOut: (uid: number): void => {
      if (this.tip && !this.tip.pinned && this.tip.uid === uid) this.hideTip();
    },
    onEquip: (uid: number): void => {
      this.equip(uid);
    },
  };

  /**
   * Swap the card for the report screen; the report's Back returns here. The
   * report is kept from its first open: the night's data does not change, so a
   * later open shows the built screen instead of building every board again.
   */
  openReport(): void {
    if (!this.reportCounters || this.reportPanel?.isOpen || this.tornDown) {
      return;
    }
    playUiSfx(this.scene, "panelOpen");
    this.hideTip();
    this.root.setVisible(false);
    this.returnBtn.container.setVisible(false).disableInteractive();
    this.setRepairVisible(false);
    if (this.reportPanel) {
      this.reportPanel.show();
      return;
    }
    this.reportPanel = new NightReportPanel(
      this.scene,
      buildNightReport(this.summary, this.reportCounters),
      () => this.closeReport(),
    );
  }

  /** Back from the report, which hid itself first: the card comes back. */
  private closeReport(): void {
    if (this.tornDown) return;
    this.root.setVisible(true);
    this.returnBtn.container.setVisible(true).setInteractive();
    this.setRepairVisible(true);
  }

  private equip(uid: number, slot?: EquipSlot): void {
    const ctx = this.drops;
    if (!ctx || this.tornDown) return;
    const before = ctx.getSave();
    const next = ctx.equip(uid, slot);
    if (next.gear !== before.gear) playUiSfx(this.scene, "equip");
    this.hideTip();
    this.refreshRows();
  }

  private refreshRows(): void {
    const ctx = this.drops;
    if (!ctx) return;
    const save = ctx.getSave();
    const rows = nightDropRows(
      ctx.catalog,
      save.gear,
      ctx.uids,
      save.night,
      relicSlotUnlocked(save),
    );
    for (const view of this.rows) {
      const row = rows.find((r) => r.uid === view.uid);
      if (row) paintDropRow(view, row);
    }
  }

  private hideTip(): void {
    if (!this.tip) return;
    this.tip.layer.destroy();
    this.tip = null;
    this.returnBtn.container.setVisible(true).setInteractive();
    this.setRepairVisible(true);
  }

  /** Compare tooltip for a drop; pinned (tap) adds buttons + tap-outside close. */
  private showTip(
    uid: number,
    pinned: boolean,
    compareSlot: EquipSlot | null = null,
  ): void {
    const ctx = this.drops;
    if (!ctx || this.tornDown) return;
    this.hideTip();
    const view = this.rows.find((r) => r.uid === uid);
    if (!view) return;
    const save = ctx.getSave();
    const relicUnlocked = relicSlotUnlocked(save);
    const row = nightDropRows(
      ctx.catalog,
      save.gear,
      [uid],
      save.night,
      relicUnlocked,
    )[0];
    if (!row) return;
    const cmp = nightDropCompare(
      ctx.catalog,
      save.gear,
      uid,
      save.night,
      compareSlot,
      relicUnlocked,
    );
    // Equip goes into the slot the tooltip compared against (single-slot items
    // and worn drops have no choices, so Equip uses its default target).
    const chosen = cmp.slots?.find((option) => option.selected)?.slot;
    const scene = this.scene;
    const layer = scene.add.container(0, 0);
    this.root.add(layer);
    const kit = new DgKit(scene, layer);
    const painted = paintCompareTip(
      kit,
      { view, row, cmp, pinned },
      {
        onClose: () => {
          playUiSfx(this.scene, "click");
          this.hideTip();
        },
        onEquip: () => this.equip(uid, chosen),
        onCompareSlot: (slot) => {
          playUiSfx(this.scene, "click");
          this.showTip(uid, pinned, slot);
        },
      },
    );
    this.tip = { layer, uid, pinned, buttons: painted.buttons };
    this.hideButtonsUnder(painted.box);
  }

  /**
   * The card's buttons sit above the tooltip layer, so hide only the ones the
   * tooltip covers. A tooltip that opens above its row leaves Back to Town up.
   */
  private hideButtonsUnder(box: CompareTipResult["box"]): void {
    const L = this.layout;
    const hit = (x: number, y: number, w: number, h: number): boolean =>
      box.x < x + w && box.x + box.w > x && box.y < y + h && box.y + box.h > y;
    if (hit(L.centerX - L.button.w / 2, L.button.y, L.button.w, L.button.h)) {
      this.returnBtn.container.setVisible(false).disableInteractive();
    }
    if (L.repair && hit(L.innerL, L.repair.y, L.repair.w, L.repair.h)) {
      this.setRepairVisible(false);
    }
  }
}
