/**
 * The Inventory Gear tab's filter chips: one centred pill row across the panel,
 * sharing the codex chip row. Each chip filters the bag grid through the shared
 * `filter` command; the row is hidden on the Consumables and Uniques tabs.
 */
import type { DgKit, Tap } from "../gearPanel/dgPanelKit";
import {
  INVENTORY_FILTERS,
  type GearFilter,
} from "../gearPanel/gearPanelLogic";
import type { ChipView } from "../gearPanel/shopPanelView";
import { ChipRow } from "./chipRow";

const PANEL_X = 16;
const PANEL_W = 508;
const CHIP_Y = 161;
const CHIP_H = 26;
const CHIP_GAP_MIN = 6;
const CHIP_GAP_MAX = 26;
/** Touch band from the tabs' foot to the gear card's top edge. */
const TAP_TOP = 148;
const TAP_H = 42;

export class InventoryFilterChips {
  private readonly row: ChipRow<GearFilter>;

  constructor(kit: DgKit, handlers: { filter: (id: GearFilter) => void }) {
    this.row = new ChipRow<GearFilter>(kit, INVENTORY_FILTERS.length, {
      x: PANEL_X,
      width: PANEL_W,
      y: CHIP_Y,
      height: CHIP_H,
      gapMin: CHIP_GAP_MIN,
      gapMax: CHIP_GAP_MAX,
      tapTop: TAP_TOP,
      tapH: TAP_H,
      onTap: handlers.filter,
    });
  }

  /**
   * Paint the next `show()` even if the chips match. The pills are sized from
   * their labels, so a face that arrived after the first measure needs one.
   */
  relayout(): void {
    this.row.relayout();
  }

  /** Show the filter row, or hide it when `chips` is empty (non-gear tabs). */
  show(chips: readonly ChipView[]): void {
    this.row.show(
      chips.map((chip) => ({
        id: chip.id,
        label: chip.label.toUpperCase(),
        active: chip.active,
      })),
    );
  }

  /** The chips as tap targets, one per shown chip. */
  taps(): Array<{ id: GearFilter; tap: Tap }> {
    return this.row.taps();
  }
}
