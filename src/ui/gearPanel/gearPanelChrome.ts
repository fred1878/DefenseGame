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
  cardStatLine,
  createCardLabel,
  type CardLabel,
} from "./cardLabelAtlas";
import { DgKit, type Button, type Tap } from "./dgPanelKit";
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
  /** Offer index / bag uid, or null while the slot shows nothing. */
  key: number | null;
  tap: Tap | null;
  show(view: ShopCardView | null): void;
};

export const CARD_W = 246;
export const CARD_H = 70;

/**
 * One grid card. The frame, tile and tap are built up front — a slot needs
 * them whether or not the page fills it — while the item's labels are built by
 * the first view that fills it, so each is created with the text and colour it
 * shows. A canvas Text costs three texture uploads to create whatever it holds
 * and more to restyle afterwards, so a label created empty and painted later
 * pays twice.
 */
export function createCard(
  kit: DgKit,
  x: number,
  y: number,
  onTap: ((card: Card) => void) | null,
  opts: { lock?: boolean } = {},
): Card {
  const box = kit.box(x, y, CARD_W, CARD_H, {
    fill: DG_THEME.bgRaised,
    stroke: DG_THEME.borderIron,
    radius: 10,
    frame: "dark",
  });
  const tile = kit.tile(x + 8, y + 8, 54, null);
  // Only the "Coming soon" layer shows a lock, so a stock card never builds
  // the image; a card that starts showing one builds it then.
  let lock: Phaser.GameObjects.Image | null = null;
  const ensureLock = (): void => {
    lock ??= kit.icon(x + 35, y + 35, "lock", 30, DG_THEME.textMuted);
  };
  if (opts.lock) ensureLock();
  /** Stat line: runs grow to fit the item, so no stat is dropped by a pool. */
  // Anchored to the tile's ring, the first object of the card: a run built on
  // the first show still draws under whatever the panel built after the card.
  const stats = cardStatLine(kit, 12, tile.ring);
  let name: CardLabel | null = null;
  let price: CardLabel | null = null;
  let coin: Phaser.GameObjects.Image | null = null;
  let meta: CardLabel | null = null;

  /**
   * Build the item's labels with the first view's text and colours. They are
   * bitmap labels from the shared atlas when the scene can bake one, which is
   * what keeps a trader open from uploading a texture per label.
   */
  const ensureLabels = (v: ShopCardView): void => {
    if (name) return;
    name = createCardLabel(kit, x + 72, y + 9, v.name, {
      size: 15,
      bold: true,
      color: v.nameColor,
      glow: v.glow,
    });
    price = createCardLabel(kit, x + CARD_W - 10, y + 30, v.price, {
      size: 16,
      title: true,
      color: v.priceColor,
      originX: 1,
    });
    // On the price's row: above it the ring lands on the name.
    coin = kit.icon(x + CARD_W - 60, y + 38, "coins", 14, DG_THEME.accentGold);
  };

  /** Selected / locked frame of the card. */
  const paintFrame = (v: ShopCardView): void => {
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
  };

  /** Name + price on the card; returns the price's width for the rows below. */
  const paintNamePrice = (v: ShopCardView): number => {
    if (!name || !price) return 0;
    // A bitmap label is tinted and re-laid out for a new price, not
    // re-rasterised and re-uploaded like a canvas Text.
    price.setText(v.price);
    price.setColor(v.priceColor);
    price.setVisible(true);
    const pw = price.width();
    coin
      ?.setVisible(true)
      .setPosition(x + CARD_W - 10 - pw - 10, y + 38)
      .setAlpha(v.locked ? 0.5 : 1);
    name.setVisible(true);
    name.setColor(v.nameColor);
    // The price sits on the stat row now, so the name has the full width.
    name.fit(v.name, CARD_W - 82);
    return pw;
  };

  /**
   * The meta line shares its row with the price, so it stops short of it; a
   * card without one runs its stats straight under the name.
   */
  const paintMeta = (v: ShopCardView, pw: number): void => {
    if (!v.meta) return;
    if (!meta) {
      meta = createCardLabel(kit, x + 72, y + 31, v.meta, {
        size: 12,
        color: v.metaColor,
      });
    }
    meta.setText(v.meta);
    meta.setColor(v.metaColor);
    meta.setVisible(true);
    meta.fit(v.meta, CARD_W - 82 - pw - 8);
  };

  const card: Card = {
    key: null,
    tap: null,
    show: (v) => {
      const on = v !== null;
      card.key = v?.key ?? null;
      box.g.setVisible(on);
      tile.setVisible(on);
      if (v?.locked) ensureLock();
      lock?.setVisible(on && !!v?.locked);
      card.tap?.setEnabled(on && !v?.locked);
      stats.hide();
      name?.setVisible(false);
      price?.setVisible(false);
      coin?.setVisible(false);
      meta?.setVisible(false);
      if (!v) return;
      ensureLabels(v);
      paintFrame(v);
      tile.show(v.tile, { dim: v.locked });
      tile.icon?.setVisible(!v.locked);
      const pw = paintNamePrice(v);
      paintMeta(v, pw);
      // Without a meta line the stats run beside the price, so they stop short
      // of it; a locked card keeps the full row under its unlock line.
      stats.layout(
        v.statParts ?? [{ text: v.stat }],
        x + 72,
        v.meta ? y + 48 : y + 36,
        x + CARD_W - 10 - (v.meta ? 0 : pw + 8),
        DG_THEME.textSecondary,
      );
    },
  };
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
