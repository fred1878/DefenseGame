import type Phaser from "phaser";
import { playUiSfx } from "../../audio/uiSfx";
import { addTapTarget, type E2eTapTargets } from "./panelE2E";
import { gearCommandSfx, playPanelSfx } from "../gearPanel/panelSfx";
import type { SaveGame } from "../../core/save/saveTypes";
import type { ModalPanel } from "../../input/modalBackdrop";
import { hexToInt } from "../theme/dgTheme";
import { shopSkin, skinInk, type ShopSkin } from "../theme/shopTheme";
import type { CardLabel } from "../gearPanel/cardLabelAtlas";
import {
  buttonMarkWidth,
  paintLevelPlate,
  type Box,
  type DgKit,
  type Tap,
} from "../gearPanel/dgPanelKit";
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
  listEntries,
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
  type ChipView,
  filterChips,
  lockedCards,
  shopActions,
  shopCards,
  shopDetail,
  shopFootnote,
  shopHeader,
  shopSections,
  type ActionView,
} from "../gearPanel/shopPanelView";
import { shopUpgradeView } from "../gearPanel/shopPanelLogic";
import {
  createShopUpgradeSheet,
  type ShopUpgradeSheet,
} from "../gearPanel/shopUpgradeSheet";

/** First row of the grid: the taller slips still leave four rows above the item sheet. */
const GRID_TOP = 214;
const ROW_PITCH = 136;
const COLS_X = [16, 278] as const;
const DETAIL_TOP = 760;
const DETAIL_BOTTOM = 1086;
const ACTION_Y = 1100;
/** Chips row: 20px caps under the 26px tab belt, as in the mockup. */
const CHIP_Y = 158;
const CHIP_H = 26;
/** Pad either side of a chip's caps, inside its 2px edge. */
const CHIP_PAD_X = 7;
/** The belt's controls: each hugs its own text, laid out from the right. */
const BELT_GAP = 6;
/** Pad inside the mockup's `.lv` (6px) and `.upbtn` (7px). */
const BELT_RANK_PAD = 6;
const BELT_BTN_PAD = 7;
/**
 * A belt control's mark: the mockup draws its `.upbtn` icons at 10px, and 12 in
 * the same 22px plate still leaves air above and below it.
 */
const BELT_BTN_MARK = 12;
/**
 * A belt control's caps: the mockup sets the level bar at 8.5px, and 10 in the
 * same 22px plate still leaves air above and below the line.
 */
const BELT_BTN_TEXT = 11;

/**
 * Tabs and section headings: a step above the shared DG panels' 9 px, so they
 * sit beside the shop's larger slips instead of under them.
 */
const HEAD_FACE = 11;

/** A button the kit built, as the belt holds the header's two. */
type BeltButton = ReturnType<DgKit["button"]>;

type Chip = {
  id: GearFilter | null;
  box: ReturnType<DgKit["box"]>;
  /** The face's grain (null on a scene without a canvas) and the width baked. */
  grain: Phaser.GameObjects.Image | null;
  grainW: number;
  label: CardLabel;
  tap: Tap;
};

/**
 * Blacksmith / Trader overlay: Buy / Sell / Wants tabs, filter chips and a
 * 2-column grid of the mockup's comparison slips. Every surface takes the
 * shop's material — blued steel at the forge, oiled oak at the stall — and the
 * cards on a page carry their own compare band, so a purchase is decided on the
 * grid instead of one card at a time.
 *
 * The header carries the mockup's level belt — the rank, what the next level
 * costs, and a stall's reroll — while the bar at the foot keeps the card's own
 * actions.
 */
export class ShopPanel {
  private readonly kit: DgKit;
  private readonly skin: ShopSkin;
  private readonly modal: ModalPanel;
  private readonly goldText: CardLabel;
  /** The level belt under the title: rank, next price and the stall's reroll. */
  private readonly levelBox: Box;
  private readonly beltRow: { x: number; y: number; w: number; h: number };
  private readonly levelText: CardLabel;
  private readonly upgradeBtn: BeltButton;
  private readonly rerollBtn: BeltButton;
  private readonly closeTap: Tap;
  private readonly tabs: ReturnType<DgKit["tabs"]>;
  private readonly chips: Chip[] = [];
  /** Each chip's width per label, measured once so the row never rescales. */
  private readonly chipWidths = new Map<string, number>();
  private readonly sortTap: Tap;
  private readonly sortBox: Box;
  private readonly sortIcon: Phaser.GameObjects.Image | null;
  private readonly stockLabel: ReturnType<DgKit["section"]>;
  private readonly pager: ReturnType<DgKit["pager"]>;
  private readonly cards: Card[] = [];
  private readonly detail: DetailBox;
  private readonly actionBar: ActionBar;
  private readonly footnote: CardLabel;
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
    const o = createOverlayRoot(scene, undefined, skin);
    playUiSfx(scene, "panelOpen");
    this.kit = o.kit;
    this.modal = o.modal;
    const kit = this.kit;

