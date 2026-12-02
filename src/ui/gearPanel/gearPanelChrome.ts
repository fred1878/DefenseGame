/**
 * Shared pieces of the Blacksmith / Trader and Inventory overlays: the dim
 * modal root, card widgets, the detail + compare box and the action bar.
 */
import type Phaser from "phaser";
import { GAME } from "../../config";
import {
  INPUT_MODALITY,
  type InputModalityToken,
} from "../../input/inputModality";
import {
  openModalPanel,
  type ModalInputLease,
  type ModalPanel,
} from "../../input/modalBackdrop";
import { DG_THEME } from "../theme/dgTheme";
import {
  DgKit,
  fitText,
  setTextColor,
  setTextGlow,
  statLine,
  type Box,
  type Button,
  type StatLine,
  type Tap,
  type Tile,
} from "./dgPanelKit";
import type { ActionView, ShopCardView } from "./shopPanelView";

export { createDetailBox, type DetailBox } from "./gearPanelDetail";

export type OverlayRoot = {
  root: Phaser.GameObjects.Container;
  kit: DgKit;
  lease: ModalInputLease;
  /** The modal shell: `suspend`/`resume` for a panel kept alive between opens. */
  modal: ModalPanel;
};

/**
 * Full-screen container (depth 500) over the warm near-black mockup backdrop,
 * holding the modal lease for `token` (the Town gear panel by default).
 */
export function createOverlayRoot(
  scene: Phaser.Scene,
  token: InputModalityToken = INPUT_MODALITY.townGear,
): OverlayRoot {
  const modal = openModalPanel(scene, {
    token,
    dimColor: 0x0c0a09,
    dimAlpha: 1,
    // The gradient below is opaque and full-screen.
    occludesWorld: true,
  });
  const root = modal.root;
  const lease = modal.lease;
  // Mockup `.screen` background: warm near-black vertical gradient.
  const grad = scene.add.graphics();
  grad.fillGradientStyle(0x1b1511, 0x1b1511, 0x0f0c0a, 0x0f0c0a, 1);
  grad.fillRect(0, 0, GAME.width, GAME.height * 0.45);
  grad.fillGradientStyle(0x0f0c0a, 0x0f0c0a, 0x0a0807, 0x0a0807, 1);
  grad.fillRect(0, GAME.height * 0.45, GAME.width, GAME.height * 0.55);
  root.add(grad);
  return { root, kit: new DgKit(scene, root), lease, modal };
}

export type Card = {
  box: Box;
  tile: Tile;
  name: Phaser.GameObjects.Text;
  price: Phaser.GameObjects.Text;
  coin: Phaser.GameObjects.Image | null;
  meta: Phaser.GameObjects.Text;
  /** Stat line runs, created on demand and laid out left to right. */
  statLine: StatLine;
  lock: Phaser.GameObjects.Image | null;
  tap: Tap | null;
  /** Opens the expanded info card; null when the card has no item info. */
  infoTap: Tap | null;
  key: number | null;
  show(view: ShopCardView | null): void;
};

export const CARD_W = 246;
export const CARD_H = 70;
/** Baseline of the title row: the name, the price and its coin all centre here. */
const TITLE_ROW_Y = 19;
/** Right padding shared by the price and the two text rows below it. */
const CARD_PAD_R = 10;
/** Gap between the price's left edge and the coin icon. */
const COIN_GAP = 10;
/** Extra room the corner `i` badge needs on the stat and meta rows. */
const BADGE_PAD = 40;

