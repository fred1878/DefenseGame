import type Phaser from "phaser";
import { playUiSfx } from "../../audio/uiSfx";
import { addTapTarget, type E2eTapTargets } from "./panelE2E";
import { gearCommandSfx, playPanelSfx } from "../gearPanel/panelSfx";
import type { SaveGame } from "../../core/save/saveTypes";
import type { ModalPanel } from "../../input/modalBackdrop";
import { DG_THEME } from "../theme/dgTheme";
import type { CardLabel } from "../gearPanel/cardLabelAtlas";
import { DgKit, type Box, type Tap } from "../gearPanel/dgPanelKit";
import {
  createActionBar,
  createCard,
  createDetailBox,
  createOverlayRoot,
  type ActionBar,
  type Card,
  type DetailBox,
} from "../gearPanel/gearPanelChrome";
import {
  createGearPanelState,
  pageCount,
  pageSize,
  reduceGearPanel,
  visibleRows,
  type GearFilter,
  type GearPanelCommand,
  type GearPanelContext,
  type GearPanelState,
} from "../gearPanel/gearPanelLogic";
import {
  requestActions,
  requestCards,
  requestDetail,
  traderRequests,
} from "../gearPanel/requestPanelLogic";
import {
  createItemInfoOverlay,
  type ItemInfoOverlay,
} from "../gearPanel/itemInfoOverlay";
import {
  filterChips,
  lockedCards,
  shopActions,
  shopCards,
  shopDetail,
  shopFootnote,
  shopHeader,
  shopSections,
  type ActionView,
  type ShopCardView,
} from "../gearPanel/shopPanelView";

const GRID_TOP = 242;
const ROW_PITCH = 78;
const COLS_X = [16, 278] as const;
const DETAIL_TOP = 742;
const DETAIL_BOTTOM = 1086;
const ACTION_Y = 1100;

type Chip = {
  id: GearFilter | null;
  box: ReturnType<DgKit["box"]>;
  label: CardLabel;
  tap: Tap;
};

/**
 * Blacksmith / Trader overlay (DG Theme): Buy / Sell tabs, filter chips, a
 * 2-column card grid with "Coming soon" stock, detail + compare and one
 * bottom action bar. Upgrade / reroll show in the bar when nothing is selected.
 * The Sell tab's "Sell all" sells what the active filter shows at the usual
 * sell-back rate.
 */
export class ShopPanel {
  private readonly kit: DgKit;
  private readonly modal: ModalPanel;
  private readonly subtitle: CardLabel;
  private readonly goldText: CardLabel;
  private readonly closeTap: Tap;
  private readonly tabs: ReturnType<DgKit["tabs"]>;
  private readonly chips: Chip[] = [];
  private readonly sortTap: Tap;
  private readonly sortBox: Box;
  private readonly sortIcon: Phaser.GameObjects.Image | null;
  private readonly stockLabel: ReturnType<DgKit["section"]>;
  private readonly soonLabel: ReturnType<DgKit["section"]>;
  private readonly pager: ReturnType<DgKit["pager"]>;
  private readonly cards: Card[] = [];
  /** "Coming soon" cards, built the first time locked stock is shown. */
  private readonly locked: Card[] = [];
  private readonly lockedKit: DgKit;
  private readonly lockedLayer: Phaser.GameObjects.Container;
  private readonly detail: DetailBox;
  private readonly actionBar: ActionBar;
  private readonly footnote: CardLabel;
  private readonly itemInfo: ItemInfoOverlay;
  private state: GearPanelState;
  private perPage = 12;
  private tornDown = false;
  /** Closed but kept built; `reopen()` shows it again without rebuilding. */
  private closed = false;