    const head = kit.header(
      shopHeader(ctx, getSave(), this.state).title,
      () => this.close(),
      ctx.shop.id === "blacksmith" ? "hammer" : "coins",
      { belt: true },
    );
    this.goldText = head.gold;
    this.closeTap = head.close;
    // The mockup's level belt, in the plate's foot the kit opened for it: the
    // shop's rank at the left, then what the next level (and a stall's reroll)
    // costs, flush right against the plate.
    const belt = head.belt;
    const mid = belt.y + belt.h / 2;
    // Nominal widths, replaced by `fitBeltButtons` on the first refresh.
    const btnW = buttonMarkWidth(BELT_BTN_MARK) + BELT_BTN_PAD * 2;
    const upgradeX = belt.x + belt.w - btnW;
    const rerollX = upgradeX - BELT_GAP - btnW;
    this.beltRow = belt;
    // The rank chip hugs its text like the mockup's `.lv`; `refresh` resizes it.
    this.levelBox = kit.box(belt.x, belt.y, BELT_RANK_PAD * 2, belt.h, {
      fill: skin.levelPlate.face,
      radius: 0,
    });
    this.levelText = kit.label(belt.x + BELT_RANK_PAD, mid, "", {
      size: 10,
      color: skin.levelPlate.ink,
      originY: 0.5,
    });
    this.upgradeBtn = kit.button(
      upgradeX,
      belt.y,
      btnW,
      belt.h,
      "",
      "neutral",
      "arrowUp",
      () => this.openUpgradeSheet(),
      { size: BELT_BTN_TEXT, iconPx: BELT_BTN_MARK },
    );
    this.rerollBtn = kit.button(
      rerollX,
      belt.y,
      btnW,
      belt.h,
      "",
      "neutral",
      "refresh",
      () => this.dispatch({ type: "reroll" }),
      { size: BELT_BTN_TEXT, iconPx: BELT_BTN_MARK },
    );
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

    for (let i = 0; i < 5; i++) {
      const box = kit.box(16, CHIP_Y, 60, CHIP_H, {
        fill: skin.chipFace,
        stroke: skin.chipEdge,
        strokeWidth: 2,
        radius: 0,
      });
      // The chip face carries the same grain as the tabs, clear of its underrule.
      const grain = kit.grain(16, CHIP_Y, 60, CHIP_H - 2);
      const label = kit.label(23, CHIP_Y + CHIP_H / 2, "", {
        size: 10,
        color: skin.chipInk,
        originY: 0.5,
      });
      const chip: Chip = {
        id: null,
        box,
        grain,
        grainW: 60,
        label,
        tap: kit.tap(16, CHIP_Y - 4, 60, CHIP_H + 8, () => {
          if (chip.id) this.dispatch({ type: "filter", filter: chip.id });
        }),
      };
      this.chips.push(chip);
    }
    this.sortBox = kit.box(476, CHIP_Y, 48, CHIP_H, {
      fill: skin.btnNeutral,
      stroke: skin.btnNeutralEdge,
      strokeWidth: 2,
      radius: 0,
    });
    this.sortIcon = kit.icon(
      500,
      CHIP_Y + CHIP_H / 2,
      "sort",
      12,
      skin.btnNeutralInk,
    );
    this.sortTap = kit.tap(470, CHIP_Y - 4, 60, CHIP_H + 8, () =>
      this.dispatch({ type: "sort" }),
    );

    this.stockLabel = kit.section(198, HEAD_FACE);
    this.pager = kit.pager(442, 506, 198, (delta) =>
      this.dispatch({ type: "page", delta }),
    );

