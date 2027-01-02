import Phaser from "phaser";
import { playUiSfx } from "../../audio/uiSfx";
import { townSpellBarIconDisplayPx } from "../../config";
import {
  autoCastFlagsForSlots,
  pruneAutoCastSpellIdsForSlots,
  toggleAutoCastSpellId,
} from "../../content/spellBarAutoCast";
import {
  spellBarFromPages,
  spellBarPages,
  type SpellBarPage,
  type SpellBarPages,
  type SpellBarSource,
} from "../../content/spellBarPages";
import {
  poolSpellIconAlpha,
  isSpellPoolSelectable,
} from "../../content/spellPoolReadiness";
import {
  clearAllDefenseBarSlots,
  toggleSpellOnDefenseBar,
} from "../../content/spellBarSortSlots";
import type { SpellPoolFilter } from "../../content/spellPoolSchools";
import { spellById, type SpellId } from "../../content/spells";
import { spellIconTextureKey } from "../../content/assets";
import { INPUT_MODALITY } from "../../input/inputModality";
import { openModalPanel, type ModalPanel } from "../../input/modalBackdrop";
import type { createTouchButton } from "../touch/touchButton";
import {
  buildSpellBarSortPanelUi,
  fitSlotNameStrip,
  type PoolChip,
  type SlotView,
} from "../spellBarSort/SpellBarSortPanelBuild";
import { SpellBarSortDrag } from "../spellBarSort/SpellBarSortDrag";
import type { PageTabView } from "../spellBarSort/SpellBarSortPageTabs";
import { openPageNameInput } from "../spellBarSort/pageNameInput";
import {
  spellBarSortE2eSlotHitRects,
  spellBarSortE2eTapTargets,
  type SpellSortSlotHitRect,
} from "../spellBarSort/SpellBarSortPanelE2E";
import {
  spellCardModel,
  type SpellCardRender,
} from "../spellBarSort/SpellBarSortSpellCard";
import type { SaveGame } from "../../core/save/saveTypes";
import type { SaveGear } from "../../gear/gearTypes";
import type { SaveTalents } from "../../talents/talentTypes";

export type SpellBarSortResult = ReturnType<typeof spellBarFromPages>;

/** Second tap on the same tab inside this window renames it. */
export const PAGE_TAB_DOUBLE_TAP_MS = 400;

/** A panel opened without a save loadout still shows the authored numbers. */
const EMPTY_LOADOUT: { gear: SaveGear; talents: SaveTalents } = {
  gear: { items: [], equipped: {}, nextUid: 1 },
  talents: { ranks: {}, earned: 0 },
};

/**
 * Town overlay: drag spells between the 4-slot bar and the full catalog pool,
 * drag a bar slot onto another to rearrange the bar, across loadout pages.
 * Build, drag-and-drop and e2e helpers live in `ui/spellBarSort/`.
 */
export class SpellBarSortPanel {
  private readonly root: Phaser.GameObjects.Container;
  private readonly scene: Phaser.Scene;
  /** The only copy of the pages; the bar below is read from the active one. */
  private state: SpellBarPages;
  private readonly onDone: (result: SpellBarSortResult) => void;
  private readonly slotViews: SlotView[];
  private readonly renderPool: (
    filter: SpellPoolFilter,
    page?: number,
  ) => PoolChip[];
  /** Chips currently drawn; the card's height can resize the pool page. */
  private readonly poolChipsNow: () => PoolChip[];
  private readonly poolPageNow: () => number;
  private readonly setSelectedSlotUi: (slotIndex: number) => void;
  private readonly setAutoCastFlags: (flags: readonly boolean[]) => void;
  /** Filter the pool is showing; pagination keeps it. */
  private poolFilter: SpellPoolFilter = "all";
  private readonly renderPageTabs: (
    pages: readonly SpellBarPage[],
    active: number,
  ) => PageTabView[];
  private pageTabs: PageTabView[];
  private poolChips: PoolChip[];
  private readonly dragCtl: SpellBarSortDrag;
  private readonly renderCardUi: (card: SpellCardRender) => void;
  /** Gear and talents the card prices; null reads as an empty loadout. */
  private loadout: Pick<SaveGame, "gear" | "talents"> | null;
  /** Slot the contribution card describes; taps and drops set it. */
  private selectedSlot = 0;
  private clearAllBtn: ReturnType<typeof createTouchButton> | null = null;
  private readonly doneBtn: ReturnType<typeof createTouchButton> | null;
  private closeNameInput: (() => void) | null = null;
  private lastPageTap = { index: -1, at: 0 };
  private readonly modal: ModalPanel;
  /** Scene listeners are attached only while the sheet is open. */
  private inputAttached = false;
  /** Last card drawn, so a reopen that changed nothing rebuilds nothing. */
  private lastCardKey: string | null = null;
  /** Page names + active index the tab row was built for. */
  private lastTabsKey = "";
  private destroyed = false;