  constructor(
    scene: Phaser.Scene,
    private readonly getSave: () => SaveGame,
    private readonly onSaveChange: (save: SaveGame) => void,
    private readonly onDismiss: (() => void) | undefined,
    private readonly ctx: GearPanelContext,
  ) {
    if (!ctx.shop) throw new Error("ShopPanel needs a shop context");
    this.state = createGearPanelState("shop");
    const o = createOverlayRoot(scene);
    playUiSfx(scene, "panelOpen");
    this.kit = o.kit;
    this.modal = o.modal;
    const kit = this.kit;

    const head = kit.header(
      shopHeader(ctx, getSave(), this.state).title,
      () => this.close(),
      ctx.shop.id === "blacksmith" ? "hammer" : "coins",
    );
    this.subtitle = head.subtitle;
    this.goldText = head.gold;
    this.closeTap = head.close;
    this.tabs = kit.tabs([
      {
        label: "Buy",
        icon: ctx.shop.id === "blacksmith" ? "hammer" : "coins",
        onTap: () => this.dispatch({ type: "tab", tab: "shop" }),
      },
      {
        label: "Sell",
        icon: "coins",
        onTap: () => this.dispatch({ type: "tab", tab: "bag" }),
      },
      // The trader also posts nightly buy requests ("Wants").
      ...(ctx.shop.id === "trader"
        ? [
            {
              label: "Wants",
              icon: "star" as const,
              onTap: () => this.dispatch({ type: "tab", tab: "requests" }),
            },
          ]
        : []),
    ]);

    for (let i = 0; i < 5; i++) {
      const box = kit.box(16, 176, 60, 32, {
        fill: DG_THEME.bgRaised,
        radius: 16,
      });
      const label = kit.label(28, 192, "", { size: 13, originY: 0.5 });
      const chip: Chip = {
        id: null,
        box,
        label,
        tap: kit.tap(16, 172, 60, 40, () => {
          if (chip.id) this.dispatch({ type: "filter", filter: chip.id });
        }),
      };
      this.chips.push(chip);
    }
    this.sortBox = kit.box(476, 176, 48, 32, {
      fill: DG_THEME.buttonNeutral,
      stroke: DG_THEME.borderSteel,
      radius: 10,
      frame: "btn",
    });
    this.sortIcon = kit.icon(500, 192, "sort", 18);
    this.sortTap = kit.tap(470, 170, 60, 44, () =>
      this.dispatch({ type: "sort" }),
    );

    this.stockLabel = kit.section(226);
    this.pager = kit.pager(456, 506, 226, (delta) =>
      this.dispatch({ type: "page", delta }),
    );

    this.soonLabel = kit.section(GRID_TOP + 5 * ROW_PITCH + 12);
    // Locked stock is rare (the trader never has any), so its cards are built
    // on first use. The layer keeps them under the detail card, which can grow
    // up over this row.
    this.lockedLayer = scene.add.container(0, 0);
    kit.root.add(this.lockedLayer);
    this.lockedKit = new DgKit(scene, this.lockedLayer);
    // A wide item's card may cover the stock grid to show all of its compare
    // rows; its minimise button gives the grid back.
    this.detail = createDetailBox(
      kit,
      DETAIL_TOP,
      DETAIL_BOTTOM,
      (view) => this.itemInfo.open(view),
      GRID_TOP - 24,
    );
    this.actionBar = createActionBar(
      kit,
      ACTION_Y,
      50,
      (id) => this.onAction(id),
      3,
    );
    this.footnote = kit.label(270, 1172, "", {
      size: 12,
      color: DG_THEME.textSecondary,
      originX: 0.5,
      originY: 0.5,
    });
    this.itemInfo = createItemInfoOverlay(scene);
    this.refresh();
    kit.whenTitleFontReady(() => {
      if (!this.tornDown) this.refresh();
    }, [this.lockedKit]);
  }

  private readonly onCardTap = (card: Card): void => {
    if (card.key === null) return;
    this.dispatch(
      this.state.tab === "bag"
        ? { type: "select", uid: card.key }
        : { type: "selectOffer", index: card.key },
    );
  };

  /** The card's `i` button opens the item's expanded info card. */
  private readonly openCardInfo = (view: ShopCardView): void => {
    if (view.info) this.itemInfo.open(view.info);
  };

  /**
   * Build the grid's card slots up to `count`, the items the current page
   * actually shows, so a nine-item shop does not pay for twelve cards' worth of
   * boxes and labels. A card keeps its grid position by index.
   */
  private ensureCards(count: number): void {
    while (this.cards.length < count) {
      const i = this.cards.length;
      this.cards.push(
        createCard(
          this.kit,
          COLS_X[i % 2]!,
          GRID_TOP + Math.floor(i / 2) * ROW_PITCH,
          this.onCardTap,
          { onInfo: this.openCardInfo },
        ),
      );
    }
  }