    // A wide item's card may cover the stock grid to show all of its compare
    // rows; its minimise button gives the grid back.
    this.detail = createDetailBox(
      kit,
      DETAIL_TOP,
      DETAIL_BOTTOM,
      (view) => this.itemInfo.open(view),
      GRID_TOP - 24,
      skin,
    );
    this.actionBar = createActionBar(
      kit,
      ACTION_Y,
      50,
      (id) => this.onAction(id),
      3,
    );
    this.footnote = kit.label(270, 1172, "", {
      size: 13,
      color: skin.inkSoft,
      originX: 0.5,
      originY: 0.5,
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

  /**
   * Build the grid's card slots up to `count`, the cards the current page
   * actually shows (stock first, then any locked rows that fill the page), so a
   * nine-item shop does not pay for eight slips' worth of text it never paints.
   * A card keeps its grid position by index, and goes under the item sheet:
   * the sheet is built first and grows up over the grid it covers.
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
          { skin: this.skin, under: this.detail.under },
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

  /**
   * Lay the belt's two buttons out from the plate's right edge, each one only as
   * wide as its own mark and label: the mockup's `.upbtn` hugs its text.
   */
  private fitBeltButtons(): void {
    const belt = this.beltRow;
    const width = (label: CardLabel): number =>
      label.width() + buttonMarkWidth(BELT_BTN_MARK) + BELT_BTN_PAD * 2;
    const upgradeW = width(this.upgradeBtn.label);
    const upgradeX = belt.x + belt.w - upgradeW;
    this.upgradeBtn.set({ x: upgradeX, w: upgradeW });
    if (!this.rerollBtn.visible) return;
    const rerollW = width(this.rerollBtn.label);
    this.rerollBtn.set({ x: upgradeX - BELT_GAP - rerollW, w: rerollW });
  }

  /** A belt control on the skin's lit plate, its name and mark in the plate ink. */
  private paintBeltPlate(btn: BeltButton): void {
    const plate = this.skin.levelPlate;
    paintLevelPlate(btn.box, plate);
    btn.label.setColor(plate.ink);
    btn.icon?.setTint(hexToInt(plate.ink));
  }

  /** The belt's reroll: the skin's lit chip while it is affordable, else a plate. */
  private paintRerollChip(affordable: boolean): void {
    const btn = this.rerollBtn;
    if (!affordable) {
      this.paintBeltPlate(btn);
      btn.label.setFontStyle("normal");
      return;
    }
    const skin = this.skin;
    btn.box.paint({
      fill: skin.chipOn,
      stroke: skin.chipEdge,
      strokeWidth: 2,
      radius: 0,
    });
    btn.label.setColor(skin.chipOnInk).setFontStyle("bold");
    btn.icon?.setTint(hexToInt(skin.chipOnInk));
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
      sort: st.sort,
      page: st.page,
      offer: st.selectedOffer,
      uid: st.selectedUid,
      consumable: st.selectedConsumable,
      status: st.status,
    });
    if (key === this.paintKey) return;
    this.paintKey = key;
    const skin = this.skin;
    const head = shopHeader(ctx, save, st);
    // The material header runs the purse at 20px, so it gets the room between
    // the title and the coin before it shrinks a digit at all.
    this.goldText.shrink(head.gold, 90, 12);
    // The level belt: the rank, then what the next level (and a reroll) costs.
    const lv = head.level;
    this.levelText.setText(`LV ${lv.level} / ${lv.maxLevel}`);
    const rankW = BELT_RANK_PAD * 2 + this.levelText.width();
    this.levelBox.move(this.beltRow.x, this.beltRow.y, rankW, this.beltRow.h);
    paintLevelPlate(this.levelBox, skin.levelPlate);
    // The mockup's belt controls: uppercase, their price in the purse's own
    // lowercase `g`, and the same lit plate under the rank chip and both.
    // Even at the cap the belt opens the sheet, which then reads "Fully
    // upgraded" — the mockup keeps its maxed control tappable for that.
    this.upgradeBtn.set({
      label: lv.cost !== null ? `UPGRADE · ${lv.cost}g` : "MAX LEVEL",
      enabled: lv.maxLevel > 0,
    });
    const showsReroll = lv.reroll > 0;
    this.rerollBtn.set({
      label: `REROLL · ${lv.reroll}g`,
      visible: showsReroll,
      enabled: showsReroll,
    });
    // Widths come from the labels just written, so fit before the faces paint.
    this.fitBeltButtons();
    this.paintBeltPlate(this.upgradeBtn);
    this.paintRerollChip(lv.canReroll);
    const wants = st.tab === "requests";
    this.tabs.set(st.tab === "shop" ? 0 : wants ? 2 : 1, [
      head.buyCount,
      head.sellCount,
      String(traderRequests(ctx, save).length),
    ]);

    this.layoutChips(wants ? [] : filterChips(st));

    // The page decides which slips get their compare band: only the cards on
    // screen pay for walking the equipped gear (or the bag, on a request).
    this.perPage = pageSize(ctx, !wants);
    const entries = wants ? null : listEntries(ctx, save, st);
    const total = wants
      ? traderRequests(ctx, save).length
      : (entries?.length ?? 0);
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
    const slots = [...shown, ...locked];
    this.ensureCards(slots.length);
    this.cards.forEach((card, i) => {
      // Slots built for a larger page are hidden here, since `slots` has
      // nothing for them.
      card.show(slots[i] ?? null);
    });

    // The heading names how many of the listed pieces are uniques, so a player
    // can tell at a glance whether gold is worth spending on a reroll.
    const uniques =
      entries?.filter((e) => e.kind === "item" && e.item.unique).length ?? 0;
    const sec = wants
      ? { stock: { left: "Trader wants", right: `${all.length} today` } }
      : shopSections(ctx, save, st, all.length, uniques);
    this.layoutHeading(sec.stock, page, pages);
    if (all.length === 0) this.stockLabel.right.setText(this.emptyNote(wants));

    this.showDetail(save, st);
    this.actionBar.show(
      wants ? requestActions(ctx, save, st) : shopActions(ctx, save, st),
    );
    const foot = shopFootnote(ctx, save, st);
    this.footnote.setText(foot.text);
    this.footnote.setColor(skinInk(skin, foot.color));
  }