  constructor(
    scene: Phaser.Scene,
    spellBar: SpellBarSource,
    onDone: (result: SpellBarSortResult) => void,
    loadout: Pick<SaveGame, "gear" | "talents"> | null = null,
  ) {
    this.scene = scene;
    this.onDone = onDone;
    this.loadout = loadout;
    this.state = spellBarPages(spellBar);

    const modal = openModalPanel(scene, {
      token: INPUT_MODALITY.townSpellSort,
    });
    this.root = modal.root;
    this.modal = modal;
    playUiSfx(scene, "panelOpen");

    const ui = buildSpellBarSortPanelUi(scene, this.root, this.state, {
      onSlotTap: (slotIndex) => this.onSlotTap(slotIndex),
      onSlotLongPress: (slotIndex) => this.toggleAutoCast(slotIndex),
      onSlotPointerDown: (slotIndex, pointer) =>
        this.onSlotPointerDown(slotIndex, pointer),
      onPoolPointerDown: (spellId, pointer) =>
        this.dragCtl.onPoolPointerDown(spellId, pointer),
      onSchoolFilter: (filter) => this.applyPoolFilter(filter),
      onPageTap: (index) => this.onPageTap(index),
      onPoolPage: (delta) => this.changePoolPage(delta),
      onClearAll: () => this.clearAllBar(),
      onDone: () => this.finish(),
    });
    this.slotViews = ui.slotViews;
    this.renderPool = ui.renderPool;
    this.poolChipsNow = ui.poolChips;
    this.poolPageNow = ui.poolPage;
    this.setSelectedSlotUi = ui.setSelectedSlot;
    this.setAutoCastFlags = ui.setAutoCastFlags;
    this.poolChips = ui.poolChips();
    this.renderPageTabs = ui.renderPageTabs;
    this.pageTabs = ui.pageTabs;
    this.lastTabsKey = this.tabsKey();
    this.renderCardUi = ui.renderCard;
    this.clearAllBtn = ui.clearAllBtn;
    this.doneBtn = ui.doneBtn;
    this.dragCtl = new SpellBarSortDrag(scene, this.slotViews, {
      onDropOnSlot: (index, spellId) => this.onDropOnSlot(index, spellId),
      onSwapSlots: (from, to) => this.swapSlots(from, to),
      onPoolTap: (spellId) => this.togglePoolSpell(spellId),
    });

    this.refreshSlotDisplay();
    this.refreshAutoCastBorders();
    this.attachInput();
    this.listenForIcons(true);
  }

  /** `textures` is an emitter in the game and a plain map in some stand-ins. */
  private listenForIcons(on: boolean): void {
    const textures = this.scene.textures as {
      on?(event: string, fn: (key: string) => void): void;
      off?(event: string, fn: (key: string) => void): void;
    };
    const method = on ? textures.on : textures.off;
    method?.call(textures, "addtexture", this.onSpellIcon);
  }

  /** An icon that lands after the sheet opened: show it, don't rebuild. */
  private readonly onSpellIcon = (key: string): void => {
    if (this.destroyed || !key.startsWith("spell_icon_")) return;
    this.refreshSlotDisplay();
  };

  private attachInput(): void {
    if (this.inputAttached) return;
    this.inputAttached = true;
    this.scene.input.on("pointermove", this.dragCtl.onPointerMove);
    this.scene.input.on("pointerup", this.dragCtl.onPointerUp);
  }

