import type Phaser from "phaser";
import { playUiSfx, type UiSfx } from "../../audio/uiSfx";
import { GAME } from "../../config";
import { structureBodyTexture } from "../../content/structureAssets";
import type {
  StructureTypeId,
  StructuresConfig,
} from "../../structures/structureTypes";
import { DgKit, type Button, type Tap } from "../../ui/gearPanel/dgPanelKit";
import type { CardLabel } from "../../ui/gearPanel/cardLabelAtlas";
import { BAR_AMBER, drawDarkAgesBar } from "../../ui/hud/darkAgesBar";
import { DG_THEME, hexToInt } from "../../ui/theme/dgTheme";
import { TRAP_CHARGE_DISCOUNT_PCT } from "../../systems/materialCaps";
import {
  FORTIFY_ROUTE_MODE_LABEL,
  type FortifyRouteMode,
} from "./fortifyRouteMode";

/** Screen layout of the Fortify scene (canvas px). */
export type FortifyLayout = {
  headerH: number;
  footerH: number;
  viewportY: number;
  viewportH: number;
};

/** Header card + Base/Sandbox tabs on top, the build sheet below the field (540 x 1200 canvas px). */
export function fortifyLayout(): FortifyLayout {
  const headerH = 170;
  const footerH = 348 + HINT_ROW_EXTRA;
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
  onDone(): void;
  onRepairAll(): void;
  /** Repair just the selected structure. */
  onRepair(): void;
  onRebuild(): void;
  onUpgrade(): void;
  /** Switch between the base layout and the Sandbox. */
  onToggleMode(): void;
  /** Cycle the enemy route preview: On, Off, Targets only. */
  onCycleRoute(): void;
  /** Open the saved-layouts manager (Sandbox). */
  onLayouts(): void;
  /** Copy the base layout into the sandbox layout (never the other way). */
  onCopyBase(): void;
  /** Remove every structure from the sandbox layout. */
  onClearLayout(): void;
  /** Spend one stone to raise the Yard structure slot cap. */
  onSpendStone(): void;
  /** Spend one mortar to add a Fortify build-band row. */
  onSpendMortar(): void;
  /** Spend one resin to set the trap charge discount flag. */
  onSpendResin(): void;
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
  /** Stone stacks carried (spend one to raise the Yard slot cap). */
  stone: number;
  /** Mortar stacks carried (spend one to add a build-band row). */
  mortar: number;
  /** Resin stacks carried (spend one to set the trap charge discount). */
  resin: number;
  /** True once resin has set the trap charge discount. */
  trapChargeDiscount: boolean;
  palette: Array<{ typeId: StructureTypeId; cost: number; armed: boolean }>;
  /** Selected structure card, or null. */
  card: {
    title: string;
    detail: string;
    refund: number;
    /** HP share of a solid structure (0..1), or null for traps. */
    hpRatio: number | null;
    /** Gold repairing just this structure costs (0 hides the button). */
    repairCost: number;
    /** Gold to rebuild a selected ruin (null: not a ruin). */
    rebuildCost: number | null;
    /** Next tier (null: top tier or a ruin); `locked` says why it cannot be bought yet. */
    upgrade: { cost: number; toLevel: number; locked: string | null } | null;
  } | null;
  /** Gold "Repair all" costs (0 hides the button). */
  repairCost: number;
  /** Gold the next won night's wear adds to the bill (0 hides it). */
  wearCost: number;
  /** Sandbox session (free placement, all types and tiers), or null for the base layout. */
  sandbox: { name: string } | null;
  hint: string;
  routeMode: FortifyRouteMode;
};

/** Cut text to `n` characters with an ellipsis. */
function cut(text: string, n: number): string {
  return text.length > n ? `${text.slice(0, n - 1)}…` : text;
}