export function createCard(
  kit: DgKit,
  x: number,
  y: number,
  onTap: ((card: Card) => void) | null,
  onInfo: ((view: ShopCardView) => void) | null = null,
): Card {
  const box = kit.box(x, y, CARD_W, CARD_H, {
    fill: DG_THEME.bgRaised,
    stroke: DG_THEME.borderIron,
    radius: 10,
    frame: "dark",
  });
  const tile = kit.tile(x + 8, y + 8, 54, null);
  const lock = kit.icon(x + 35, y + 35, "lock", 30, DG_THEME.textMuted);
  const name = kit.text(x + 72, y + 9, "", { size: 15, bold: true });
  // Price shares the name row, centred on the coin icon and directly beside it,
  // so the meta and stat rows below are clear of it.
  const price = kit.text(x + CARD_W - CARD_PAD_R, y + TITLE_ROW_Y, "", {
    size: 16,
    title: true,
    color: DG_THEME.accentGoldBright,
    originX: 1,
    originY: 0.5,
  });
  const coin = kit.icon(
    x + CARD_W - 60,
    y + TITLE_ROW_Y,
    "coins",
    14,
    DG_THEME.accentGold,
  );
  const meta = kit.text(x + 72, y + 31, "", {
    size: 12,
    color: DG_THEME.textSecondary,
  });
  /** Stat line: runs grow to fit the item, so no stat is dropped by a pool. */
  const stats = statLine(kit, 12, meta);
  // Expanded-info button: bottom-right corner, above the card's own tap target.
  // Most cards never show one (sold-out stock, consumables, hidden cards), so
  // both are built the first time a card holds an item with info.
  let infoBox: Box | null = null;
  let infoGlyph: Phaser.GameObjects.Text | null = null;
  const ensureInfo = (): void => {
    if (infoGlyph) return;
    infoBox = kit.box(x + CARD_W - 26, y + CARD_H - 26, 18, 18, {
      fill: DG_THEME.bgSlot,
      stroke: DG_THEME.borderSteel,
      strokeWidth: 1,
      radius: 9,
    });
    infoGlyph = kit.text(x + CARD_W - 17, y + CARD_H - 16, "i", {
      size: 11,
      title: true,
      bold: true,
      color: DG_THEME.accentGold,
      originX: 0.5,
      originY: 0.5,
    });
    // Keep the card's z position: built last, it would draw over the detail
    // card that grows up across the grid.
    kit.root.moveTo(infoBox.g, kit.root.getIndex(meta) + 1);
    kit.root.moveTo(infoGlyph, kit.root.getIndex(infoBox.g) + 1);
  };
  let current: ShopCardView | null = null;
  let infoTap: Tap | null = null;
  /** Built on the first view that has info to show, then kept in sync. */
  const paintInfo = (showInfo: boolean): void => {
    if (showInfo) ensureInfo();
    infoBox?.g.setVisible(showInfo);
    infoGlyph?.setVisible(showInfo);
    infoTap?.setEnabled(showInfo);
  };
  const card: Card = {
    box,
    tile,
    name,
    price,
    coin,
    meta,
    statLine: stats,
    lock,
    tap: null,
    infoTap: null,
    key: null,
    show: (v) => {
      const on = v !== null;
      current = v;
      card.key = v?.key ?? null;
      for (const go of [box.g, name, price, coin, meta]) go?.setVisible(on);
      stats.hide();
      tile.setVisible(on);
      lock?.setVisible(on && !!v?.locked);
      card.tap?.setEnabled(on && !v?.locked);
      const showInfo = on && !!v?.info && !!onInfo;
      paintInfo(showInfo);
      if (!v) return;
      box.paint(
        v.selected
          ? {
              fill: DG_THEME.bgSelected,
              stroke: DG_THEME.accentGoldBright,
              strokeWidth: 2,
              radius: 10,
              frame: "ornate",
            }
          : {
              fill: v.locked ? DG_THEME.bgSlot : DG_THEME.bgRaised,
              stroke: DG_THEME.borderIron,
              radius: 10,
              frame: "dark",
            },
      );
      tile.show(v.tile, { dim: v.locked });
      tile.icon?.setVisible(!v.locked);
      price.setText(v.price);
      setTextColor(price, v.priceColor);
      const pw = price.width || 0;
      coin
        ?.setPosition(x + CARD_W - CARD_PAD_R - pw - COIN_GAP, y + TITLE_ROW_Y)
        .setAlpha(v.locked ? 0.5 : 1);
      setTextColor(name, v.nameColor);
      setTextGlow(name, v.tile.color, !!v.glow);
      fitText(name, v.name, CARD_W - 72 - pw - 30);
      // Meta and stats share one right edge, clear of the corner badge.
      const textRight = x + CARD_W - (showInfo ? BADGE_PAD : CARD_PAD_R + 4);
      setTextColor(meta, v.metaColor);
      fitText(meta, v.meta, textRight - (x + 72));
      // Stat line: every stat, measured left to right and trimmed once full.
      stats.layout(
        v.statParts ?? [{ text: v.stat }],
        x + 72,
        y + 48,
        textRight,
        DG_THEME.textSecondary,
      );
    },
  };
  if (onInfo) {
    infoTap = kit.tap(x + CARD_W - 28, y + CARD_H - 28, 22, 22, (event) => {
      // Sits inside the card's own tap: only one of them should act.
      event?.stopPropagation?.();
      if (current?.info) onInfo(current);
    });
    card.infoTap = infoTap;
  }
  if (onTap) card.tap = kit.tap(x, y, CARD_W, CARD_H, () => onTap(card));
  card.show(null);
  return card;
}

export type ActionBar = {
  buttons: Button[];
  /** Current action id per button (null = hidden). */
  ids: (ActionView["id"] | null)[];
  show(actions: ActionView[]): void;
};

/** Bar geometry: `n` buttons fill 16–524 with an 8 px gap (one spans it all). */
function actionSlots(n: number): { x: number; w: number }[] {
  const gap = 8;
  const w = Math.floor((508 - gap * (n - 1)) / n);
  return Array.from({ length: n }, (_, i) => ({ x: 16 + i * (w + gap), w }));
}

/** Bottom bar with up to `max` buttons; one action spans the full width. */
export function createActionBar(
  kit: DgKit,
  y: number,
  h: number,
  onAction: (id: ActionView["id"]) => void,
  max = 2,
): ActionBar {
  const slots = actionSlots(max);
  const bar: ActionBar = {
    buttons: [],
    ids: slots.map(() => null),
    show: (actions) => {
      // Re-space for the actions actually shown (1, 2 or 3 buttons).
      const shown = actionSlots(Math.max(1, Math.min(actions.length, max)));
      bar.buttons.forEach((b, i) => {
        const a = actions[i];
        bar.ids[i] = a?.id ?? null;
        if (!a) {
          b.set({ visible: false });
          return;
        }
        const slot = shown[i]!;
        b.set({
          visible: true,
          label: a.label,
          style: a.style,
          icon: a.icon,
          enabled: a.enabled,
          x: slot.x,
          w: slot.w,
        });
      });
    },
  };
  for (let i = 0; i < max; i++) {
    const slot = slots[i]!;
    bar.buttons.push(
      kit.button(slot.x, y, slot.w, h, "", "neutral", null, () => {
        const id = bar.ids[i];
        if (id) onAction(id);
      }),
    );
  }
  return bar;
}
