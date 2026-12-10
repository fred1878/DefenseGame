import type Phaser from "phaser";
import { GAME } from "../../config";
import type { NightLootSummary } from "../../gear/nightLootSummary";
import {
  buildNightReport,
  type NightReportCounters,
} from "../../gear/nightReportView";
import type { GearCatalog } from "../../gear/gearTypes";
import type { SaveGame } from "../../core/save/saveTypes";
import { uiPartKey } from "../../content/uiParts";
import { playUiSfx } from "../../audio/uiSfx";
import { runDefenseUiFactory } from "../../world/defenseWorldAddHook";
import {
  createTouchButton,
  type TouchButtonHandle,
} from "../touch/touchButton";
import { frameTouchButton, hasUiPart } from "../layout/uiFrame";
import {
  DgKit,
  fitText,
  setTextGlow,
  statLine,
  type Tap,
  type TapEvent,
} from "../gearPanel/dgPanelKit";
import type { CardLabel } from "../gearPanel/cardLabelAtlas";
import {
  nightDropCompare,
  nightDropRows,
  VERDICT_LABEL,
  VERDICT_PART,
  type NightDropRow,
  type NightTip,
} from "../gearPanel/nightDropView";
import { DG_THEME, hexToInt } from "../theme/dgTheme";
import {
  ROW_GAP,
  ROW_TEXT_RIGHT,
  TIP_H,
  layoutNightLootSummary,
  type NightSummaryLayout,
} from "./nightLootSummaryLayout";
import { NightReportPanel, type ReportTab } from "./NightReportPanel";
import {
  addButtonTapTarget,
  addTapTarget,
  type E2eTapTargets,
} from "./panelE2E";
import {
  VERDICT_COLOR,
  VERDICT_LINE,
  bindReturnKeys,
  coinValue,
  drawDivider,
  drawMedallion,
  paintDropRow,
  sectionLabel,
  statPlate,
  tipRow,
  wallValue,
  type DropRowView,
} from "./nightLootSummaryDraw";
export {
  layoutNightLootSummary,
  type NightSummaryLayout,
} from "./nightLootSummaryLayout";

