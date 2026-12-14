import type Phaser from "phaser";
import { playUiSfx } from "../../audio/uiSfx";
import { addTapTarget, type E2eTapTargets } from "./panelE2E";
import { CodexGrid } from "./codexGrid";
import { CodexSets } from "./codexSets";
import { gearCommandSfx, playPanelSfx } from "../gearPanel/panelSfx";
import type { SaveGame } from "../../core/save/saveTypes";
import { SLOT_LABELS } from "../../gear/gearText";
import { EQUIP_SLOTS, type EquipSlot } from "../../gear/gearTypes";
import type { ModalPanel } from "../../input/modalBackdrop";
import { DG_THEME } from "../theme/dgTheme";
import type { DgKit, Tap, Tile } from "../gearPanel/dgPanelKit";
import type { CardLabel } from "../gearPanel/cardLabelAtlas";
import {
  createActionBar,
  createDetailBox,
  createOverlayRoot,
  type ActionBar,
  type DetailBox,
} from "../gearPanel/gearPanelChrome";
import type { ItemInfoView } from "../../gear/itemInfo";
import {
  BAG_TILES_PER_PAGE,
  carriedConsumables,
  createGearPanelState,
  type GearPanelCommand,
  type GearPanelContext,
  type GearPanelState,
} from "../gearPanel/gearPanelLogic";
import { inventoryView } from "../gearPanel/inventoryPanelView";
import { dispatchGearPanelCommand } from "../gearPanel/panelDispatch";
import {
  createItemInfoOverlay,
  type ItemInfoOverlay,
} from "../gearPanel/itemInfoOverlay";
import type { ActionView } from "../gearPanel/shopPanelView";

/**
 * The gear card's rect. The codex hides it while it covers the body, and the
 * panel tests find it by this rect.
 */
export const GEAR_CARD = { x: 16, y: 176, w: 508, h: 384 } as const;
const SLOT_TILE = 54;
/** Slot tile top-left positions around the hero portrait (540×1200 canvas). */
const SLOT_POS: Record<EquipSlot, { x: number; y: number }> = {
  helm: { x: 30, y: 190 },
  chest: { x: 30, y: 262 },
  hands: { x: 30, y: 334 },
  legs: { x: 30, y: 406 },
  meleeWeapon: { x: 456, y: 190 },
  rangedWeapon: { x: 456, y: 262 },
  boots: { x: 456, y: 334 },
  ring1: { x: 138, y: 478 },
  ring2: { x: 206, y: 478 },
  trinket1: { x: 280, y: 478 },
  trinket2: { x: 348, y: 478 },
};
const BAG_TILE = 64;
const BAG_PITCH = 74;
const BAG_TOP = 610;
const BAG_COLS = 7;
/** Grid bottom: the last bag row, so the detail card can grow up to it. */
const BAG_BOTTOM =
  BAG_TOP +
  (Math.ceil(BAG_TILES_PER_PAGE / BAG_COLS) - 1) * BAG_PITCH +
  BAG_TILE;
/** Detail card: 16 px under the bag grid, down to the action bar. */
const DETAIL_TOP = BAG_BOTTOM + 16;
// The card, the Equip / Sell bar and the footnote stack inside the 1200 px
// canvas; the bar used to run past its edge, so the buttons were cut off.
const DETAIL_BOTTOM = 1124;
const ACTION_Y = 1136;
const STAT_ROWS = 8;
/** Gear / Consumables tabs: match the shop panel macrotab size. */
const MACRO_TAB_FACE = 14;

/** One equipment slot cell, with the `i` badge's item info. */
type SlotCell = {
  slot: EquipSlot;
  tile: Tile;
  infoView: ItemInfoView | null;
};

/** One bag cell, with the `i` badge's item info. */
type BagCell = {
  tile: Tile;
  key: number | null;
  infoView: ItemInfoView | null;
};

/**
 * Inventory overlay (town Gear button): 11 equipment slots around the hero
 * portrait, total stats, a 7×3 paged bag grid, item detail + compare,
 * Equip / Sell and Gear / Consumables / Uniques tabs. The Uniques tab draws
 * the codex over the body instead of the bag.
 */