  private detachInput(): void {
    if (!this.inputAttached) return;
    this.inputAttached = false;
    this.scene.input.off("pointermove", this.dragCtl.onPointerMove);
    this.scene.input.off("pointerup", this.dragCtl.onPointerUp);
  }

  /** True while the sheet is on screen (a closed sheet stays built for reuse). */
  get isOpen(): boolean {
    return !this.destroyed && !this.modal.suspended;
  }

  private get page(): SpellBarPage {
    return this.state.pages[this.state.activePage]!;
  }

  /** What the tab row shows, so a refresh can tell whether it is stale. */
  private tabsKey(): string {
    return JSON.stringify({
      active: this.state.activePage,
      names: this.state.pages.map((page) => page.name),
    });
  }

  /** Rebuild the tab row only when a name or the active page changed. */
  private syncPageTabs(): void {
    const key = this.tabsKey();
    if (key === this.lastTabsKey) return;
    this.lastTabsKey = key;
    this.pageTabs = this.renderPageTabs(
      this.state.pages,
      this.state.activePage,
    );
  }

  private get slots(): SpellId[] {
    return this.page.slots;
  }

  private get autoCastSpellIds(): SpellId[] {
    return this.page.autoCastSpellIds;
  }

  private refreshSlotDisplay(): void {
    const iconSize = townSpellBarIconDisplayPx();
    for (let i = 0; i < this.slotViews.length; i++) {
      const view = this.slotViews[i]!;
      const id = this.slots[i] ?? "";
      if (id) {
        const def = spellById(id);
        const key = spellIconTextureKey(id);
        if (this.scene.textures.exists(key)) {
          view.icon
            .setTexture(key)
            .setDisplaySize(iconSize, iconSize)
            .setVisible(true);
          view.icon.setAlpha(1);
          this.scene.textures
            .get(key)
            .setFilter(Phaser.Textures.FilterMode.NEAREST);
        } else {
          view.icon.setVisible(false);
        }
        const name = def?.shortLabel || def?.name || "";
        view.nameLabel.setVisible(true).setText(name);
        fitSlotNameStrip(view, name);
        view.indexLabel.setVisible(false);
      } else {
        view.icon.setVisible(false);
        view.nameLabel.setVisible(false).setText("");
        view.nameStrip.setVisible(false);
        view.indexLabel.setVisible(true).setText(`${i + 1}`);
      }
    }
    this.refreshPoolAssignmentState();
    this.refreshAutoCastBorders();
  }

  private refreshAutoCastBorders(): void {
    this.setAutoCastFlags(
      autoCastFlagsForSlots(this.slots, this.autoCastSpellIds),
    );
    // Every bar or auto-cast change re-prices the selected slot.
    this.renderCard();
  }

  /** Redraws the selected slot's card from the bar and the save loadout. */
  private renderCard(): void {
    const spell = spellById(this.slots[this.selectedSlot] ?? "") ?? null;
    const autoCast =
      autoCastFlagsForSlots(this.slots, this.autoCastSpellIds)[
        this.selectedSlot
      ] ?? false;
    const model = spell
      ? spellCardModel(spell, {
          gear: this.loadout?.gear ?? EMPTY_LOADOUT.gear,
          talents: this.loadout?.talents ?? EMPTY_LOADOUT.talents,
        })
      : null;
    // A warm reopen redraws the same card: the card is ~40 labels, so only a
    // different slot, spell, auto-cast flag or loadout rebuilds it (the model
    // is derived from the spell and the loadout, so those are the whole key).
    const key = JSON.stringify({
      slot: this.selectedSlot,
      spell: spell?.id ?? "",
      autoCast,
      loadout: this.loadout,
    });
    if (key === this.lastCardKey) return;
    this.lastCardKey = key;
    this.renderCardUi({
      spell,
      autoCast,
      model,
      onClear: () => this.clearSelectedSlot(),
    });
    this.syncPoolChips();
  }

  /** The card's Clear button: empty the slot it describes. */
  private clearSelectedSlot(): void {
    if (!this.slots[this.selectedSlot]) return;
    const next = [...this.slots];
    next[this.selectedSlot] = "";
    this.setSlots(next);
    this.setAutoCastIds(
      pruneAutoCastSpellIdsForSlots(this.autoCastSpellIds, next),
    );
  }