/** Kept drops on a won night: rows with verdicts, compare tooltip and Equip (swap). */
export type NightDropsContext = {
  catalog: GearCatalog;
  getSave: () => SaveGame;
  /** Equip `uid` (a swap), persist, and return the new save. */
  equip: (uid: number) => SaveGame;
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
  private repairNote: Phaser.GameObjects.Text | null = null;
  private repairDone = false;
  private goldText: Phaser.GameObjects.Text | null = null;
  private goldTotal = 0;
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
    const paid = this.repair.run();
    this.repairDone = true;
    this.setRepairVisible(false);
    this.repairNote?.setText(this.noteAfterRepair(paid));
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

  /** The structure note after a tap: the losses stay, the bill becomes an outcome. */
  private noteAfterRepair(paid: number): string {
    const parts = (this.summary.structureNote ?? "")
      .split(" · ")
      .filter((p) => p.length > 0 && !p.startsWith("repair "));
    parts.push(paid > 0 ? `repaired for ${paid}g` : "not enough gold");
    return parts.join(" · ");
  }

  destroy(): void {
    if (this.tornDown) return;
    this.tornDown = true;
    this.unbindKeys();
    this.scene.events.off("shutdown", this.shutdownHandler);
    this.reportPanel?.destroy();
    this.reportPanel = null;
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
    const dropRows = extras.drops
      ? nightDropRows(
          extras.drops.catalog,
          extras.drops.getSave().gear,
          extras.drops.uids,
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

    kit.box(L.cardX, L.cardTop, L.cardW, L.cardH, {
      fill: DG_THEME.bgPanel,
      stroke: DG_THEME.accentGold,
      strokeWidth: 2,
      radius: 10,
      frame: "ornate",
    });
    drawMedallion(
      kit,
      L.centerX,
      L.cardTop + 2,
      summary.won ? "shield" : "flame",
      summary.won,
    );

    const title = kit
      .text(L.centerX, L.titleY, summary.headline, {
        size: 28,
        title: true,
        color: summary.won ? DG_THEME.accentGoldBright : "#FCA5A5",
        originX: 0.5,
      })
      .setStroke("#000000", 4);
    kit.whenTitleFontReady(() => fitText(title, summary.headline, L.innerW));
    kit
      .text(L.centerX, L.flavorY, summary.flavor, {
        size: 13,
        color: DG_THEME.textSecondary,
        originX: 0.5,
        wrap: L.innerW,
      })
      .setAlign("center");
    drawDivider(kit, L.centerX, L.dividerY, L.innerW);

    // Gold earned / total gold / wall plates.
    const sx = (i: number) => L.innerL + i * (L.stats.w + L.stats.gap);
    statPlate(
      kit,
      sx(0),
      L.stats,
      summary.won ? "GOLD EARNED" : "GOLD SALVAGED",
    );
    coinValue(
      kit,
      sx(0),
      L.stats,
      `+${summary.goldEarned}`,
      DG_THEME.statePositive,
    );
    statPlate(kit, sx(1), L.stats, "TOTAL GOLD");
    this.goldTotal = summary.goldTotal;
    this.goldText = coinValue(
      kit,
      sx(1),
      L.stats,
      `${summary.goldTotal}`,
      DG_THEME.accentGoldBright,
    );
    statPlate(kit, sx(2), L.stats, "WALL");
    wallValue(kit, sx(2), L.stats, summary);

    sectionLabel(kit, L.innerL, L.spoilsY, "SPOILS OF THE NIGHT");
    kit.label(
      L.innerL + L.innerW,
      L.spoilsY + 6,
      dropRows ? "tap i to compare" : "",
      { size: 11, color: DG_THEME.textMuted, originX: 1, originY: 0.5 },
    );

    this.spoils(kit, L, summary, dropRows, fallbackRows);

    if (L.soldY !== null && summary.soldNote) {
      kit.icon(L.innerL + 10, L.soldY + 10, "coins", 16, DG_THEME.accentGold);
      kit.text(L.innerL + 24, L.soldY + 10, summary.soldNote, {
        size: 12,
        color: "#FCD34D",
        originY: 0.5,
        wrap: L.innerW - 24,
      });
    }

    if (summary.structureNote) {
      this.repairNote = this.structureLine(kit, L, summary.structureNote);
    }

    if (L.tips) {
      sectionLabel(kit, L.innerL, L.tips.headerY, "TIPS");
      tips.forEach((tip, i) => {
        const y = (L.tips?.y ?? 0) + i * (TIP_H + ROW_GAP);
        tipRow(kit, L.innerL, y, L.innerW, tip);
      });
    }

    if (L.reportRow) this.reportLink(kit, L, L.reportRow.y, L.reportRow.h);

    const repairBtn =
      L.repair && this.repair
        ? this.repairOffer(L.repair, this.repair.cost)
        : null;

    const returnBtn = createTouchButton(
      scene,
      L.centerX,
      L.button.y,
      "Back to Town",
      () => this.returnToTown(),
      {
        width: L.button.w,
        height: L.button.h,
        depth: 410,
        fontSize: "22px",
        fillColor: hexToInt(DG_THEME.buttonNeutral),
        strokeColor: hexToInt(DG_THEME.accentGold),
        tapPadding: 4,
      },
    );
    frameTouchButton(scene, returnBtn.container, "btn", L.button.w, L.button.h);
    returnBtn.container.setData("testid", "defense-return-to-town");
    kit.label(L.centerX, L.hintY, "Enter or Space", {
      size: 11,
      color: DG_THEME.textMuted,
      originX: 0.5,
    });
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
      kit.box(L.innerL, L.emptyY, L.innerW, 56, {
        fill: DG_THEME.bgSlot,
        stroke: DG_THEME.borderIron,
        radius: 8,
        frame: "dark",
      });
      kit.icon(L.innerL + 34, L.emptyY + 28, "lock", 24, DG_THEME.textMuted);
      kit.label(
        L.innerL + 62,
        L.emptyY + 28,
        summary.emptyLootText ?? "No loot this night.",
        { size: 14, color: DG_THEME.textSecondary, originY: 0.5 },
      );
      return;
    }
    if (dropRows) {
      dropRows.forEach((row, i) => {
        const y = L.rows.y + i * (L.rows.h + L.rows.gap);
        this.rows.push(this.dropRow(kit, L, y, row));
      });
      return;
    }
    fallbackRows.forEach((item, i) => {
      const y = L.rows.y + i * (L.rows.h + L.rows.gap);
      kit.box(L.innerL, y, L.innerW, L.rows.h, {
        fill: DG_THEME.bgSlot,
        radius: 8,
        frame: "dark",
      });
      kit.label(L.innerL + 16, y + L.rows.h / 2, `• ${item.name}`, {
        size: 16,
        color: item.color,
        originY: 0.5,
      });
    });
  }

  /** The structure line under the spoils: losses and the repair bill. */
  private structureLine(
    kit: DgKit,
    L: NightSummaryLayout,
    note: string,
  ): Phaser.GameObjects.Text | null {
    if (L.structuresY === null) return null;
    kit.icon(
      L.innerL + 10,
      L.structuresY + 10,
      "shield",
      16,
      DG_THEME.accentGold,
    );
    return kit.text(L.innerL + 24, L.structuresY + 10, note, {
      size: 12,
      color: "#FCD34D",
      originY: 0.5,
      wrap: L.innerW - 24,
    });
  }

  /** The card's "Repair all" button: pays the bill and rewrites the note. */
  private repairOffer(
    slot: { y: number; w: number; h: number },
    cost: number,
  ): TouchButtonHandle {
    const btn = createTouchButton(
      this.scene,
      GAME.width / 2,
      slot.y + slot.h / 2,
      `Repair all · ${cost}g`,
      () => this.repairAll(),
      {
        width: slot.w,
        height: slot.h,
        depth: 410,
        fontSize: "20px",
        fillColor: hexToInt(DG_THEME.statePositive),
        strokeColor: hexToInt(DG_THEME.accentGold),
        tapPadding: 4,
      },
    );
    frameTouchButton(this.scene, btn.container, "btnGreen", slot.w, slot.h);
    btn.container.setData("testid", "defense-repair-all");
    return btn;
  }

  /** The card's "Night report" row: the report screen's own link inside the card. */
  private reportLink(
    kit: DgKit,
    L: NightSummaryLayout,
    y: number,
    h: number,
  ): void {
    kit.box(L.innerL, y, L.innerW, h, {
      fill: DG_THEME.bgSlot,
      radius: 6,
      frame: "dark",
    });
    // A two-page book, the report's mark: no icon-strip glyph for it in-game.
    const gold = hexToInt(DG_THEME.accentGold);
    const g = this.scene.add.graphics();
    const gx = L.innerL + 14;
    const gy = y + h / 2 - 5;
    g.fillStyle(gold, 1);
    g.fillRect(gx, gy, 5, 10);
    g.fillRect(gx + 6, gy, 5, 10);
    g.fillStyle(0x000000, 1).fillRect(gx + 5, gy, 1, 10);
    kit.root.add(g);
    kit.label(L.innerL + 28, y + h / 2, "NIGHT REPORT", {
      size: 10,
      bold: true,
      letterSpacing: 1.2,
      color: DG_THEME.accentGold,
      originY: 0.5,
    });
    kit.label(L.innerL + L.innerW - 14, y + h / 2, "›", {
      size: 16,
      color: DG_THEME.accentGold,
      originX: 1,
      originY: 0.5,
    });
    const tap = kit.tap(L.innerL, y, L.innerW, h, () => this.openReport());
    tap.zone.setData("testid", "defense-night-report-link");
    this.reportTap = tap;
  }

  /**
   * Swap the card for the report screen; the report's Back returns here. The
   * report is kept from its first open: the night's data does not change, so a
   * later open shows the built screen instead of building every board again.
   */
  openReport(): void {
    if (!this.reportCounters || this.reportPanel?.isOpen || this.tornDown) {
      return;
    }
    playUiSfx(this.scene, "click");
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

  private dropRow(
    kit: DgKit,
    L: NightSummaryLayout,
    y: number,
    row: NightDropRow,
  ): DropRowView {
    const x = L.innerL;
    const h = L.rows.h;
    const box = kit.box(x, y, L.innerW, h, {
      fill: DG_THEME.bgSlot,
      radius: 8,
      frame: "dark",
    });
    kit.box(x + 8, y + 8, 48, 48, {
      fill: DG_THEME.bgSlot,
      stroke: row.color,
      strokeWidth: 2,
      radius: 6,
      frame: "slot",
    });
    if (row.glow) {
      const halo = this.scene.add.graphics();
      kit.root.add(halo);
      const glow = hexToInt(row.color);
      halo.lineStyle(4, glow, 0.16).strokeRoundedRect(x + 4, y + 4, 56, 56, 8);
      halo.lineStyle(2, glow, 0.45).strokeRoundedRect(x + 7, y + 7, 50, 50, 7);
    }
    kit.icon(x + 32, y + 32, row.tile.icon, 28);
    // A glowing name needs the canvas pixel halo, which only a Text can draw.
    const name = kit.text(x + 66, y + 9, "", {
      size: 15,
      title: true,
      color: row.color,
    });
    const sub: CardLabel = kit.label(x + 66, y + 29, "", {
      size: 11,
      color: DG_THEME.textMuted,
    });
    // Stat line: runs grow to fit the item, so a long unique never loses a
    // stat to a fixed pool; what does not fit keeps its readable head and the
    // line ends in "…".
    const stats = statLine(kit, 12, sub.obj);
    const vx = x + 296;
    const verdict = hasUiPart(this.scene, VERDICT_PART.better)
      ? this.scene.add.image(vx, y + 26, uiPartKey(VERDICT_PART.better))
      : null;
    if (verdict) kit.root.add(verdict);
    const verdictLabel: CardLabel = kit.label(vx, y + 53, "", {
      size: 10,
      bold: true,
      originX: 0.5,
      originY: 0.5,
      letterSpacing: 1,
    });
    // "i" compare button: dark disc, gold ring, pixel "i".
    const ix = x + 344;
    const ring = this.scene.add.graphics();
    ring.fillStyle(0x1a1613, 1).fillCircle(ix, y + 32, 17);
    ring
      .lineStyle(2, hexToInt(DG_THEME.accentGold), 1)
      .strokeCircle(ix, y + 32, 17);
    kit.root.add(ring);
    if (hasUiPart(this.scene, "dg-info-i")) {
      kit.root.add(
        this.scene.add
          .image(ix, y + 32, uiPartKey("dg-info-i"))
          .setDisplaySize(10, 24),
      );
    } else {
      kit.label(ix, y + 32, "i", {
        size: 18,
        title: true,
        color: DG_THEME.accentGold,
        originX: 0.5,
        originY: 0.5,
      });
    }
    const uid = row.uid;
    const info = kit.tap(ix - 22, y + 4, 44, h - 8, () => {
      playUiSfx(this.scene, "click");
      if (this.tip?.uid === uid && this.tip.pinned) this.hideTip();
      else this.showTip(uid, true);
    });
    info.zone.on("pointerover", () => {
      if (!this.tip) this.showTip(uid, false);
    });
    info.zone.on("pointerout", () => {
      if (this.tip && !this.tip.pinned && this.tip.uid === uid) this.hideTip();
    });
    const equip = kit.button(
      x + 368,
      y + 12,
      90,
      40,
      "Equip",
      "equip",
      null,
      () => this.equip(uid),
      { size: 15 },
    );
    const view: DropRowView = {
      uid,
      box,
      name,
      sub,
      stat: {
        line: stats,
        x: x + 66,
        y: y + 44,
        right: x + ROW_TEXT_RIGHT,
      },
      verdict,
      verdictLabel,
      info,
      equip,
    };
    paintDropRow(view, row);
    return view;
  }

  private equip(uid: number): void {
    const ctx = this.drops;
    if (!ctx || this.tornDown) return;
    const before = ctx.getSave();
    const next = ctx.equip(uid);
    if (next.gear !== before.gear) playUiSfx(this.scene, "equip");
    this.hideTip();
    this.refreshRows();
  }

  private refreshRows(): void {
    const ctx = this.drops;
    if (!ctx) return;
    const rows = nightDropRows(ctx.catalog, ctx.getSave().gear, ctx.uids);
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
  private showTip(uid: number, pinned: boolean): void {
    const ctx = this.drops;
    if (!ctx || this.tornDown) return;
    this.hideTip();
    const view = this.rows.find((r) => r.uid === uid);
    if (!view) return;
    const save = ctx.getSave();
    const row = nightDropRows(ctx.catalog, save.gear, [uid])[0];
    if (!row) return;
    const cmp = nightDropCompare(ctx.catalog, save.gear, uid);
    const scene = this.scene;
    const layer = scene.add.container(0, 0);
    this.root.add(layer);
    const buttons: { id: string; tap: Tap }[] = [];
    this.tip = { layer, uid, pinned, buttons };
    // Hide the card's buttons (they sit above it) while the tooltip is up.
    this.returnBtn.container.setVisible(false).disableInteractive();
    this.setRepairVisible(false);
    const kit = new DgKit(scene, layer);
    // The game runs with `topOnly` off, so every zone at the pointer gets the
    // event unless one stops it. The tooltip's own zones take the tap first:
    // otherwise a tap meant to close/read the tooltip also reaches the row's
    // "i" or Equip button underneath it.
    if (pinned) {
      kit.tap(0, 0, GAME.width, GAME.height, (event?: TapEvent) => {
        event?.stopPropagation?.();
        this.hideTip();
      });
    }
    const shown = cmp.rows.slice(0, 10);
    const w = 508;
    const x = 16;
    const h = 150 + Math.max(1, shown.length) * 24 + (pinned ? 70 : 0);
    const below = view.box.y + view.box.h + 8;
    const top =
      below + h <= GAME.height - 8 ? below : Math.max(8, view.box.y - 8 - h);
    kit.box(x, top, w, h, {
      fill: DG_THEME.bgPanel,
      stroke: DG_THEME.accentGold,
      strokeWidth: 2,
      radius: 10,
      frame: "ornate",
    });
    // Swallow taps on the card body (and keep them off the row buttons under
    // it) so only outside taps close it.
    if (pinned) {
      kit.tap(x, top, w, h, (event?: TapEvent) => {
        event?.stopPropagation?.();
      });
    }
    const lx = x + 120;
    const rx = x + w - 120;
    kit.label(lx, top + 22, cmp.title.toUpperCase(), {
      size: 10,
      bold: true,
      color: DG_THEME.accentGold,
      originX: 0.5,
      letterSpacing: 1,
    });
    kit.label(rx, top + 22, row.equipped ? "WORN NOW" : "NEW DROP", {
      size: 10,
      bold: true,
      color: DG_THEME.accentGold,
      originX: 0.5,
      letterSpacing: 1,
    });
    const against = kit.label(lx, top + 42, cmp.against, {
      size: 14,
      title: true,
      color: cmp.againstColor,
      originX: 0.5,
    });
    against.fit(cmp.against, 200);
    const mine = kit.text(rx, top + 42, row.name, {
      size: 14,
      title: true,
      color: row.color,
      originX: 0.5,
    });
    setTextGlow(mine, row.color, row.glow);
    fitText(mine, row.name, 200);
    kit.label(x + w / 2, top + 44, "vs", {
      size: 12,
      color: DG_THEME.textMuted,
      originX: 0.5,
    });
    let y = top + 76;
    const col = {
      label: x + 24,
      now: x + 300,
      next: x + 380,
      change: x + w - 24,
    };
    for (const [text, cx, ox] of [
      ["STAT", col.label, 0],
      ["NOW", col.now, 1],
      ["NEW", col.next, 1],
      ["CHANGE", col.change, 1],
    ] as const) {
      kit.label(cx, y, text, {
        size: 10,
        bold: true,
        color: DG_THEME.accentGold,
        originX: ox,
      });
    }
    y += 22;
    if (shown.length === 0) {
      kit.label(col.label, y, "No stat changes.", {
        size: 13,
        color: DG_THEME.textSecondary,
      });
      y += 24;
    }
    for (const r of shown) {
      const c = r.better ? DG_THEME.statePositive : DG_THEME.stateNegative;
      kit.label(col.label, y, r.label, {
        size: 13,
        color: DG_THEME.textPrimary,
      });
      kit.label(col.now, y, r.from, {
        size: 13,
        color: DG_THEME.textSecondary,
        originX: 1,
      });
      kit.label(col.next, y, r.to, { size: 13, color: c, originX: 1 });
      kit.label(col.change, y, r.delta, { size: 13, color: c, originX: 1 });
      y += 24;
    }
    y += 8;
    const verdict = row.equipped ? null : row.verdict;
    kit.text(
      col.label,
      y,
      verdict
        ? `${VERDICT_LABEL[verdict]}. ${VERDICT_LINE[verdict]}`
        : "Worn now. Equipping another drop swaps it back to the bag.",
      {
        size: 13,
        color: verdict ? VERDICT_COLOR[verdict] : DG_THEME.textSecondary,
        wrap: w - 48,
      },
    );
    if (pinned) {
      const by = top + h - 62;
      const bw = (w - 48 - 12) / 2;
      if (row.equipped) {
        const close = kit.button(
          x + 24,
          by,
          w - 48,
          44,
          "Close",
          "neutral",
          null,
          () => this.hideTip(),
          { size: 16 },
        );
        buttons.push({ id: "defense-drop-tip-dismiss", tap: close.tap });
      } else {
        const keep = kit.button(
          x + 24,
          by,
          bw,
          44,
          "Keep current",
          "neutral",
          null,
          () => this.hideTip(),
          { size: 16 },
        );
        buttons.push({ id: "defense-drop-tip-dismiss", tap: keep.tap });
        const equip = kit.button(
          x + 36 + bw,
          by,
          bw,
          44,
          "Equip",
          "equip",
          null,
          () => this.equip(uid),
          { size: 16 },
        );
        buttons.push({ id: "defense-drop-tip-equip", tap: equip.tap });
      }
    }
  }
}