  /** Grid heading: the section, how much it holds, the sort and the page. */
  private layoutHeading(
    stock: { left: string; right: string },
    page: number,
    pages: number,
  ): void {
    const sortNote =
      this.state.sort === "slot" ? "" : ` · by ${this.state.sort}`;
    const paged = pages > 1;
    this.stockLabel.left.setText(stock.left.toUpperCase());
    this.stockLabel.right
      .setText(
        paged
          ? `${stock.right}${sortNote} · ${page + 1}/${pages}`
          : `${stock.right}${sortNote}`,
      )
      .setPosition(paged ? 408 : 524, 198);
    this.pager.set(page, pages);
  }

  /** What the heading says in place of a count when there is nothing to list. */
  private emptyNote(wants: boolean): string {
    if (this.state.tab === "bag")
      return "Bag is empty — win nights to find gear";
    if (wants) return "No requests left — new ones after the next night";
    return "Sold out — new stock after the next night";
  }

  /**
   * The width a chip keeps for a label: its caps set bold, the widest the row
   * ever draws, plus the pad either side. Measured once per label and cached,
   * so a chip does not resize when it becomes the filter — the row stays put
   * and the face's grain is cut once instead of on every change.
   */
  private chipWidth(chip: Chip, label: string): number {
    const cached = this.chipWidths.get(label);
    if (cached !== undefined) return cached;
    chip.label.setText(label).setFontStyle("bold");
    const w = chip.label.width() + CHIP_PAD_X * 2;
    this.chipWidths.set(label, w);
    return w;
  }

  /**
   * Filter chips: laid out left to right from their own label widths, in the
   * shop's material, and none at all on the Wants tab.
   */
  private layoutChips(chips: readonly ChipView[]): void {
    const skin = this.skin;
    this.sortBox.g.setVisible(chips.length > 0);
    this.sortIcon?.setVisible(chips.length > 0);
    this.sortTap.setEnabled(chips.length > 0);
    let cx = 16;
    for (const chip of this.chips) {
      const v = chips[this.chips.indexOf(chip)];
      chip.id = v?.id ?? null;
      chip.box.g.setVisible(!!v);
      chip.label.setVisible(!!v);
      chip.grain?.setVisible(!!v);
      chip.tap.setEnabled(!!v);
      if (!v) continue;
      const text = v.label.toUpperCase();
      chip.label.setText(text);
      // Width first (it measures in bold), then the state's own ink and weight.
      const w = this.chipWidth(chip, text);
      chip.label.setColor(v.active ? skin.chipOnInk : skin.chipInk);
      chip.label.setFontStyle(v.active ? "bold" : "normal");
      chip.box.move(cx, CHIP_Y, w, CHIP_H);
      // The grain is baked for one face size: a chip that changed width gets a
      // new one, so the tooth always stops at the chip's own edge.
      if (w !== chip.grainW) {
        chip.grain?.destroy();
        chip.grain = this.kit.grain(cx, CHIP_Y, w, CHIP_H - 2);
        chip.grainW = w;
      }
      chip.grain?.setPosition(cx, CHIP_Y);
      chip.box.paint({
        fill: v.active ? skin.chipOn : skin.chipFace,
        stroke: skin.chipEdge,
        strokeWidth: 2,
        radius: 0,
      });
      // The chosen chip keeps the mockup's 2px brass underrule.
      if (v.active) {
        chip.box.g.fillStyle(hexToInt(skin.accent), 1);
        chip.box.g.fillRect(cx, CHIP_Y + CHIP_H - 2, w, 2);
      }
      chip.label.setPosition(cx + CHIP_PAD_X, CHIP_Y + CHIP_H / 2);
      chip.tap.move(cx, CHIP_Y - 4, w, CHIP_H + 8);
      cx += w + 6;
    }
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
    add("shop-sort", this.sortTap);
    add("shop-level-upgrade", this.upgradeBtn.tap);
    if (this.rerollBtn.visible) add("shop-level-reroll", this.rerollBtn.tap);
    add("shop-prev", this.pager.prev);
    add("shop-next", this.pager.next);
    for (const chip of this.chips) {
      if (chip.id) add(`shop-chip-${chip.id}`, chip.tap);
    }
    this.cards.forEach((card, i) => {
      if (card.key !== null && card.tap) add(`shop-card-${i}`, card.tap);
    });
    if (this.detail.infoTap) add("shop-item-info", this.detail.infoTap);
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