  /** Build "Coming soon" cards up to `count` (0 while no stock is locked). */
  private ensureLockedCards(count: number): void {
    while (this.locked.length < count) {
      const i = this.locked.length;
      this.locked.push(
        createCard(
          this.lockedKit,
          COLS_X[i]!,
          GRID_TOP + 5 * ROW_PITCH + 28,
          null,
          {
            lock: true,
          },
        ),
      );
    }
  }

  private onAction(id: ActionView["id"]): void {
    const cmd: Record<ActionView["id"], GearPanelCommand> = {
      buy: { type: "buy" },
      buyEquip: { type: "buyEquip" },
      sell: { type: "sell" },
      sellAll: { type: "sellAll" },
      equip: { type: "equip" },
      unequip: { type: "unequip" },
      upgrade: { type: "upgradeShop" },
      reroll: { type: "reroll" },
      fill: { type: "fillRequest" },
    };
    this.dispatch(cmd[id]);
  }

  private dispatch(cmd: GearPanelCommand): void {
    this.itemInfo.close();
    const prev = this.getSave();
    const { save, state } = reduceGearPanel(
      this.ctx,
      prev,
      this.state,
      cmd,
      this.perPage,
    );
    this.state = state;
    playPanelSfx(this.kit.scene, gearCommandSfx(cmd.type, save !== prev));
    if (save !== prev) this.onSaveChange(save);
    this.refresh();
  }

  private refresh(): void {
    const save = this.getSave();
    const ctx = this.ctx;
    const st = this.state;
    const head = shopHeader(ctx, save, st);
    // Shrink rather than trim: the trader's line ends in "New stock every
    // night" and the tail is the part worth keeping.
    this.subtitle.shrink(head.subtitle, 244);
    this.goldText.shrink(head.gold, 62, 12);
    const wants = st.tab === "requests";
    this.tabs.set(st.tab === "shop" ? 0 : wants ? 2 : 1, [
      head.buyCount,
      head.sellCount,
      String(traderRequests(ctx, save).length),
    ]);

    // Chips: lay out left to right from their label widths (none on Wants).
    const chips = wants ? [] : filterChips(ctx, save, st);
    this.sortBox.g.setVisible(!wants);
    this.sortIcon?.setVisible(!wants);
    this.sortTap.setEnabled(!wants);
    let cx = 16;
    this.chips.forEach((chip, i) => {
      const v = chips[i];
      chip.id = v?.id ?? null;
      const on = !!v;
      chip.box.g.setVisible(on);
      chip.label.setVisible(on);
      chip.tap.setEnabled(on);
      if (!v) return;
      chip.label.setText(v.label);
      chip.label.setColor(
        v.active ? DG_THEME.accentGoldBright : DG_THEME.textSecondary,
      );
      chip.label.setFontStyle(v.active ? "bold" : "normal");
      const w = chip.label.width() + 26;
      chip.box.move(cx, 176, w, 32);
      chip.box.paint(
        v.active
          ? { fill: DG_THEME.accentGold, radius: 16, frame: "plateCrest" }
          : {
              fill: DG_THEME.bgRaised,
              stroke: DG_THEME.borderIron,
              radius: 16,
              frame: "plate",
            },
      );
      chip.label.setPosition(cx + 13, 192);
      chip.tap.move(cx, 172, w, 40);
      cx += w + 8;
    });

    const locked = wants ? [] : lockedCards(ctx, save, st);
    this.perPage = pageSize(ctx, locked.length > 0);
    const all = wants ? requestCards(ctx, save, st) : shopCards(ctx, save, st);
    const pages = pageCount(all.length, this.perPage);
    const page = Math.min(st.page, pages - 1);
    const shown = visibleRows(all, page, this.perPage);
    this.ensureCards(shown.length);
    this.cards.forEach((card, i) => {
      // Slots built for a larger page (before "Coming soon" took a row) are
      // hidden here, since `shown` has nothing for them.
      card.show(shown[i] ?? null);
    });

    const sec = wants
      ? {
          stock: { left: "Trader wants", right: `${all.length} today` },
          soon: { left: "", right: "" },
        }
      : shopSections(ctx, save, st, all.length);
    const sortNote = st.sort === "slot" ? "" : ` · by ${st.sort}`;
    this.stockLabel.left.setText(sec.stock.left.toUpperCase());
    const paged = pages > 1;
    this.stockLabel.right
      .setText(
        paged
          ? `${sec.stock.right}${sortNote} · ${page + 1}/${pages}`
          : `${sec.stock.right}${sortNote}`,
      )
      .setPosition(paged ? 432 : 524, 226);
    this.pager.set(page, pages);
    if (all.length === 0) {
      this.stockLabel.right.setText(
        st.tab === "bag"
          ? "Bag is empty — win nights to find gear"
          : wants
            ? "No requests left — new ones after the next night"
            : "Sold out — new stock after the next night",
      );
    }

    const showSoon = locked.length > 0;
    this.ensureLockedCards(locked.length);
    this.soonLabel.left.setText(showSoon ? sec.soon.left.toUpperCase() : "");
    this.soonLabel.right.setText(showSoon ? sec.soon.right : "");
    this.locked.forEach((card, i) => {
      card.show(showSoon ? (locked[i] ?? null) : null);
    });

    this.showDetail(save, st);
    this.actionBar.show(
      wants ? requestActions(ctx, save, st) : shopActions(ctx, save, st),
    );
    const foot = shopFootnote(ctx, st);
    this.footnote.setText(foot.text);
    this.footnote.setColor(foot.color);
  }

