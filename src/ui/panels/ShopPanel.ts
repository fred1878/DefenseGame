import type Phaser from "phaser";
import { playUiSfx } from "../../audio/uiSfx";
import type { SaveGame } from "../../core/save/saveTypes";
import { nextBlacksmithUnlock, shopLevel } from "../../gear/shops";
import type { ModalPanel } from "../../input/modalBackdrop";
import { ACTION_BAND } from "../gearPanel/actionBand";
import type { CardLabel } from "../gearPanel/cardLabelAtlas";
import type { DgKit, Tap } from "../gearPanel/dgPanelKit";
import {
  type ActionBar,
  type Card,
  createActionBar,
  createDetailBox,
  createOverlayRoot,
  type DetailBox,
} from "../gearPanel/gearPanelChrome";
import {
  createGearPanelState,
  type GearPanelCommand,
  type GearPanelContext,
  type GearPanelState,
  listEntries,
  pageCount,
  pageSize,
  visibleRows,
} from "../gearPanel/gearPanelLogic";
import { isShopInterior, shopPanelLayoutY } from "../gearPanel/gearPanelState";
import { dispatchGearPanelCommand } from "../gearPanel/panelDispatch";
import {
  createItemInfoOverlay,
  type ItemInfoOverlay,
} from "../gearPanel/itemInfoOverlay";
import { gearCommandSfx, playPanelSfx } from "../gearPanel/panelSfx";
import { createCodexToast } from "../gearPanel/codexToast";
import {
  codexDiscoverNotice,
  newlyDiscoveredUniqueIds,
} from "../../gear/uniqueCodex";
import {
  requestActions,
  requestCards,
  requestDetail,
  traderRequests,
} from "../gearPanel/requestPanelLogic";
import { shopUpgradeView } from "../gearPanel/shopPanelLogic";
import {
  type ActionView,
  filterChips,
  lockedCards,
  shopActions,
  shopCards,
  shopDetail,
  shopHeader,
} from "../gearPanel/shopPanelView";
import {
  createShopUpgradeSheet,
  type ShopUpgradeSheet,
} from "../gearPanel/shopUpgradeSheet";
import { shopSkin, type ShopSkin } from "../theme/shopTheme";
import { addTapTarget, type E2eTapTargets } from "./panelE2E";
import { ShopCardGrid } from "./shopCardGrid";
import {
  SHOP_CHIP_ROW_MID,
  SHOP_PAGER_NEXT_X,
  SHOP_PAGER_PREV_X,
  ShopFilterChips,
} from "./shopFilterChips";
import { ShopLevelBelt } from "./shopLevelBelt";

const DETAIL_TOP = 760;

/**
 * Tabs and section headings: larger than the shared DG panels' 9 px macrotabs,
 * so Buy / Sell / Wants read clearly beside the shop's comparison slips.
 */
const HEAD_FACE = 14;

/**
 * Blacksmith / Trader overlay: Buy / Sell / Wants tabs, filter chips and a
 * 2-column grid of the mockup's comparison slips. Every surface takes the
 * shop's material — blued steel at the forge, oiled oak at the stall — and the
 * cards on a page carry their own compare band, so a purchase is decided on the
 * grid instead of one card at a time.
 *
 * The header carries the mockup's level belt — the rank, what the next level
 * costs, and a stall's reroll — while the bar at the foot keeps the card's own
 * actions. The filter row, page arrows and the slip grid live in their own modules.
 */
