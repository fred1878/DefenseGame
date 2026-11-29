import type Phaser from "phaser";
import { GAME } from "../../config";
import type { NightLootSummary } from "../../gear/nightLootSummary";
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
import { DgKit, fitText, setTextGlow, statLine } from "../gearPanel/dgPanelKit";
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
  NIGHT_ROW_H,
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
  private tornDown = false;
  private readonly unbindKeys: () => void;
  private readonly shutdownHandler: () => void;
  private readonly scene: Phaser.Scene;
  private readonly onReturnToTown: () => void;
  private readonly rows: DropRowView[] = [];
  private readonly drops: NightDropsContext | undefined;
  private tip: {
    layer: Phaser.GameObjects.Container;
    uid: number;
    pinned: boolean;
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
    const built = runDefenseUiFactory(scene, () => this.build(summary, extras));
    this.root = built.root;
    this.returnBtn = built.returnBtn;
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

  private returnToTown(): void {
    if (this.tornDown) return;
    const go = this.onReturnToTown;
    this.destroy();
    go();
  }

  destroy(): void {
    if (this.tornDown) return;
    this.tornDown = true;
    this.unbindKeys();
    this.scene.events.off("shutdown", this.shutdownHandler);
    this.root.destroy();
    if (this.returnBtn.container.active !== false) {
      this.returnBtn.container.destroy();
    }
  }

  private build(
    summary: NightLootSummary,
    extras: NightSummaryExtras,
  ): { root: Phaser.GameObjects.Container; returnBtn: TouchButtonHandle } {
    const scene = this.scene;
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
    coinValue(
      kit,
      sx(1),
      L.stats,
      `${summary.goldTotal}`,
      DG_THEME.accentGoldBright,
    );
    statPlate(kit, sx(2), L.stats, "WALL");
    wallValue(kit, sx(2), L.stats, summary);

    if (L.vigilY !== null && summary.vigilNote) {
      kit.icon(
        L.innerL + 10,
        L.vigilY + 10,
        "sparkles",
        16,
        DG_THEME.accentGoldBright,
      );
      kit.text(L.innerL + 24, L.vigilY + 10, summary.vigilNote, {
        size: 12,
        color: DG_THEME.accentGoldBright,
        originY: 0.5,
        wrap: L.innerW - 24,
      });
    }

    sectionLabel(kit, L.innerL, L.spoilsY, "SPOILS OF THE NIGHT");
    const count = dropRows ? dropRows.length : fallbackRows.length;
    kit.text(
      L.innerL + L.innerW,
      L.spoilsY + 6,
      count === 0
        ? "0 drops"
        : `${count} ${count === 1 ? "drop" : "drops"}${dropRows ? " · tap i to compare" : ""}`,
      { size: 11, color: DG_THEME.textMuted, originX: 1, originY: 0.5 },
    );

    if (L.emptyY !== null) {
      kit.box(L.innerL, L.emptyY, L.innerW, 56, {
        fill: DG_THEME.bgSlot,
        stroke: DG_THEME.borderIron,
        radius: 8,
        frame: "dark",
      });
      kit.icon(L.innerL + 34, L.emptyY + 28, "lock", 24, DG_THEME.textMuted);
      kit.text(
        L.innerL + 62,
        L.emptyY + 28,
        summary.emptyLootText ?? "No loot this night.",
        {
          size: 14,
          color: DG_THEME.textSecondary,
          originY: 0.5,
        },
      );
    } else if (dropRows) {
      dropRows.forEach((row, i) => {
        const y = L.rows.y + i * (L.rows.h + L.rows.gap);
        this.rows.push(this.dropRow(kit, L, y, row));
      });
    } else {
      fallbackRows.forEach((item, i) => {
        const y = L.rows.y + i * (L.rows.h + L.rows.gap);
        kit.box(L.innerL, y, L.innerW, L.rows.h, {
          fill: DG_THEME.bgSlot,
          radius: 8,
          frame: "dark",
        });
        kit.text(L.innerL + 16, y + L.rows.h / 2, `• ${item.name}`, {
          size: 16,
          color: item.color,
          originY: 0.5,
        });
      });
    }

    if (L.soldY !== null && summary.soldNote) {
      kit.icon(L.innerL + 10, L.soldY + 10, "coins", 16, DG_THEME.accentGold);
      kit.text(L.innerL + 24, L.soldY + 10, summary.soldNote, {
        size: 12,
        color: "#FCD34D",
        originY: 0.5,
        wrap: L.innerW - 24,
      });
    }

    if (L.structuresY !== null && summary.structureNote) {
      kit.icon(
        L.innerL + 10,
        L.structuresY + 10,
        "shield",
        16,
        DG_THEME.accentGold,
      );
      kit.text(L.innerL + 24, L.structuresY + 10, summary.structureNote, {
        size: 12,
        color: "#FCD34D",
        originY: 0.5,
        wrap: L.innerW - 24,
      });
    }

    if (L.tips) {
      sectionLabel(kit, L.innerL, L.tips.headerY, "TIPS");
      tips.forEach((tip, i) => {
        const y = (L.tips?.y ?? 0) + i * (TIP_H + ROW_GAP);
        tipRow(kit, L.innerL, y, L.innerW, tip);
      });
    }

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
    kit.text(L.centerX, L.hintY, "Enter or Space", {
      size: 11,
      color: DG_THEME.textMuted,
      originX: 0.5,
    });
    return { root, returnBtn };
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
    const name = kit.text(x + 66, y + 9, "", {
      size: 15,
      title: true,
      color: row.color,
    });
    const sub = kit.text(x + 66, y + 29, "", {
      size: 11,
      color: DG_THEME.textMuted,
    });
    // Stat line: runs grow to fit the item, so a long unique never loses a
    // stat to a fixed pool; what does not fit is trimmed with "…".
    const stats = statLine(kit);
    const vx = x + 296;
    const verdict = hasUiPart(this.scene, VERDICT_PART.better)
      ? this.scene.add.image(vx, y + 22, uiPartKey(VERDICT_PART.better))
      : null;
    if (verdict) kit.root.add(verdict);
    const verdictLabel = kit
      .text(vx, y + 53, "", {
        size: 10,
        bold: true,
        originX: 0.5,
        originY: 0.5,
      })
      .setLetterSpacing(1);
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
      kit.text(ix, y + 32, "i", {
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
    this.tip = { layer, uid, pinned };
    // Hide Back to Town (it sits above the card) while the tooltip is up.
    this.returnBtn.container.setVisible(false).disableInteractive();
    const kit = new DgKit(scene, layer);
    if (pinned) {
      kit.tap(0, 0, GAME.width, GAME.height, () => this.hideTip());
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
    // Swallow taps on the card body so only outside taps close it.
    if (pinned) kit.tap(x, top, w, h, () => {});
    const lx = x + 120;
    const rx = x + w - 120;
    kit
      .text(lx, top + 22, cmp.title.toUpperCase(), {
        size: 10,
        bold: true,
        color: DG_THEME.accentGold,
        originX: 0.5,
      })
      .setLetterSpacing(1);
    kit
      .text(rx, top + 22, row.equipped ? "WORN NOW" : "NEW DROP", {
        size: 10,
        bold: true,
        color: DG_THEME.accentGold,
        originX: 0.5,
      })
      .setLetterSpacing(1);
    const against = kit.text(lx, top + 42, cmp.against, {
      size: 14,
      title: true,
      color: cmp.againstColor,
      originX: 0.5,
    });
    fitText(against, cmp.against, 200);
    const mine = kit.text(rx, top + 42, row.name, {
      size: 14,
      title: true,
      color: row.color,
      originX: 0.5,
    });
    setTextGlow(mine, row.color, row.glow);
    fitText(mine, row.name, 200);
    kit.text(x + w / 2, top + 44, "vs", {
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
      kit.text(cx, y, text, {
        size: 10,
        bold: true,
        color: DG_THEME.accentGold,
        originX: ox,
      });
    }
    y += 22;
    if (shown.length === 0) {
      kit.text(col.label, y, "No stat changes.", {
        size: 13,
        color: DG_THEME.textSecondary,
      });
      y += 24;
    }
    for (const r of shown) {
      const c = r.better ? DG_THEME.statePositive : DG_THEME.stateNegative;
      kit.text(col.label, y, r.label, {
        size: 13,
        color: DG_THEME.textPrimary,
      });
      kit.text(col.now, y, r.from, {
        size: 13,
        color: DG_THEME.textSecondary,
        originX: 1,
      });
      kit.text(col.next, y, r.to, { size: 13, color: c, originX: 1 });
      kit.text(col.change, y, r.delta, { size: 13, color: c, originX: 1 });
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
        kit.button(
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
      } else {
        kit.button(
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
        kit.button(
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
      }
    }
  }
}