  /**
   * An idle card has no item to paint, so it stays unbuilt: the box is passed
   * null and shows its hint instead of creating ~90 slots nobody reads.
   */
  private showDetail(save: SaveGame, st: GearPanelState): void {
    const detail =
      st.tab === "requests"
        ? requestDetail(this.ctx, save, st)
        : shopDetail(this.ctx, save, st);
    this.detail.show(
      detail.idle ? null : detail,
      detail.idle ? detail.subline : "",
    );
  }

  /** True while the panel is on screen (closed panels stay built for reuse). */
  get isOpen(): boolean {
    return !this.closed && !this.tornDown;
  }

  /**
   * Close without destroying: hide the overlay, release the modal input and
   * keep every built object, so `reopen()` costs one refresh instead of a
   * rebuild (the warm open the benchmark measures).
   */
  close(): void {
    if (this.tornDown || this.closed) return;
    this.closed = true;
    playUiSfx(this.kit.scene, "panelClose");
    this.itemInfo.close();
    this.modal.suspend();
    this.onDismiss?.();
  }

  /** Show a closed panel again on the current save (tab, filter and page kept). */
  reopen(): void {
    if (this.tornDown) throw new Error("ShopPanel.reopen after destroy");
    if (!this.closed) return;
    this.closed = false;
    this.modal.resume();
    playUiSfx(this.kit.scene, "panelOpen");
    this.refresh();
  }

  destroy(): void {
    if (this.tornDown) return;
    const wasOpen = !this.closed;
    this.tornDown = true;
    this.itemInfo.destroy();
    this.modal.close();
    if (wasOpen) this.onDismiss?.();
  }

  e2eTapTargets(): E2eTapTargets {
    // A closed panel keeps its objects but is not on screen: report nothing, so
    // a stale id cannot be tapped from Town.
    if (!this.isOpen) return {};
    const out: E2eTapTargets = {};
    const add = (id: string, t: Tap) =>
      addTapTarget(out, id, t, { requireVisible: true });
    add("shop-close", this.closeTap);
    add("shop-tab-buy", this.tabs.taps[0]!);
    add("shop-tab-sell", this.tabs.taps[1]!);
    if (this.tabs.taps[2]) add("shop-tab-wants", this.tabs.taps[2]);
    add("shop-sort", this.sortTap);
    add("shop-prev", this.pager.prev);
    add("shop-next", this.pager.next);
    for (const chip of this.chips) {
      if (chip.id) add(`shop-chip-${chip.id}`, chip.tap);
    }
    this.cards.forEach((card, i) => {
      if (card.key !== null && card.tap) add(`shop-card-${i}`, card.tap);
    });
    if (this.detail.infoTap) add("shop-item-info", this.detail.infoTap);
    this.actionBar.buttons.forEach((b, i) => {
      const id = this.actionBar.ids[i];
      if (id && b.visible && b.enabled) add(`shop-${id}`, b.tap);
    });
    return out;
  }
}