  private toggleAutoCast(slotIndex: number): void {
    const id = this.slots[slotIndex] ?? "";
    if (!id) return;
    this.setAutoCastIds(toggleAutoCastSpellId(this.autoCastSpellIds, id));
  }

  private setSlots(next: SpellId[]): void {
    this.page.slots = next;
    this.refreshSlotDisplay();
  }

  private setAutoCastIds(ids: SpellId[]): void {
    this.page.autoCastSpellIds = ids;
    this.refreshAutoCastBorders();
  }

  /** Re-draws the school chips and the pool for the chosen filter. */
  private applyPoolFilter(filter: SpellPoolFilter): void {
    // The rebuild destroys the chips the press started on.
    this.dragCtl.reset();
    this.poolFilter = filter;
    this.renderPool(filter, 0);
    this.syncPoolChips();
  }

  /** Pool page arrow: keep the filter, move a page, re-read what got drawn. */
  private changePoolPage(delta: number): void {
    this.dragCtl.reset();
    this.renderPool(this.poolFilter, this.poolPageNow() + delta);
    this.syncPoolChips();
  }

  /**
   * The pool owns the chip list and rebuilds it on every filter or page, so
   * the panel always reads it back instead of caching it.
   */
  private syncPoolChips(): void {
    this.poolChips = this.poolChipsNow();
    this.refreshPoolAssignmentState();
  }

  private refreshPoolAssignmentState(): void {
    for (const chip of this.poolChips) {
      const alpha = poolSpellIconAlpha(
        chip.spellId,
        this.slots,
        chip.poolSelectable,
      );
      chip.icon?.setAlpha(alpha);
      chip.frame.setAlpha(chip.poolSelectable ? 1 : 0.72);
    }
  }

  /**
   * Tab press: the second tap inside the window renames. Tracking the tap here
   * (not in the tab row) keeps the window across the rebuild a switch causes.
   */
  private onPageTap(index: number): void {
    const now = performance.now();
    const twice =
      this.lastPageTap.index === index &&
      now - this.lastPageTap.at < PAGE_TAB_DOUBLE_TAP_MS;
    this.lastPageTap = { index, at: now };
    if (twice) this.renamePage(index);
    else this.selectPage(index);
  }

  /** Switch loadout pages; the bar, auto-cast rings and tabs follow. */
  private selectPage(index: number): void {
    if (!this.state.pages[index] || index === this.state.activePage) return;
    this.dragCtl.reset();
    this.state.activePage = index;
    this.syncPageTabs();
    this.refreshSlotDisplay();
  }

  /** Second tap on a tab: edit its name in place. */
  private renamePage(index: number): void {
    const page = this.state.pages[index];
    if (!page) return;
    // A click on the input to dismiss it must not count as another tab tap.
    this.lastPageTap = { index: -1, at: 0 };
    this.closeNameInput?.();
    this.closeNameInput = null;
    const frame = this.pageTabs.find((tab) => tab.index === index)?.frame;
    if (!frame) return;
    const bounds = frame.getBounds();
    this.closeNameInput = openPageNameInput(this.scene, {
      rect: {
        x: bounds.centerX,
        y: bounds.centerY,
        width: bounds.width,
        height: bounds.height,
      },
      initial: page.name,
      onSubmit: (name) => {
        this.closeNameInput = null;
        page.name = name;
        this.syncPageTabs();
      },
      onCancel: () => {
        this.closeNameInput = null;
      },
    });
  }

  private clearAllBar(): void {
    this.setSlots(clearAllDefenseBarSlots());
    this.setAutoCastIds(
      pruneAutoCastSpellIdsForSlots(this.autoCastSpellIds, this.slots),
    );
  }

  private togglePoolSpell(spellId: SpellId): void {
    const def = spellById(spellId);
    if (!def || !isSpellPoolSelectable(def)) return;
    const wasOnBar = this.slots.includes(spellId);
    this.setSlots(toggleSpellOnDefenseBar(this.slots, spellId));
    if (wasOnBar) {
      this.setAutoCastIds(
        pruneAutoCastSpellIdsForSlots(this.autoCastSpellIds, this.slots),
      );
    }
  }

  /** Tap on a bar slot: make it the one the card describes. */
  private onSlotTap(index: number): void {
    this.selectSlot(index);
    this.renderCard();
  }

