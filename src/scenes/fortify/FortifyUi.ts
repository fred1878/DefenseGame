import type Phaser from "phaser";
import { GAME } from "../../config";
import { scaleUiX, scaleUiY } from "../../config/uiScale";
import type {
  StructureTypeId,
  StructuresConfig,
} from "../../structures/structureTypes";
import { uiTextStyle } from "../../ui/layout/uiTextStyle";
import { PALETTE, PALETTE_CSS } from "../../ui/theme/uiPalette";
import {
  createTouchButton,
  type TouchButtonHandle,
} from "../../ui/touch/touchButton";

/** Screen layout of the Fortify scene (canvas px). */
export type FortifyLayout = {
  headerH: number;
  footerH: number;
  viewportY: number;
  viewportH: number;
};

export function fortifyLayout(): FortifyLayout {
  const headerH = scaleUiY(104);
  const footerH = scaleUiY(300);
  return {
    headerH,
    footerH,
    viewportY: headerH,
    viewportH: GAME.height - headerH - footerH,
  };
}

export type FortifyUiHandlers = {
  onClose(): void;
  onUpgradeYard(): void;
  onArm(typeId: StructureTypeId | null): void;
  onSell(): void;
  onMove(): void;
  onDone(): void;
  onRepairAll(): void;
  onRebuild(): void;
  onUpgrade(): void;
  /** Switch between the base layout and the Sandbox. */
  onToggleMode(): void;
  /** Open the saved-layouts manager (Sandbox). */
  onLayouts(): void;
  /** Copy the base layout into the sandbox layout (never the other way). */
  onCopyBase(): void;
  /** Remove every structure from the sandbox layout. */
  onClearLayout(): void;
};

/** What the footer shows for the current selection. */
export type FortifyUiView = {
  gold: number;
  yardLevel: number;
  yardMax: number;
  /** Next Yard level price, or null at the max. */
  yardUpgradeCost: number | null;
  used: number;
  cap: number;
  palette: Array<{ typeId: StructureTypeId; cost: number; armed: boolean }>;
  /** Selected structure card, or null. */
  card: {
    title: string;
    detail: string;
    refund: number;
    moving: boolean;
    /** Gold to rebuild a selected ruin (null: not a ruin). */
    rebuildCost: number | null;
    /** Next tier (null: top tier or a ruin); `locked` says why it cannot be bought yet. */
    upgrade: { cost: number; toLevel: number; locked: string | null } | null;
  } | null;
  /** Gold "Repair all" costs (0 hides the button). */
  repairCost: number;
  /** Sandbox session (free placement, all types and tiers), or null for the base layout. */
  sandbox: { name: string } | null;
  hint: string;
};

/** Cut text to `n` characters with an ellipsis. */
function cut(text: string, n: number): string {
  return text.length > n ? `${text.slice(0, n - 1)}…` : text;
}

type Btn = { handle: TouchButtonHandle; typeId?: StructureTypeId };

const FRAME = { fill: PALETTE.zinc800, stroke: PALETTE.zinc500 } as const;

/**
 * Header (title, gold, Yard level, Close) and footer (palette, selection card,
 * hint line) of the Fortify scene. Pure view: `update(view)` repaints; every
 * press goes through the handlers.
 */