export class ShopPanel {
  private readonly kit: DgKit;
  private readonly skin: ShopSkin;
  private readonly modal: ModalPanel;
  private readonly goldText: CardLabel;
  /** The level belt under the title: rank, next price and the stall's reroll. */
  private readonly belt: ShopLevelBelt;
  private readonly closeTap: Tap;
  private readonly tabs: ReturnType<DgKit["tabs"]>;
  /** Category chips and the sort control, under the tab belt. */
  private readonly chipRow: ShopFilterChips;
  private readonly stockLabel: ReturnType<DgKit["section"]>;
  /** Backing for the empty-list note, so it stays readable on the room art. */
  private readonly emptyPlate: ReturnType<DgKit["box"]>;
  private readonly pager: ReturnType<DgKit["pager"]>;
  /** The page's slips, built up to its own count and then reused. */
  private readonly grid: ShopCardGrid;
  private readonly detail: DetailBox;
  private readonly actionBar: ActionBar;
  private readonly codexToast: ReturnType<typeof createCodexToast>;
  private readonly itemInfo: ItemInfoOverlay;
  /** The mockup's upgrade sheet: the belt's Upgrade opens it instead of buying. */
  private readonly upgradeSheet: ShopUpgradeSheet;
  private state: GearPanelState;
  private perPage = 8;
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
    this.skin = shopSkin(ctx.shop.id);
    const skin = this.skin;
    const overlayOpts = isShopInterior(ctx)
      ? {
          shopInterior: true,
          ...(ctx.shopBandTop === undefined
            ? {}
            : { shopBandTop: ctx.shopBandTop }),
        }
      : undefined;
    const o = createOverlayRoot(scene, undefined, skin, overlayOpts);
    playUiSfx(scene, "panelOpen");
    this.kit = o.kit;
    this.modal = o.modal;
    const kit = this.kit;
    const bandTop = ctx.shopBandTop ?? 0;
    const ly = (y: number) => shopPanelLayoutY(y, bandTop);

    const head = kit.header(
      shopHeader(ctx, getSave(), this.state).title,
      () => this.close(),
      { belt: true },
    );
    this.goldText = head.gold;
    this.closeTap = head.close;
    // The mockup's level belt, in the plate's foot the kit opened for it.
    this.belt = new ShopLevelBelt(kit, skin, head.belt, {
      upgrade: () => this.openUpgradeSheet(),
      reroll: () => this.dispatch({ type: "reroll" }),
    });
    this.tabs = kit.tabs(
      [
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
      ],
      HEAD_FACE,
    );

    this.chipRow = new ShopFilterChips(kit, skin, {
      filter: (id) => this.dispatch({ type: "filter", filter: id }),
      sort: () => this.dispatch({ type: "sort" }),
    });

    // Built before the note so the plate stays behind the sentence.
    this.emptyPlate = kit.box(24, ly(292), 492, 36, {
      fill: skin.plate,
      stroke: skin.plateEdge,
      strokeWidth: 2,
      radius: 0,
    });
    this.emptyPlate.g.setVisible(false);
    this.stockLabel = kit.section(ly(210), HEAD_FACE);
    this.stockLabel.right.setColor(skin.ink);
    this.pager = kit.pager(
      SHOP_PAGER_PREV_X,
      SHOP_PAGER_NEXT_X,
      SHOP_CHIP_ROW_MID,
      (delta) => this.dispatch({ type: "page", delta }),
    );