export class InventoryPanel {
  private readonly kit: DgKit;
  private readonly modal: ModalPanel;
  /** The gear card: hidden while the codex covers the body. */
  private readonly gearCard: ReturnType<DgKit["box"]>;
  private readonly subtitle: CardLabel;
  private readonly goldText: CardLabel;
  private readonly closeTap: Tap;
  private readonly tabs: ReturnType<DgKit["tabs"]>;
  /** Equipment slots, each with its own `i` badge (opens that item's info). */
  private readonly slots: SlotCell[] = [];
  private readonly heroCaption: CardLabel;
  private readonly statRows: {
    label: CardLabel;
    value: CardLabel;
  }[] = [];
  private readonly bagLabel: ReturnType<DgKit["section"]>;
  private readonly sortText: CardLabel;
  private readonly sortTap: Tap;
  private readonly pager: ReturnType<DgKit["pager"]>;
  /** Bag cells, each with its own `i` badge. */
  private readonly tiles: BagCell[] = [];
  private readonly detail: DetailBox;
  private readonly actionBar: ActionBar;
  private readonly footnote: CardLabel;
  private readonly itemInfo: ItemInfoOverlay;
  /** Built on the first Uniques tab open; a save with no look costs nothing. */
  private codex: CodexGrid | null = null;
  /** The codex's Sets view, built the first time its chip is tapped. */
  private codexSets: CodexSets | null = null;
  /** True while the codex holds the slots, bag, sort and bag pager. */
  private underlayHeld = false;
  private state: GearPanelState = createGearPanelState("bag");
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
    const o = createOverlayRoot(scene);
    playUiSfx(scene, "panelOpen");
    this.kit = o.kit;
    this.modal = o.modal;
    const kit = this.kit;

    const head = kit.header("Inventory", () => this.close(), "user");
    this.subtitle = head.subtitle;
    this.goldText = head.gold;
    this.closeTap = head.close;
    this.tabs = kit.tabs(
      [
        {
          label: "Gear",
          icon: "sword",
          onTap: () => this.dispatch({ type: "view", view: "gear" }),
        },
        {
          label: "Consumables",
          icon: "potion",
          onTap: () => this.dispatch({ type: "view", view: "consumables" }),
        },
        {
          label: "Uniques",
          icon: "star",
          onTap: () => this.dispatch({ type: "view", view: "uniques" }),
        },
      ],
      MACRO_TAB_FACE,
    );

    // Equipment card. The codex hides it: its top edge would show behind the
    // chips, which start above the codex plate.
    this.gearCard = kit.box(
      GEAR_CARD.x,
      GEAR_CARD.y,
      GEAR_CARD.w,
      GEAR_CARD.h,
      {
        fill: DG_THEME.bgPanel,
        stroke: DG_THEME.borderIron,
        radius: 14,
        frame: "dark",
      },
    );
    kit.box(98, 190, 344, 100, {
      fill: DG_THEME.bgSelected,
      stroke: DG_THEME.accentGold,
      radius: 10,
    });
    kit.icon(270, 230, "user", 40, DG_THEME.textSecondary);
    this.heroCaption = kit.label(270, 272, "", {
      size: 12,
      bold: true,
      color: DG_THEME.accentGoldBright,
      originX: 0.5,
      originY: 0.5,
    });
    for (let i = 0; i < STAT_ROWS; i++) {
      const y = 308 + i * 20;
      this.statRows.push({
        label: kit.label(104, y, "", {
          size: 14,
          color: DG_THEME.textSecondary,
          originY: 0.5,
        }),
        value: kit.label(436, y, "", {
          size: 14,
          bold: true,
          originX: 1,
          originY: 0.5,
        }),
      });
    }
    kit.box(98, 466, 344, 1, { fill: DG_THEME.borderIron, radius: 0 });
    kit.box(269, 482, 1, 46, { fill: DG_THEME.borderIron, radius: 0 });
    for (const slot of EQUIP_SLOTS) {
      const p = SLOT_POS[slot];
      const cell: SlotCell = {
        slot,
        tile: kit.tile(
          p.x,
          p.y,
          SLOT_TILE,
          () => this.dispatch({ type: "selectSlot", slot }),
          {
            onInfo: () => {
              /* v8 ignore next -- the info badge is armed only when refresh gave this slot a view */
              if (cell.infoView) this.itemInfo.open(cell.infoView);
            },
          },
        ),
        infoView: null,
      };
      this.slots.push(cell);
      kit.label(
        p.x + SLOT_TILE / 2,
        p.y + SLOT_TILE + 9,
        SLOT_LABELS[slot].toUpperCase(),
        {
          size: 12,
          bold: true,
          color: DG_THEME.textSecondary,
          originX: 0.5,
          originY: 0.5,
          letterSpacing: 1,
        },
      );
    }