export class FortifyUi {
  private readonly objects: Phaser.GameObjects.GameObject[] = [];
  private readonly title: Phaser.GameObjects.Text;
  private readonly goldText: Phaser.GameObjects.Text;
  private readonly capText: Phaser.GameObjects.Text;
  private readonly hintText: Phaser.GameObjects.Text;
  private readonly cardTitle: Phaser.GameObjects.Text;
  private readonly cardDetail: Phaser.GameObjects.Text;
  private readonly closeBtn: TouchButtonHandle;
  private readonly yardBtn: TouchButtonHandle;
  private readonly sellBtn: TouchButtonHandle;
  private readonly moveBtn: TouchButtonHandle;
  private readonly doneBtn: TouchButtonHandle;
  private readonly repairBtn: TouchButtonHandle;
  private readonly rebuildBtn: TouchButtonHandle;
  private readonly upgradeBtn: TouchButtonHandle;
  private readonly modeBtn: TouchButtonHandle;
  private readonly layoutsBtn: TouchButtonHandle;
  private readonly copyBaseBtn: TouchButtonHandle;
  private readonly clearBtn: TouchButtonHandle;
  private paletteBtns: Btn[] = [];
  private readonly layout = fortifyLayout();

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly cfg: StructuresConfig,
    private readonly handlers: FortifyUiHandlers,
    /** Called for every object the UI creates (the scene hides them from the world camera). */
    private readonly registerUi: (go: Phaser.GameObjects.GameObject) => void,
  ) {
    const { width, height } = GAME;
    const L = this.layout;
    const text = (
      x: number,
      y: number,
      s: string,
      size: number,
      color: string,
      origin: [number, number] = [0, 0],
    ): Phaser.GameObjects.Text => {
      const t = scene.add
        .text(
          x,
          y,
          s,
          uiTextStyle(scene, { fontSize: `${scaleUiX(size)}px`, color }),
        )
        .setOrigin(origin[0], origin[1])
        .setScrollFactor(0)
        .setDepth(210);
      this.track(t);
      return t;
    };
    const panel = (x: number, y: number, w: number, h: number): void => {
      const r = scene.add
        .rectangle(x + w / 2, y + h / 2, w, h, FRAME.fill, 1)
        .setStrokeStyle(2, FRAME.stroke)
        .setScrollFactor(0)
        .setDepth(200);
      this.track(r);
    };
    panel(0, 0, width, L.headerH);
    panel(0, height - L.footerH, width, L.footerH);

    this.title = text(
      scaleUiX(14),
      scaleUiY(10),
      "Fortify",
      22,
      PALETTE_CSS.zinc50,
    );
    this.goldText = text(
      scaleUiX(14),
      scaleUiY(44),
      "",
      15,
      PALETTE_CSS.amber400,
    );
    this.capText = text(
      scaleUiX(14),
      scaleUiY(70),
      "",
      13,
      PALETTE_CSS.zinc300,
    );

    this.closeBtn = this.button(
      width - scaleUiX(62),
      scaleUiY(30),
      "Close",
      88,
      40,
      () => handlers.onClose(),
    );
    this.yardBtn = this.button(
      width - scaleUiX(112),
      scaleUiY(78),
      "",
      188,
      36,
      () => handlers.onUpgradeYard(),
    );

    this.modeBtn = this.button(
      scaleUiX(246),
      scaleUiY(30),
      "Sandbox",
      70,
      40,
      () => handlers.onToggleMode(),
    );
    this.layoutsBtn = this.button(
      scaleUiX(168),
      scaleUiY(78),
      "Layouts",
      80,
      36,
      () => handlers.onLayouts(),
    );
    this.copyBaseBtn = this.button(
      scaleUiX(254),
      scaleUiY(78),
      "Copy base",
      80,
      36,
      () => handlers.onCopyBase(),
    );
    this.clearBtn = this.button(
      scaleUiX(340),
      scaleUiY(78),
      "Clear",
      80,
      36,
      () => handlers.onClearLayout(),
    );

    const fy = height - L.footerH;
    this.hintText = text(
      width / 2,
      fy + scaleUiY(10),
      "",
      13,
      PALETTE_CSS.zinc300,
      [0.5, 0],
    );
    this.hintText.setWordWrapWidth(width - scaleUiX(28));
    this.hintText.setAlign("center");

    this.cardTitle = text(
      scaleUiX(16),
      fy + scaleUiY(176),
      "",
      16,
      PALETTE_CSS.amber200,
    );
    this.cardDetail = text(
      scaleUiX(16),
      fy + scaleUiY(200),
      "",
      13,
      PALETTE_CSS.zinc200,
    );
    const by = fy + scaleUiY(262);
    this.sellBtn = this.button(scaleUiX(96), by, "Sell", 88, 44, () =>
      handlers.onSell(),
    );
    this.moveBtn = this.button(scaleUiX(270), by, "Move", 88, 44, () =>
      handlers.onMove(),
    );
    this.doneBtn = this.button(scaleUiX(444), by, "Done", 88, 44, () =>
      handlers.onDone(),
    );
    this.upgradeBtn = this.button(
      scaleUiX(270),
      by,
      "Upgrade",
      88,
      44,
      () => handlers.onUpgrade(),
      PALETTE.green700,
      PALETTE.green400,
    );
    this.rebuildBtn = this.button(
      scaleUiX(270),
      by,
      "Rebuild",
      150,
      44,
      () => handlers.onRebuild(),
      PALETTE.green700,
      PALETTE.green400,
    );
    this.repairBtn = this.button(
      width / 2,
      by,
      "Repair all",
      300,
      44,
      () => handlers.onRepairAll(),
      PALETTE.green700,
      PALETTE.green400,
    );
  }

  private track(go: Phaser.GameObjects.GameObject): void {
    this.objects.push(go);
    this.registerUi(go);
  }

  private button(
    cx: number,
    cy: number,
    label: string,
    w: number,
    h: number,
    onPress: () => void,
    fill: number = PALETTE.zinc700,
    stroke: number = PALETTE.zinc400,
  ): TouchButtonHandle {
    const handle = createTouchButton(this.scene, cx, cy, label, onPress, {
      width: scaleUiX(w),
      height: scaleUiY(h),
      depth: 220,
      fontSize: `${scaleUiX(15)}px`,
      fillColor: fill,
      strokeColor: stroke,
      tapPadding: scaleUiX(4),
      activateOn: "pointerup",
    });
    this.track(handle.container);
    return handle;
  }

  /** Tap targets for e2e (screen centres). */
  tapTargets(): Record<string, { x: number; y: number }> {
    const out: Record<string, { x: number; y: number }> = {};
    const add = (id: string, h: TouchButtonHandle): void => {
      if (!h.container.visible) return;
      out[id] = { x: h.container.x, y: h.container.y };
    };
    add("close", this.closeBtn);
    add("yard", this.yardBtn);
    add("sell", this.sellBtn);
    add("move", this.moveBtn);
    add("done", this.doneBtn);
    add("rebuild", this.rebuildBtn);
    add("upgrade", this.upgradeBtn);
    add("mode", this.modeBtn);
    add("layouts", this.layoutsBtn);
    add("copy-base", this.copyBaseBtn);
    add("clear", this.clearBtn);
    add("repair", this.repairBtn);
    for (const b of this.paletteBtns)
      if (b.typeId) add(`palette:${b.typeId}`, b.handle);
    return out;
  }

  update(view: FortifyUiView): void {
    const sandbox = view.sandbox;
    this.title.setText(sandbox ? "Sandbox" : "Fortify");
    this.goldText.setText(
      sandbox
        ? `${cut(sandbox.name, 16)}  ·  free`
        : `${view.gold}g  ·  Yard L${view.yardLevel}`,
    );
    this.capText.setText(`Structures ${view.used}/${view.cap}`);
    this.modeBtn.setLabel(sandbox ? "Base" : "Sandbox");
    this.layoutsBtn.container.setVisible(sandbox !== null);
    this.copyBaseBtn.container.setVisible(sandbox !== null);
    this.clearBtn.container.setVisible(sandbox !== null);
    this.yardBtn.container.setVisible(
      !sandbox && view.yardUpgradeCost !== null,
    );
    if (!sandbox && view.yardUpgradeCost !== null) {
      this.yardBtn.setLabel(`Upgrade Yard · ${view.yardUpgradeCost}g`);
    }
    this.hintText.setText(view.hint);
    this.rebuildPalette(view);
    this.updateCard(view);
  }

  private updateCard(view: FortifyUiView): void {
    const sandbox = view.sandbox;
    const card = view.card;
    this.cardTitle.setVisible(card !== null);
    this.cardDetail.setVisible(card !== null);
    const ruin = card?.rebuildCost != null;
    const upgrade = card && !card.moving && !ruin ? card.upgrade : null;
    this.layoutCardButtons(upgrade !== null);
    this.upgradeBtn.container.setVisible(upgrade !== null);
    this.sellBtn.container.setVisible(card !== null && !card.moving);
    this.moveBtn.container.setVisible(card !== null && !card.moving && !ruin);
    this.rebuildBtn.container.setVisible(card !== null && ruin);
    this.doneBtn.container.setVisible(card !== null);
    this.repairBtn.container.setVisible(card === null && view.repairCost > 0);
    if (view.repairCost > 0) {
      this.repairBtn.setLabel(`Repair all · ${view.repairCost}g`);
    }
    if (card) {
      this.cardTitle.setText(card.title);
      this.cardDetail.setText(card.detail);
      this.sellBtn.setLabel(sellLabel(card.refund, sandbox !== null));
      this.doneBtn.setLabel(card.moving ? "Cancel" : "Done");
      if (upgrade) {
        this.upgradeBtn.setLabel(upgradeLabel(upgrade, sandbox !== null));
        // A tier the Yard level has not unlocked yet reads as greyed out.
        this.upgradeBtn.container.setAlpha(upgrade.locked ? 0.45 : 1);
      }
      if (card.rebuildCost !== null) {
        this.rebuildBtn.setLabel(`Rebuild · ${card.rebuildCost}g`);
      }
    }
  }

  /** Sell / Move / (Upgrade) / Done share one row; four buttons need a tighter fit. */
  private layoutCardButtons(withUpgrade: boolean): void {
    const xs = withUpgrade ? [56, 151, 245, 340] : [65, 195, 325];
    const order = withUpgrade
      ? [this.sellBtn, this.moveBtn, this.upgradeBtn, this.doneBtn]
      : [this.sellBtn, this.moveBtn, this.doneBtn];
    order.forEach((b, i) => {
      b.container.x = scaleUiX(xs[i]!);
    });
    // A ruin shows Sell / Rebuild / Done: Rebuild takes the middle slot.
    this.rebuildBtn.container.x = scaleUiX(195);
  }

  private rebuildPalette(view: FortifyUiView): void {
    for (const b of this.paletteBtns) {
      const i = this.objects.indexOf(b.handle.container);
      if (i >= 0) this.objects.splice(i, 1);
      b.handle.container.destroy();
    }
    this.paletteBtns = [];
    const perRow = 3;
    const gap = scaleUiX(8);
    const rowW = GAME.width - scaleUiX(24);
    const w = Math.min(scaleUiX(160), (rowW - gap * (perRow - 1)) / perRow);
    const fy = GAME.height - this.layout.footerH;
    view.palette.forEach((entry, i) => {
      const label = view.sandbox
        ? this.cfg.types[entry.typeId].label
        : `${this.cfg.types[entry.typeId].label}\n${entry.cost}g`;
      const row = Math.floor(i / perRow);
      const inRow = Math.min(perRow, view.palette.length - row * perRow);
      const total = w * inRow + gap * (inRow - 1);
      const cx = (GAME.width - total) / 2 + w / 2 + (i % perRow) * (w + gap);
      const cy = fy + scaleUiY(62 + row * 62);
      const handle = createTouchButton(
        this.scene,
        cx,
        cy,
        label,
        () => this.handlers.onArm(entry.armed ? null : entry.typeId),
        {
          width: w,
          height: scaleUiY(54),
          depth: 220,
          fontSize: `${scaleUiX(14)}px`,
          fillColor: entry.armed ? PALETTE.green700 : PALETTE.zinc700,
          strokeColor: entry.armed ? PALETTE.green400 : PALETTE.zinc400,
          tapPadding: scaleUiX(4),
          activateOn: "pointerup",
        },
      );
      this.track(handle.container);
      this.paletteBtns.push({ handle, typeId: entry.typeId });
    });
  }

  destroy(): void {
    for (const o of this.objects) o.destroy();
    for (const b of this.paletteBtns) b.handle.container.destroy();
    this.objects.length = 0;
    this.paletteBtns = [];
  }
}

function sellLabel(refund: number, sandbox: boolean): string {
  if (refund > 0) return `Sell +${refund}g`;
  return sandbox ? "Remove" : "Clear";
}

function upgradeLabel(
  upgrade: { toLevel: number; cost: number; locked?: string | null },
  sandbox: boolean,
): string {
  if (upgrade.locked) return upgrade.locked.replace("Needs ", "");
  return sandbox
    ? `To L${upgrade.toLevel}`
    : `L${upgrade.toLevel} · ${upgrade.cost}g`;
}