    // A wide item's card grows over the stock grid to show all of its compare
    // rows; its minimise button gives the grid back.
    this.detail = createDetailBox(
      kit,
      bandTop > 0 ? 488 : DETAIL_TOP,
      bandTop > 0 ? 612 : ly(ACTION_BAND.detailBottom),
      (view) => this.itemInfo.open(view),
      skin,
      (slot) => this.dispatch({ type: "compareSlot", slot }),
      bandTop === 0,
    );
    this.actionBar = createActionBar(
      kit,
      ly(ACTION_BAND.actionY),
      ACTION_BAND.actionH,
      (id) => this.onAction(id),
      3,
    );
    this.codexToast = createCodexToast(kit, {
      x: 70,
      y: ly(1076),
      w: 400,
      h: 40,
    });
    this.itemInfo = createItemInfoOverlay(scene, this.modal.root);
    // Built on its first open: a shop that never upgrades never pays for it.
    this.upgradeSheet = createShopUpgradeSheet(
      scene,
      this.skin,
      {
        confirm: () => this.confirmUpgrade(),
        close: () => this.upgradeSheet.close(),
      },
      this.modal.root,
    );
    // The slips go under the item sheet, which is built above.
    this.grid = new ShopCardGrid(
      this.kit,
      this.skin,
      this.detail.under,
      this.onCardTap,
      this.onCardHold,
    );
    this.refresh();
    kit.whenTitleFontReady(() => {
      if (this.tornDown) return;
      // The face arrived: measure the titles again even if the save matches.
      this.paintKey = "";
      this.refresh();
    });
  }

  private readonly onCardTap = (card: Card): void => {
    if (card.key === null) return;
    this.dispatch(
      this.state.tab === "bag"
        ? { type: "select", uid: card.key }
        : { type: "selectOffer", index: card.key },
    );
  };

  /** A held Sell-tab slip locks or unlocks the bag item it shows. */
  private readonly onCardHold = (card: Card): void => {
    if (!this.isOpen || card.key === null || this.state.tab !== "bag") return;
    this.dispatch({ type: "lock", uid: card.key });
  };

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

  /** Open the sheet on today's level: what the next one would buy. */
  private openUpgradeSheet(): void {
    const view = shopUpgradeView(this.ctx, this.getSave());
    if (!view) return;
    this.itemInfo.close();
    this.upgradeSheet.open(view);
  }

  /**
   * The sheet's confirm: buy the level, then keep the sheet open to report
   * what it bought — the level's own changes and the shopkeeper's line, which
   * is the purchase feedback a shop with no undo can honestly give. A refused
   * purchase keeps the sheet on the refusal instead.
   */
  private confirmUpgrade(): void {
    const shop = this.ctx.shop!.id;
    const before = this.getSave().buildings[shop] ?? 0;
    this.dispatch({ type: "upgradeShop" });
    const after = this.getSave().buildings[shop] ?? 0;
    const view = shopUpgradeView(
      this.ctx,
      this.getSave(),
      after > before ? { bought: after } : {},
    );
    if (view) this.upgradeSheet.open(view);
    else this.upgradeSheet.close();
  }

  private dispatch(cmd: GearPanelCommand): void {
    const before = this.getSave();
    dispatchGearPanelCommand({
      ctx: this.ctx,
      save: before,
      state: this.state,
      cmd,
      perPage: this.perPage,
      closeItemInfo: () => this.itemInfo.close(),
      setState: (next) => {
        this.state = next;
      },
      playSfx: (type, changed) =>
        playPanelSfx(this.kit.scene, gearCommandSfx(type, changed)),
      onSaveChange: (save) => {
        this.onSaveChange(save);
        const fresh = newlyDiscoveredUniqueIds(before, save);
        if (fresh.length > 0) {
          this.codexToast.show(codexDiscoverNotice(this.ctx.catalog, fresh));
        }
      },
      refresh: () => this.refresh(),
    });
  }

  /** Last save + view the slips were painted for. A matching reopen paints nothing. */
  private paintKey = "";

  private refresh(): void {
    const save = this.getSave();
    const ctx = this.ctx;
    const st = this.state;
    const key = JSON.stringify({
      gold: save.gold,
      night: save.night,
      buildings: save.buildings,
      shops: save.shops,
      gear: save.gear,
      talents: save.talents,
      tab: st.tab,
      view: st.view,
      filter: st.filter,
      tabFilter: st.tabFilter,
      sort: st.sort,
      tabSort: st.tabSort,
      armed: st.sellAllArmed,
      page: st.page,
      offer: st.selectedOffer,
      uid: st.selectedUid,
      compareSlot: st.compareSlot,
      consumable: st.selectedConsumable,
      status: st.status,
    });
    if (key === this.paintKey) return;
    this.paintKey = key;
    const head = shopHeader(ctx, save, st);
    // The material header runs the purse at 20px, so it gets the room between
    // the title and the coin before it shrinks a digit at all.
    this.goldText.shrink(head.gold, 90, 12);
    // The level belt: the rank, then what the next level (and a reroll) costs.
    this.belt.show(head.level);
    const wants = st.tab === "requests";
    this.tabs.set(st.tab === "shop" ? 0 : wants ? 2 : 1, [
      head.buyCount,
      head.sellCount,
      String(traderRequests(ctx, save).length),
    ]);

    this.chipRow.layout(wants ? [] : filterChips(st), st.sort);

    // The page decides which slips get their compare band: only the cards on
    // screen pay for walking the equipped gear (or the bag, on a request).
    this.perPage = pageSize(ctx);
    const entries = wants ? null : listEntries(ctx, save, st);
    // A wants page has no entry list; the length read below is the buy page's.
    const entryCount = entries?.length ?? 0;
    const total = wants ? traderRequests(ctx, save).length : entryCount;
    const pages = pageCount(total, this.perPage);
    const page = Math.min(st.page, pages - 1);
    // A request's row is its index: there is no entry list behind it, so the
    // page's keys come from the indices the page will show.
    const rows: readonly { key: number }[] =
      entries ?? Array.from({ length: total }, (_, i) => ({ key: i }));
    const pageKeys = new Set(
      visibleRows(rows, page, this.perPage).map((e) => e.key),
    );
    const all = wants
      ? requestCards(ctx, save, st, { visible: pageKeys })
      : shopCards(ctx, save, st, { visible: pageKeys });
    const shown = visibleRows(all, page, this.perPage);

    // Locked catalogue rows are dimmed slips in the same grid: on the last page
    // they take the slots the stock did not fill.
    const locked = wants
      ? []
      : lockedCards(ctx, save, st, Math.max(0, this.perPage - shown.length));
    this.grid.show([...shown, ...locked]);

    // Locked slips still fill the grid when a filter has no stock, so the
    // empty note is only for a grid with nothing on it.
    const gridEmpty = shown.length === 0 && locked.length === 0;
    this.layoutHeading(
      gridEmpty ? this.emptyNote(wants) : "",
      this.unlockHint(locked.length),
      page,
      pages,
    );

    this.showDetail(save, st);
    this.actionBar.show(
      wants ? requestActions(ctx, save, st) : shopActions(ctx, save, st),
    );
  }

  /** Empty-list note, next unlock, and the page arrows. Stock counts stay off the grid. */
  private layoutHeading(
    empty: string,
    hint: string,
    page: number,
    pages: number,
  ): void {
    this.stockLabel.left
      .setText(hint)
      .setVisible(hint.length > 0)
      .setPosition(16, this.unlockHintY());
    const showEmpty = empty.length > 0;
    this.emptyPlate.g.setVisible(showEmpty);
    this.stockLabel.right
      .setText(empty)
      .setVisible(showEmpty)
      .setOrigin(0.5, 0.5)
      .setPosition(270, shopPanelLayoutY(310, this.ctx.shopBandTop ?? 0));
    this.pager.set(page, pages);
  }

  /**
   * Next forge unlock, when this page has no locked slip to say it.
   * A full page of stock leaves no slot for those slips.
   */
  private unlockHint(lockedCount: number): string {
    const shop = this.ctx.shop;
    if (shop?.id !== "blacksmith" || this.state.tab !== "shop") return "";
    if (lockedCount > 0) return "";
    const save = this.getSave();
    const next = nextBlacksmithUnlock(
      shop.ctx,
      save.night,
      shopLevel(save, shop.ctx, "blacksmith"),
    );
    return next === null ? "" : `More stock at night ${next}`;
  }

  /** Just above the detail card, below the last grid row. */
  private unlockHintY(): number {
    const detailTop = (this.ctx.shopBandTop ?? 0) > 0 ? 488 : DETAIL_TOP;
    return detailTop - 14;
  }

  /** What the heading says in place of a count when there is nothing to list. */
  private emptyNote(wants: boolean): string {
    if (this.state.tab === "bag")
      return "Bag is empty — win nights to find gear";
    if (wants) return "No requests left — new ones after the next night";
    return "Sold out — new stock after the next night";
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
    if (isShopInterior(this.ctx)) this.detail.setShown(!detail.idle);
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
    // A confirm does not outlive the visit: a reopened shop sells on one press.
    this.state = { ...this.state, sellAllArmed: false };
    playUiSfx(this.kit.scene, "panelClose");
    this.itemInfo.close();
    this.upgradeSheet.close();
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
    this.codexToast.destroy();
    this.upgradeSheet.destroy();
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
    add("shop-sort", this.chipRow.sort);
    add("shop-level-upgrade", this.belt.upgradeTap);
    const rerollTap = this.belt.rerollTap;
    if (rerollTap) add("shop-level-reroll", rerollTap);
    add("shop-prev", this.pager.prev);
    add("shop-next", this.pager.next);
    for (const chip of this.chipRow.taps())
      add(`shop-chip-${chip.id}`, chip.tap);
    for (const card of this.grid.taps())
      add(`shop-card-${card.index}`, card.tap);
    add("shop-item-info", this.detail.infoTap!);
    const sheet = this.upgradeSheet.taps();
    if (sheet) {
      add("shop-upgrade-close", sheet.close);
      if (sheet.confirm) add("shop-upgrade-confirm", sheet.confirm);
      if (sheet.done) add("shop-upgrade-done", sheet.done);
    }
    this.actionBar.buttons.forEach((b, i) => {
      const id = this.actionBar.ids[i];
      if (id && b.visible && b.enabled) add(`shop-${id}`, b.tap);
    });
    return out;
  }
}