    // Bag.
    this.bagLabel = kit.section(586);
    kit.box(428, 570, 96, 32, {
      fill: DG_THEME.buttonNeutral,
      stroke: DG_THEME.borderSteel,
      radius: 8,
      frame: "btn",
    });
    kit.icon(446, 586, "sort", 16);
    this.sortText = kit.label(458, 586, "", { size: 13, originY: 0.5 });
    this.sortTap = kit.tap(424, 566, 104, 40, () =>
      this.dispatch({ type: "sort" }),
    );
    this.pager = kit.pager(316, 404, 586, (delta) =>
      this.dispatch({ type: "page", delta }),
    );
    for (let i = 0; i < BAG_TILES_PER_PAGE; i++) {
      const x = 16 + (i % BAG_COLS) * BAG_PITCH;
      const y = BAG_TOP + Math.floor(i / BAG_COLS) * BAG_PITCH;
      const cell: BagCell = {
        key: null,
        tile: kit.tile(x, y, BAG_TILE, () => this.onTile(cell.key), {
          onInfo: () => {
            /* v8 ignore next -- the info badge is armed only when refresh gave this tile a view */
            if (cell.infoView) this.itemInfo.open(cell.infoView);
          },
          // Held, a tile locks its item against selling (or unlocks it).
          onHold: () => this.onHold(cell.key),
        }),
        infoView: null,
      };
      this.tiles.push(cell);
    }

