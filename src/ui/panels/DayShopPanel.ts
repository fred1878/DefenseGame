import type Phaser from "phaser";
import { playUiSfx } from "../../audio/uiSfx";
import type { DayShopDef } from "../../core/data/normalizeDayShops";
import type { EconomyPolicy } from "../../core/economyPolicy";
import type { SaveGame } from "../../core/save/saveTypes";
import { INPUT_MODALITY } from "../../input/inputModality";
import {
  activeDayShopSession,
  buyDayShopOffer,
  dayShopOfferPrice,
  endDayShopSession,
  type DayShopContext,
} from "../../systems/dayShopRules";
import type { ShopOffer } from "../../gear/shops";
import { DG_THEME } from "../theme/dgTheme";
import type { Button, DgKit, Tap } from "../gearPanel/dgPanelKit";
import type { CardLabel } from "../gearPanel/cardLabelAtlas";
import { createOverlayRoot } from "../gearPanel/gearPanelChrome";
import { playPanelSfx } from "../gearPanel/panelSfx";
import { addTapTarget, type E2eTapTargets } from "./panelE2E";

const ROW_X = 16;
const ROW_W = 508;
const ROWS_TOP = 196;
const ROW_H = 104;
const ROW_GAP = 10;
const MAX_ROWS = 5;
const NOTE_Y = 900;
const BTN_Y = 1042;
const BTN_H = 56;

export type DayShopPanelHooks = {
  getSave: () => SaveGame;
  onSaveChange: (save: SaveGame) => void;
  onDismiss?: (() => void) | undefined;
  shop: DayShopDef;
  ctx: DayShopContext;
  policy?: EconomyPolicy | undefined;
};

type OfferCell = {
  box: ReturnType<DgKit["box"]>;
  title: CardLabel;
  meta: Phaser.GameObjects.Text;
  button: Button;
};

function offerName(offer: ShopOffer, ctx: DayShopContext): string {
  if (offer.kind === "consumable") {
    return ctx.consumables.items[offer.id]?.name ?? offer.id;
  }
  return ctx.catalog.bases[offer.item.baseId]?.name ?? offer.item.baseId;
}

/**
 * Special shop session overlay (`day_shops.json`): shows today's rolled stock
 * once, writes purchases to the save, and ends the session when dismissed.
 */
export class DayShopPanel {
  private readonly root: Phaser.GameObjects.Container;
  private readonly kit: DgKit;
  private readonly lease: ReturnType<typeof createOverlayRoot>["lease"];
  private readonly gold: CardLabel;
  private readonly closeTap: Tap;
  private readonly cells: OfferCell[] = [];
  private readonly note: Phaser.GameObjects.Text;
  private readonly closeButton: Button;
  private readonly visibleOffers: (ShopOffer | null)[] = [];
  private tornDown = false;

  constructor(
    scene: Phaser.Scene,
    private readonly hooks: DayShopPanelHooks,
  ) {
    const o = createOverlayRoot(scene, INPUT_MODALITY.townDayShop);
    playUiSfx(scene, "panelOpen");
    this.root = o.root;
    this.kit = o.kit;
    this.lease = o.lease;
    const kit = this.kit;

    const head = kit.header(hooks.shop.title, () => this.close(), "coins");
    this.gold = head.gold;
    this.closeTap = head.close;
    kit.label(
      ROW_X,
      174,
      "Today's stock — once rolled, it closes with the session.",
      {
        size: 11,
        color: DG_THEME.textSecondary,
        originY: 0.5,
      },
    );
    for (let i = 0; i < MAX_ROWS; i++) {
      const y = ROWS_TOP + i * (ROW_H + ROW_GAP);
      const cell: OfferCell = {
        box: kit.box(ROW_X, y, ROW_W, ROW_H, {
          fill: DG_THEME.bgRaised,
          stroke: DG_THEME.borderIron,
          strokeWidth: 1,
          radius: 12,
        }),
        title: kit.label(ROW_X + 18, y + 28, "", {
          size: 15,
          bold: true,
          originY: 0.5,
        }),
        meta: kit.text(ROW_X + 18, y + 54, "", {
          size: 11,
          color: DG_THEME.accentGoldBright,
          originY: 0.5,
          wrap: 310,
        }),
        button: kit.button(
          ROW_X + 356,
          y + 26,
          ROW_W - 374,
          52,
          "Buy",
          "buy",
          "coins",
          () => this.buy(i),
          { size: 14 },
        ),
      };
      this.cells.push(cell);
    }
    this.note = kit.text(270, NOTE_Y, "", {
      size: 12,
      color: DG_THEME.textSecondary,
      originX: 0.5,
      originY: 0.5,
      wrap: 480,
    });
    this.closeButton = kit.button(
      ROW_X,
      BTN_Y,
      ROW_W,
      BTN_H,
      "Close shop",
      "neutral",
      null,
      () => this.close(),
      { size: 16 },
    );
    this.closeButton.tap.zone.setData("testid", "day-shop-close");
    this.refresh();
  }

  private refresh(): void {
    const save = this.hooks.getSave();
    this.gold.setText(`${save.gold}g`);
    const session = activeDayShopSession(save, this.hooks.shop.id);
    const offers = session?.stock ?? [];
    this.cells.forEach((cell, i) => {
      const offer = offers[i] ?? null;
      this.visibleOffers[i] = offer;
      const on = offer !== null;
      cell.box.g.setVisible(on);
      cell.title.setVisible(on);
      cell.meta.setVisible(on);
      if (!offer) {
        cell.button.set({ visible: false, enabled: false });
        return;
      }
      const price = dayShopOfferPrice(offer, this.hooks.shop, this.hooks.ctx);
      const qty = offer.qty === null ? "∞" : String(offer.qty);
      cell.title.setText(offerName(offer, this.hooks.ctx));
      cell.meta.setText(
        price === null ? `Qty ${qty} · unavailable` : `${price}g · Qty ${qty}`,
      );
      cell.button.set({
        visible: true,
        enabled: price !== null && offer.qty !== 0,
        label: "Buy",
      });
    });
  }

  private buy(index: number): void {
    const result = buyDayShopOffer(
      this.hooks.getSave(),
      this.hooks.shop,
      index,
      this.hooks.ctx,
      this.hooks.policy,
    );
    if (!result.ok) {
      playPanelSfx(this.kit.scene, "error");
      this.note.setText(result.message);
      this.refresh();
      return;
    }
    playPanelSfx(this.kit.scene, "equip");
    this.note.setText(result.message);
    this.hooks.onSaveChange(result.save);
    this.refresh();
  }

  private close(): void {
    if (this.tornDown) return;
    const save = this.hooks.getSave();
    const next = endDayShopSession(save, this.hooks.shop.id);
    if (next !== save) this.hooks.onSaveChange(next);
    this.destroy();
  }

  destroy(): void {
    if (this.tornDown) return;
    this.tornDown = true;
    playUiSfx(this.kit.scene, "panelClose");
    this.lease.release();
    if (this.root.active) this.root.destroy();
    this.hooks.onDismiss?.();
  }

  e2eTapTargets(): E2eTapTargets {
    const out: E2eTapTargets = { "day-shop-panel": { x: 270, y: 60 } };
    addTapTarget(out, "day-shop-close", this.closeTap);
    addTapTarget(out, "day-shop-close-button", this.closeButton.tap);
    this.cells.forEach((cell, i) => {
      if (this.visibleOffers[i] && cell.button.visible && cell.button.enabled) {
        addTapTarget(out, `day-shop-buy-${i}`, cell.button.tap);
      }
    });
    return out;
  }
}