  private selectSlot(index: number): void {
    this.selectedSlot = index;
    this.setSelectedSlotUi(index);
  }

  /** Press on a filled slot; dragging it to another slot swaps the two. */
  private onSlotPointerDown(
    index: number,
    pointer: Phaser.Input.Pointer,
  ): void {
    const id = this.slots[index] ?? "";
    if (!id) return;
    this.dragCtl.onSlotPointerDown(index, id, pointer);
  }

  /** Two bar slots swapped: auto-cast follows the spell, not the slot. */
  private swapSlots(from: number, to: number): void {
    if (from === to) return;
    const next = [...this.slots];
    const a = next[from] ?? "";
    next[from] = next[to] ?? "";
    next[to] = a;
    this.selectSlot(to);
    this.setSlots(next);
  }

  /** A pool spell dropped on a bar slot: place it, re-homing what it displaces. */
  private onDropOnSlot(index: number, incoming: SpellId): void {
    this.selectSlot(index);
    const next = [...this.slots];
    const existingAt = next.indexOf(incoming);
    if (existingAt >= 0) next[existingAt] = "";
    const displaced = next[index] ?? "";
    next[index] = incoming;
    if (displaced && displaced !== incoming) {
      const empty = next.indexOf("");
      if (empty >= 0) next[empty] = displaced;
    }
    this.setSlots(next);
  }

  /**
   * Done: report the pages and close without destroying, like a shop panel.
   * Town keeps the built sheet, so the next open is a refresh (reopen).
   */
  private finish(): void {
    this.closeNameInput?.();
    this.closeNameInput = null;
    this.onDone(spellBarFromPages(this.state));
    this.close();
  }

  /** Hide the sheet but keep everything built, releasing the modal input. */
  close(): void {
    if (this.destroyed || this.modal.suspended) return;
    playUiSfx(this.scene, "panelClose");
    this.closeNameInput?.();
    this.closeNameInput = null;
    this.dragCtl.reset();
    this.detachInput();
    this.modal.suspend();
  }

  /**
   * Show the closed sheet again on the current save. The pages are re-read from
   * `spellBar` (spells unlocked or the bar changed since it closed), the active
   * page is kept when it still exists, and the card only rebuilds if its slot,
   * spell or loadout changed.
   */
  reopen(
    spellBar: SpellBarSource,
    loadout: Pick<SaveGame, "gear" | "talents"> | null = null,
  ): void {
    if (this.destroyed)
      throw new Error("SpellBarSortPanel.reopen after destroy");
    if (this.isOpen) return;
    playUiSfx(this.scene, "panelOpen");
    const next = spellBarPages(spellBar);
    this.state.pages = next.pages;
    this.state.activePage = Math.min(
      this.state.activePage,
      Math.max(0, next.pages.length - 1),
    );
    this.loadout = loadout;
    this.selectedSlot = Math.min(this.selectedSlot, this.page.slots.length - 1);
    this.modal.resume();
    this.attachInput();
    // Tabs and pool chips are only stale if what they show changed; the bar,
    // the markers and the card are re-read from the page below.
    this.syncPageTabs();
    this.setSelectedSlotUi(this.selectedSlot);
    this.refreshSlotDisplay();
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.listenForIcons(false);
    this.closeNameInput?.();
    this.closeNameInput = null;
    this.dragCtl.reset();
    this.detachInput();
    // A suspended root is inactive, and `close` only destroys an active one:
    // resume just so the teardown can take effect (it re-acquires the lease the
    // close below releases).
    if (this.modal.suspended) this.modal.resume();
    this.modal.close();
  }

  /** E2E: slot centers in game coords (540×1200), only while the sheet is up. */
  e2eTapTargets(): Record<string, { x: number; y: number }> {
    if (!this.isOpen) return {};
    return spellBarSortE2eTapTargets(
      this.slotViews,
      this.poolChips,
      this.pageTabs,
      this.clearAllBtn,
      this.doneBtn,
    );
  }

  e2eSlotHitRects(): SpellSortSlotHitRect[] {
    return spellBarSortE2eSlotHitRects(this.slotViews);
  }

  e2eBarSlots(): SpellId[] {
    return [...this.slots];
  }
}