    // A wide item's card grows over the bag grid to show all of its compare
    // rows; its minimise button gives the grid back.
    this.detail = createDetailBox(kit, DETAIL_TOP, DETAIL_BOTTOM, (view) =>
      this.itemInfo.open(view),
    );
    this.actionBar = createActionBar(kit, ACTION_Y, 48, (id) =>
      this.onAction(id),
    );
    this.footnote = kit.label(270, 1192, "", {
      size: 12,
      color: DG_THEME.textSecondary,
      originX: 0.5,
      originY: 0.5,
    });
    this.itemInfo = createItemInfoOverlay(scene, this.modal.root);
    this.refresh();
    kit.whenTitleFontReady(() => {
      if (this.tornDown) return;
      // A cold codex sized its chips from the fallback face: lay them out again.
      this.codex?.relayout();
      this.refresh();
    });
  }

  private onTile(key: number | null): void {
    if (key === null || this.state.view === "uniques") return;
    if (this.state.view === "consumables") {
      const e = carriedConsumables(this.ctx, this.getSave())[key];
      if (e?.kind === "consumable") {
        this.dispatch({ type: "selectConsumable", id: e.def.id });
      }
      return;
    }
    this.dispatch({ type: "select", uid: key });
  }

  /** Build the codex grid on its first open, above everything built before. */
  private ensureCodex(): CodexGrid {
    this.codex ??= new CodexGrid(this.kit, {
      page: (delta) => this.dispatch({ type: "page", delta }),
      info: (view) => this.itemInfo.open(view),
      group: (group) => this.dispatch({ type: "codexGroup", group }),
    });
    return this.codex;
  }

  /** Build the codex's Sets view on its first open. */
  private ensureCodexSets(): CodexSets {
    this.codexSets ??= new CodexSets(this.kit);
    return this.codexSets;
  }

  /** A held bag tile locks or unlocks its item; a consumable has no lock. */
  private onHold(key: number | null): void {
    if (!this.isOpen || key === null || this.state.view !== "gear") return;
    this.dispatch({ type: "lock", uid: key });
  }

  private onAction(id: ActionView["id"]): void {
    if (id === "equip" || id === "unequip" || id === "sell") {
      this.dispatch({ type: id });
    }
  }

  private dispatch(cmd: GearPanelCommand): void {
    dispatchGearPanelCommand({
      ctx: this.ctx,
      save: this.getSave(),
      state: this.state,
      cmd,
      perPage: BAG_TILES_PER_PAGE,
      closeItemInfo: () => this.itemInfo.close(),
      setState: (next) => {
        this.state = next;
      },
      playSfx: (type, changed) =>
        playPanelSfx(this.kit.scene, gearCommandSfx(type, changed)),
      onSaveChange: this.onSaveChange,
      refresh: () => this.refresh(),
    });
  }

  private refresh(): void {
    const v = inventoryView(this.ctx, this.getSave(), this.state);
    // Same 244px gap before the gold pill as the shop header.
    this.subtitle.shrink(v.subtitle, 244);
    this.goldText.shrink(v.gold, 62, 12);
    const tab =
      this.state.view === "gear"
        ? 0
        : this.state.view === "consumables"
          ? 1
          : 2;
    this.tabs.set(tab, [v.gearCount, v.consumableCount, v.codexBadge]);
    this.gearCard.g.setVisible(v.codex === null);
    if (v.codex) {
      // The grid owns the chips and the pager on both pages.
      this.ensureCodex().show(v.codex);
      if (v.codex.sets) this.ensureCodexSets().show(v.codex.sets);
      else this.codexSets?.hide();
    } else {
      this.codexSets?.hide();
      this.codex?.hide();
    }
    v.slots.forEach((s, i) => {
      const cell = this.slots[i]!;
      cell.infoView = s.info;
      cell.tile.show(s.tile, {
        selected: s.selected,
        emptyIcon: s.emptyIcon,
        info: !!s.info,
      });
    });
    this.heroCaption.setText(v.heroCaption);
    this.statRows.forEach((row, i) => {
      const s = v.stats[i];
      row.label.setText(s?.label ?? "");
      row.value.setText(s?.value ?? "");
    });
    this.bagLabel.left.setText(v.bagLabel.toUpperCase());
    const paged = v.pages > 1;
    this.bagLabel.right
      .setText(paged ? `${v.page + 1}/${v.pages}` : "")
      .setPosition(360, 586)
      .setOrigin(0.5, 0.5);
    this.pager.set(v.page, v.pages);
    this.sortText.setText(v.sortLabel);
    v.tiles.forEach((t, i) => {
      const cell = this.tiles[i]!;
      cell.key = t.key;
      cell.infoView = t.info;
      cell.tile.show(t.tile, { selected: t.selected, info: !!t.info });
    });
    // Slots, bag, sort and the bag pager sit under the codex grid: a tap that
    // lands in a gap between its cards must not reach them.
    this.setUnderlayInput(v.codex === null);
    this.detail.show(v.detail, "");
    // The blocker covers the bottom of the body, so it is armed only while a
    // card is shown. The codex (no card) keeps its own cards and pager live.
    this.detail.blockTap.setEnabled(v.detail !== null);
    this.actionBar.show(v.actions);
    this.footnote.setText(v.footnote.text).setColor(v.footnote.color);
  }

  /**
   * Arm or hold the controls under the codex. A hold also drops the `i`
   * badges; the next `show()` arms them again.
   */
  private setUnderlayInput(on: boolean): void {
    // The state only changes on a tab switch: a settled refresh arms or holds
    // nothing, so the tiles keep their interactive state untouched.
    if (this.underlayHeld === !on) return;
    this.underlayHeld = !on;
    for (const cell of [...this.slots, ...this.tiles]) {
      cell.tile.tap?.setEnabled(on);
      if (!on) cell.tile.infoTap?.setEnabled(false);
    }
    this.sortTap.setEnabled(on);
    if (!on) {
      this.pager.prev.setEnabled(false);
      this.pager.next.setEnabled(false);
    }
  }

  /** True while the panel is on screen (closed panels stay built for reuse). */
  get isOpen(): boolean {
    return !this.closed && !this.tornDown;
  }

  /**
   * Close without destroying: hide the overlay, release the modal input and
   * keep every built object, so `reopen()` costs one refresh instead of a
   * rebuild.
   */
  close(): void {
    if (this.tornDown || this.closed) return;
    this.closed = true;
    playUiSfx(this.kit.scene, "panelClose");
    this.itemInfo.close();
    this.modal.suspend();
    this.onDismiss?.();
  }

  /** Show a closed panel again on the current save (tab, page and sort kept). */
  reopen(): void {
    if (this.tornDown) throw new Error("InventoryPanel.reopen after destroy");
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
    const add = (id: string, t: Tap | null) => addTapTarget(out, id, t);
    add("inv-close", this.closeTap);
    add("inv-tab-gear", this.tabs.taps[0]!);
    add("inv-tab-consumables", this.tabs.taps[1]!);
    add("inv-tab-uniques", this.tabs.taps[2]!);
    for (const card of this.codex?.taps() ?? [])
      add(`inv-codex-${card.index}`, card.tap);
    for (const chip of this.codex?.groupTaps() ?? [])
      add(`inv-codex-group-${chip.id}`, chip.tap);
    const codexPager = this.codex?.pagerTaps();
    add("inv-codex-prev", codexPager?.prev ?? null);
    add("inv-codex-next", codexPager?.next ?? null);
    add("inv-sort", this.sortTap);
    add("inv-prev", this.pager.prev);
    add("inv-next", this.pager.next);
    for (const s of this.slots) {
      add(`inv-slot-${s.slot}`, s.tile.tap);
      add(`inv-slot-info-${s.slot}`, s.tile.infoTap);
    }
    /* v8 ignore next -- the detail card is built with an info handler, so its tap always exists */
    if (this.detail.infoTap) add("inv-item-info", this.detail.infoTap);
    this.tiles.forEach((cell, i) => {
      if (cell.key === null) return;
      add(`inv-bag-${i}`, cell.tile.tap);
      add(`inv-bag-info-${i}`, cell.tile.infoTap);
    });
    this.actionBar.buttons.forEach((b, i) => {
      const id = this.actionBar.ids[i];
      if (id && b.visible && b.enabled) add(`inv-${id}`, b.tap);
    });
    return out;
  }
}