const PAD = 16;
/** Extra footer height for the hint row and its phone-sized route toggle. */
const HINT_ROW_EXTRA = 28;
const ROUTE_BTN_W = 188;
const PALETTE_COLS = 3;
const CARD_W = 164;
const CARD_H = 58;
const CARD_GAP = 8;

type PaletteCard = { typeId: StructureTypeId; tap: Tap };

/**
 * Header (Fortify title, gold, Base/Sandbox tabs) and the build sheet
 * (palette cards, selection card, action row) of the Fortify scene, drawn with
 * the same DG kit as the Blacksmith and Inventory panels. Pure view:
 * `update(view)` repaints; every press goes through the handlers.
 */
export class FortifyUi {
  private readonly root: Phaser.GameObjects.Container;
  private readonly kit: DgKit;
  private readonly layout = fortifyLayout();
  private readonly head: ReturnType<DgKit["header"]>;
  private readonly tabs: ReturnType<DgKit["tabs"]>;
  private readonly capLabel: ReturnType<DgKit["section"]>;
  private readonly hintText: Phaser.GameObjects.Text;
  private readonly routeBtn: Button;
  private readonly yardBtn: Button;
  private readonly stoneCapBtn: Button;
  private readonly mortarCapBtn: Button;
  private readonly resinCapBtn: Button;
  private readonly paletteLayer: Phaser.GameObjects.Container;
  private paletteKit: DgKit;
  private paletteCards: PaletteCard[] = [];
  private readonly cardBox: ReturnType<DgKit["box"]>;
  private readonly cardTitle: CardLabel;
  private readonly cardDetail: CardLabel;
  private readonly cardBar: Phaser.GameObjects.Graphics;
  private readonly sellBtn: Button;
  private readonly upgradeBtn: Button;
  private readonly doneBtn: Button;
  private readonly repairOneBtn: Button;
  private readonly rebuildBtn: Button;
  private readonly repairBtn: Button;
  private readonly layoutsBtn: Button;
  private readonly copyBaseBtn: Button;
  private readonly clearBtn: Button;
  private sandbox = false;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly cfg: StructuresConfig,
    private readonly handlers: FortifyUiHandlers,
    /** Called for the UI root (the scene hides it from the world camera). */
    registerUi: (go: Phaser.GameObjects.GameObject) => void,
  ) {
    const { height } = GAME;
    playUiSfx(scene, "panelOpen");
    const sfx = (id: UiSfx, fn: () => void) => () => {
      playUiSfx(this.scene, id);
      fn();
    };
    this.root = scene.add.container(0, 0).setDepth(200).setScrollFactor(0);
    registerUi(this.root);
    this.kit = new DgKit(scene, this.root);
    const kit = this.kit;
    const L = this.layout;
    const fy = height - L.footerH;
    // Opaque bands behind the header and the build sheet (the paused Town shows through otherwise).
    for (const [y, h] of [
      [0, L.headerH],
      [fy, L.footerH],
    ] as const) {
      this.root.add(
        scene.add
          .rectangle(GAME.width / 2, y + h / 2, GAME.width, h, 0x0c0a09, 1)
          .setInteractive(),
      );
    }

    this.head = kit.header(
      "Fortify",
      sfx("panelClose", () => handlers.onClose()),
    );
    this.tabs = kit.tabs([
      { label: "Base", icon: "shield", onTap: () => this.pickMode(false) },
      { label: "Sandbox", icon: "sparkles", onTap: () => this.pickMode(true) },
    ]);

    kit.box(8, fy, GAME.width - 16, L.footerH - 8, {
      fill: DG_THEME.bgPanel,
      stroke: DG_THEME.borderIron,
      strokeWidth: 1.5,
      radius: 14,
      frame: "dark",
    });
    this.capLabel = kit.section(fy + 14);
    this.capLabel.right.setVisible(false);
    this.yardBtn = kit.button(
      GAME.width - PAD - 188,
      fy + 22,
      188,
      32,
      "",
      "buy",
      "arrowUp",
      () => handlers.onUpgradeYard(),
      { size: 14 },
    );
    this.stoneCapBtn = kit.button(
      16,
      fy + 22,
      104,
      32,
      "",
      "neutral",
      null,
      sfx("click", () => handlers.onSpendStone()),
      { size: 11 },
    );
    this.mortarCapBtn = kit.button(
      126,
      fy + 22,
      96,
      32,
      "",
      "neutral",
      null,
      sfx("click", () => handlers.onSpendMortar()),
      { size: 11 },
    );
    this.resinCapBtn = kit.button(
      228,
      fy + 22,
      102,
      32,
      "",
      "neutral",
      null,
      sfx("click", () => handlers.onSpendResin()),
      { size: 11 },
    );
    // Canvas: a wrapped hint line beside the route toggle (no wrap or align on a BitmapText).
    const hintW = GAME.width - 2 * PAD - ROUTE_BTN_W - 12;
    this.hintText = kit.text(PAD, fy + 86, "", {
      size: 13,
      color: DG_THEME.textSecondary,
      originX: 0,
      originY: 0.5,
      wrap: hintW,
    });
    this.hintText.setAlign("left");
    this.routeBtn = kit.button(
      GAME.width - PAD - ROUTE_BTN_W,
      fy + 64,
      ROUTE_BTN_W,
      44,
      FORTIFY_ROUTE_MODE_LABEL.on,
      "neutral",
      "refresh",
      sfx("click", () => handlers.onCycleRoute()),
      { size: 15 },
    );

    this.paletteLayer = scene.add.container(0, 0);
    this.root.add(this.paletteLayer);
    this.paletteKit = new DgKit(scene, this.paletteLayer);

    const cy = fy + 216 + HINT_ROW_EXTRA;
    this.cardBox = kit.box(PAD, cy, GAME.width - 2 * PAD, 58, {
      fill: DG_THEME.bgRaised,
      stroke: DG_THEME.borderIron,
      radius: 10,
      frame: "dark",
    });
    this.cardTitle = kit.label(PAD + 18, cy + 11, "", {
      size: 18,
      title: true,
      color: DG_THEME.accentGoldBright,
    });
    this.cardDetail = kit.label(PAD + 18, cy + 37, "", {
      size: 13,
      color: DG_THEME.textSecondary,
    });
    this.cardBar = scene.add.graphics();
    this.root.add(this.cardBar);

    const by = fy + 284 + HINT_ROW_EXTRA;
    const w4 = 118;
    const gap = 8;
    const at = (i: number, n = 4): number =>
      PAD + i * ((GAME.width - 2 * PAD - gap * (n - 1)) / n + gap);
    this.sellBtn = kit.button(
      at(0),
      by,
      w4,
      44,
      "Sell",
      "sell",
      null,
      () => handlers.onSell(),
      { size: 14 },
    );
    this.upgradeBtn = kit.button(
      at(2),
      by,
      w4,
      44,
      "Upgrade",
      "equip",
      null,
      () => handlers.onUpgrade(),
      { size: 14 },
    );
    this.doneBtn = kit.button(
      at(3),
      by,
      w4,
      44,
      "Done",
      "neutral",
      null,
      sfx("click", () => handlers.onDone()),
      { size: 14 },
    );
    this.repairOneBtn = kit.button(
      at(3),
      by,
      w4,
      44,
      "Repair",
      "equip",
      null,
      () => handlers.onRepair(),
      { size: 14 },
    );
    this.rebuildBtn = kit.button(
      at(1),
      by,
      w4,
      44,
      "Rebuild",
      "equip",
      null,
      () => handlers.onRebuild(),
      { size: 14 },
    );
    this.repairBtn = kit.button(
      PAD,
      by,
      GAME.width - 2 * PAD,
      44,
      "Repair all",
      "equip",
      "hammer",
      () => handlers.onRepairAll(),
      { size: 16 },
    );
    const w3 = (GAME.width - 2 * PAD - 2 * gap) / 3;
    this.layoutsBtn = kit.button(
      at(0, 3),
      by,
      w3,
      44,
      "Layouts",
      "neutral",
      "sort",
      () => handlers.onLayouts(),
      { size: 14 },
    );
    this.copyBaseBtn = kit.button(
      at(1, 3),
      by,
      w3,
      44,
      "Copy base",
      "neutral",
      "refresh",
      sfx("click", () => handlers.onCopyBase()),
      { size: 14 },
    );
    this.clearBtn = kit.button(
      at(2, 3),
      by,
      w3,
      44,
      "Clear",
      "sell",
      "close",
      sfx("click", () => handlers.onClearLayout()),
      { size: 14 },
    );
    kit.whenTitleFontReady(() => undefined);
  }

  private pickMode(sandbox: boolean): void {
    if (sandbox === this.sandbox) return;
    playUiSfx(this.scene, "tab");
    this.handlers.onToggleMode();
  }

  /** Hide the editor chrome while a full-screen overlay covers it. */
  setChromeVisible(visible: boolean): void {
    this.root.setVisible(visible);
  }

  /** Tap targets for e2e (screen centres). */
  tapTargets(): Record<string, { x: number; y: number }> {
    const out: Record<string, { x: number; y: number }> = {};
    const add = (id: string, b: Button): void => {
      if (!b.visible) return;
      out[id] = b.tap.center();
    };
    out.close = this.head.close.center();
    add("route", this.routeBtn);
    add("yard", this.yardBtn);
    add("stone", this.stoneCapBtn);
    add("mortar", this.mortarCapBtn);
    add("resin", this.resinCapBtn);
    add("sell", this.sellBtn);
    add("done", this.doneBtn);
    add("rebuild", this.rebuildBtn);
    add("repair-one", this.repairOneBtn);
    add("upgrade", this.upgradeBtn);
    add("layouts", this.layoutsBtn);
    add("copy-base", this.copyBaseBtn);
    add("clear", this.clearBtn);
    add("repair", this.repairBtn);
    // The tab that is not showing toggles the mode.
    out.mode = this.tabs.taps[this.sandbox ? 0 : 1]!.center();
    for (const c of this.paletteCards) {
      out[`palette:${c.typeId}`] = c.tap.center();
    }
    return out;
  }

  update(view: FortifyUiView): void {
    const sandbox = view.sandbox;
    this.sandbox = sandbox !== null;
    this.head.title.setText(sandbox ? "Sandbox" : "Fortify");
    // The wear tax is on the header line, so it reads before the night, not
    // only on the night-end card.
    const wear = view.wearCost > 0 ? ` · won-night wear ${view.wearCost}g` : "";
    this.head.subtitle.setText(
      sandbox
        ? `${cut(sandbox.name, 22)} · everything free`
        : `Yard L${view.yardLevel} · ${view.used}/${view.cap} structures${wear}`,
    );
    this.head.gold.shrink(sandbox ? "free" : `${view.gold}g`, 62, 12);
    this.tabs.set(this.sandbox ? 1 : 0, ["", ""]);
    this.capLabel.left.setText(
      sandbox ? "LAYOUT EDITOR" : `BUILD · ${view.used}/${view.cap}`,
    );
    const yardOffer = !sandbox && view.yardUpgradeCost !== null;
    this.yardBtn.set({
      visible: yardOffer,
      label: yardOffer
        ? `Yard L${view.yardLevel + 1} · ${view.yardUpgradeCost}g`
        : "",
    });
    const stone = view.stone;
    const mortar = view.mortar;
    const resin = view.resin;
    this.fitCapButton(
      this.stoneCapBtn,
      !sandbox && stone > 0,
      `Stone ${stone} · Yard +1 slot`,
    );
    this.fitCapButton(
      this.mortarCapBtn,
      !sandbox && mortar > 0,
      `Mortar ${mortar} · Band +1`,
    );
    this.fitCapButton(
      this.resinCapBtn,
      !sandbox && resin > 0 && !view.trapChargeDiscount,
      `Resin ${resin} · Trap -${TRAP_CHARGE_DISCOUNT_PCT}%`,
    );
    this.hintText.setText(view.hint);
    this.routeBtn.set({
      label: FORTIFY_ROUTE_MODE_LABEL[view.routeMode],
      icon: view.routeMode === "targets" ? "target" : "refresh",
    });
    this.rebuildPalette(view);
    this.updateCard(view);
    this.updateBottomRow(view);
  }

  /** Show a cap-spend button and fit its label inside the button. */
  private fitCapButton(btn: Button, visible: boolean, label: string): void {
    btn.set({ visible, label: visible ? label : "" });
    if (!visible) return;
    btn.label.shrink(label, btn.box.w - 14, 9);
    btn.set({});
  }

  private updateBottomRow(view: FortifyUiView): void {
    const idle = view.card === null;
    this.repairBtn.set({
      visible: idle && !view.sandbox && view.repairCost > 0,
      // A short purse greys the button out; the label still shows the bill.
      enabled: view.repairCost <= view.gold,
      label: `Repair all · ${view.repairCost}g`,
    });
    for (const b of [this.layoutsBtn, this.copyBaseBtn, this.clearBtn]) {
      b.set({ visible: idle && view.sandbox !== null });
    }
  }

  private updateCard(view: FortifyUiView): void {
    const sandbox = view.sandbox;
    const card = view.card;
    const ruin = card?.rebuildCost != null;
    const upgrade = card && !ruin ? card.upgrade : null;
    this.cardBox.g.setVisible(card !== null);
    this.cardTitle.setVisible(card !== null);
    this.cardDetail.setVisible(card !== null);
    this.cardBar.clear().setVisible(card !== null);
    this.sellBtn.set({ visible: card !== null });
    this.rebuildBtn.set({ visible: card !== null && ruin });
    this.repairOneBtn.set({
      visible: card !== null && !ruin && card.repairCost > 0,
      // Same rule as Repair all: a short purse greys the button out.
      enabled: card !== null && card.repairCost <= view.gold,
      label: card ? `Repair ${card.repairCost}g` : "",
    });
    this.doneBtn.set({ visible: card !== null });
    this.upgradeBtn.set({ visible: upgrade !== null });
    if (!card) {
      this.layoutCardButtons();
      return;
    }
    this.cardTitle.setText(card.title);
    this.cardDetail.setText(card.detail);
    if (card.hpRatio !== null) {
      drawDarkAgesBar(
        this.cardBar,
        GAME.width - PAD - 18 - 120,
        GAME.height - this.layout.footerH + 216 + HINT_ROW_EXTRA + 24,
        120,
        10,
        card.hpRatio,
        BAR_AMBER,
      );
    }
    this.sellBtn.set({ label: sellLabel(card.refund, sandbox !== null) });
    if (upgrade) {
      this.upgradeBtn.set({ label: upgradeLabel(upgrade, sandbox !== null) });
    }
    if (card.rebuildCost !== null) {
      this.rebuildBtn.set({ label: `Rebuild ${card.rebuildCost}g` });
    }
    // Last, once every label reads its final text: the row is measured and fitted.
    this.layoutCardButtons();
    // A tier the Yard level has not unlocked yet reads as greyed out (a tap still
    // explains why). After the fit: re-centring the row repaints the label alpha.
    const dim = upgrade?.locked ? 0.5 : 1;
    this.upgradeBtn.box.g.setAlpha(dim);
    this.upgradeBtn.label.setAlpha(dim);
  }

  /**
   * The visible card buttons share one row, left to right, equally wide. These
   * buttons carry no icon (five of them leave ~95px each, and a 20px icon plus
   * its space would eat half of that), and a label that still does not fit the
   * button shrinks before it trims, so nothing spills into its neighbour.
   */
  private layoutCardButtons(): void {
    const row: Button[] = [
      this.sellBtn,
      this.rebuildBtn,
      this.upgradeBtn,
      this.repairOneBtn,
      this.doneBtn,
    ];
    const shown = row.filter((b) => b.visible);
    if (shown.length === 0) return;
    const gap = 8;
    /** Frame padding on each side of the label's box. */
    const inset = 8;
    const w = (GAME.width - 2 * PAD - gap * (shown.length - 1)) / shown.length;
    shown.forEach((b, i) => {
      b.set({ x: PAD + i * (w + gap), w });
      b.label.shrink(b.label.text, w - 2 * inset, 11);
      // Re-centre: the fitted label can be narrower than the one just placed.
      b.set({});
    });
  }

  private rebuildPalette(view: FortifyUiView): void {
    this.paletteLayer.removeAll(true);
    this.paletteCards = [];
    const kit = this.paletteKit;
    const fy = GAME.height - this.layout.footerH;
    view.palette.forEach((entry, i) => {
      const row = Math.floor(i / PALETTE_COLS);
      const inRow = Math.min(
        PALETTE_COLS,
        view.palette.length - row * PALETTE_COLS,
      );
      const total = CARD_W * inRow + CARD_GAP * (inRow - 1);
      const x =
        (GAME.width - total) / 2 + (i % PALETTE_COLS) * (CARD_W + CARD_GAP);
      const y = fy + 88 + HINT_ROW_EXTRA + row * (CARD_H + CARD_GAP);
      const def = this.cfg.types[entry.typeId];
      const afford = view.sandbox !== null || view.gold >= entry.cost;
      kit.box(x, y, CARD_W, CARD_H, {
        fill: entry.armed ? DG_THEME.bgSelected : DG_THEME.bgRaised,
        stroke: entry.armed ? DG_THEME.accentGoldBright : DG_THEME.borderIron,
        strokeWidth: 2,
        radius: 10,
        frame: "dark",
      });
      this.cardArt(kit, entry.typeId, x + 30, y + CARD_H / 2);
      kit.label(x + 58, y + 12, def.label, { size: 14, bold: true });
      if (view.sandbox) {
        kit.label(x + 58, y + 34, "free", {
          size: 13,
          color: DG_THEME.textSecondary,
        });
      } else {
        kit.icon(
          x + 66,
          y + 42,
          "coins",
          16,
          afford ? DG_THEME.accentGold : DG_THEME.stateNegative,
        );
        kit.label(x + 80, y + 42, `${entry.cost}g`, {
          size: 14,
          bold: true,
          color: afford ? DG_THEME.accentGoldBright : DG_THEME.stateNegative,
          originY: 0.5,
        });
      }
      if (entry.armed) {
        const ring = this.scene.add.graphics();
        ring.lineStyle(2, hexToInt(DG_THEME.accentGoldBright), 1);
        ring.strokeRoundedRect(x - 2, y - 2, CARD_W + 4, CARD_H + 4, 12);
        this.paletteLayer.add(ring);
      }
      const tap = kit.tap(x, y, CARD_W, CARD_H, () => {
        playUiSfx(this.scene, "click");
        this.handlers.onArm(entry.armed ? null : entry.typeId);
      });
      this.paletteCards.push({ typeId: entry.typeId, tap });
    });
  }

  /** The structure's own sprite (first frame), scaled to fit the card. */
  private cardArt(
    kit: DgKit,
    typeId: StructureTypeId,
    cx: number,
    cy: number,
  ): void {
    const key = structureBodyTexture(typeId, 1);
    if (!key || !this.scene.textures.exists(key)) return;
    const img = this.scene.add.image(cx, cy, key, 0);
    const side = Math.max(img.width, img.height);
    img.setScale(44 / side);
    kit.root.add(img);
  }

  destroy(): void {
    this.root.destroy();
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
