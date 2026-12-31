import type Phaser from "phaser";
import type { ItemSortMode } from "../../gear/inventory";
import type { CardLabel } from "../gearPanel/cardLabelAtlas";
import type { DgKit, Tap } from "../gearPanel/dgPanelKit";
import type { GearFilter } from "../gearPanel/gearPanelLogic";
import type { ChipView } from "../gearPanel/shopPanelView";
import { hexToInt } from "../theme/dgTheme";
import type { ShopSkin } from "../theme/shopTheme";

/** Chips row under the tab belt; caps sized to match the shop's larger tabs. */
const SHOP_CHIP_Y = 158;
const SHOP_CHIP_H = 26;
/** Vertical centre of the chip row, shared with sort and the page arrows. */
export const SHOP_CHIP_ROW_MID = SHOP_CHIP_Y + SHOP_CHIP_H / 2;
/** Category chip label size (All, Weapons, …). */
const CHIP_FACE = 13;
/** Pad either side of a chip's caps, inside its 2px edge. */
const CHIP_PAD_X = 5;
/** Left edge of the first chip. */
const CHIP_X = 16;
/** Air between two chips. */
const CHIP_GAP = 4;
/** Page arrows sit on the chip row, left of sort. */
export const SHOP_PAGER_PREV_X = 396;
export const SHOP_PAGER_NEXT_X = 436;
/** Left edge of the previous-page tap; the chip row must stay left of this. */
export const SHOP_PAGER_TAP_LEFT = SHOP_PAGER_PREV_X - 20;
/** Left edge of the sort control; the chip row must stay left of this. */
export const SHOP_SORT_TAP_LEFT = 470;
/** Sort button face, wide enough for the longest mode name. */
const SHOP_SORT_X = 476;
const SHOP_SORT_W = 48;
/** Used only when a label reports no width, so a cold measure cannot collapse the row. */
const CHIP_FALLBACK_PX = 8;

const SORT_LABELS: Record<ItemSortMode, string> = {
  slot: "Slot",
  rarity: "Rarity",
  value: "Value",
  level: "Level",
};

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
 * The shop's filter row: five category chips, the page arrows and the sort control.
 *
 * A chip keeps the width its label needs in bold, measured once and cached, so
 * a settled row never rescales when the chosen chip changes.
 */
export class ShopFilterChips {
  private readonly chips: Chip[] = [];
  /** Each chip's width per label, measured once so the row never rescales. */
  private readonly widths = new Map<string, number>();
  private readonly sortTap: Tap;
  private readonly sortBox: ReturnType<DgKit["box"]>;
  private readonly sortLabel: CardLabel;

  constructor(
    private readonly kit: DgKit,
    private readonly skin: ShopSkin,
    handlers: { filter: (id: GearFilter) => void; sort: () => void },
  ) {
    for (let i = 0; i < 5; i++) {
      const box = kit.box(CHIP_X, SHOP_CHIP_Y, 60, SHOP_CHIP_H, {
        fill: skin.chipFace,
        stroke: skin.chipEdge,
        strokeWidth: 2,
        radius: 0,
      });
      // The chip face carries the same grain as the tabs, clear of its underrule.
      const grain = kit.grain(CHIP_X, SHOP_CHIP_Y, 60, SHOP_CHIP_H - 2);
      const label = kit.label(
        CHIP_X + CHIP_PAD_X,
        SHOP_CHIP_Y + SHOP_CHIP_H / 2,
        "",
        {
          size: CHIP_FACE,
          color: skin.chipInk,
          originY: 0.5,
        },
      );
      const chip: Chip = {
        id: null,
        box,
        grain,
        grainW: 60,
        label,
        // Armed only by a layout for a chip that has a view, and every view has an id.
        tap: kit.tap(CHIP_X, SHOP_CHIP_Y - 4, 60, SHOP_CHIP_H + 8, () =>
          handlers.filter(chip.id!),
        ),
      };
      this.chips.push(chip);
    }
    this.sortBox = kit.box(SHOP_SORT_X, SHOP_CHIP_Y, SHOP_SORT_W, SHOP_CHIP_H, {
      fill: skin.btnNeutral,
      stroke: skin.btnNeutralEdge,
      strokeWidth: 2,
      radius: 0,
    });
    // The mode name is the only readout of the current order.
    this.sortLabel = kit.label(
      SHOP_SORT_X + SHOP_SORT_W / 2,
      SHOP_CHIP_Y + SHOP_CHIP_H / 2,
      SORT_LABELS.slot,
      {
        size: 12,
        bold: true,
        color: skin.btnNeutralInk,
        originX: 0.5,
        originY: 0.5,
      },
    );
    this.sortTap = kit.tap(
      SHOP_SORT_TAP_LEFT,
      SHOP_CHIP_Y - 4,
      60,
      SHOP_CHIP_H + 8,
      () => handlers.sort(),
    );
  }

  /** The sort control's tap. */
  get sort(): Tap {
    return this.sortTap;
  }

  /** The chips as tap targets: one per drawn chip, in row order. */
  taps(): Array<{ id: GearFilter; tap: Tap }> {
    return this.chips.flatMap((chip) =>
      chip.id ? [{ id: chip.id, tap: chip.tap }] : [],
    );
  }

  /**
   * The width a chip keeps for a label: its caps set bold, the widest the row
   * ever draws, plus the pad either side. Measured once per label and cached,
   * so a chip does not resize when it becomes the filter — the row stays put
   * and the face's grain is cut once instead of on every change.
   */
  private widthOf(chip: Chip, label: string): number {
    const cached = this.widths.get(label);
    if (cached !== undefined) return cached;
    chip.label.setText(label).setFontStyle("bold");
    const measured = chip.label.width();
    // A stand-in label can report 0 before it has a face. Do not cache that:
    // the next layout, once a width exists, has to measure again.
    const textW = measured > 0 ? measured : label.length * CHIP_FALLBACK_PX;
    const w = textW + CHIP_PAD_X * 2;
    if (measured > 0) this.widths.set(label, w);
    return w;
  }

  /**
   * Filter chips: laid out left to right from their own label widths, in the
   * shop's material, and none at all on the Wants tab.
   */
  layout(chips: readonly ChipView[], sort: ItemSortMode = "slot"): void {
    const skin = this.skin;
    const showSort = chips.length > 0;
    this.sortBox.g.setVisible(showSort);
    this.sortLabel.setText(SORT_LABELS[sort]).setVisible(showSort);
    this.sortTap.setEnabled(showSort);
    let cx = CHIP_X;
    for (const [i, chip] of this.chips.entries()) {
      const v = chips[i];
      chip.id = v?.id ?? null;
      chip.box.g.setVisible(!!v);
      chip.label.setVisible(!!v);
      chip.grain?.setVisible(!!v);
      chip.tap.setEnabled(!!v);
      if (!v) continue;
      const text = v.label.toUpperCase();
      chip.label.setText(text);
      // Width first (it measures in bold), then the state's own ink and weight.
      const w = this.widthOf(chip, text);
      chip.label.setColor(v.active ? skin.chipOnInk : skin.chipInk);
      chip.label.setFontStyle(v.active ? "bold" : "normal");
      chip.box.move(cx, SHOP_CHIP_Y, w, SHOP_CHIP_H);
      // The grain is baked for one face size: a chip that changed width gets a
      // new one, so the tooth always stops at the chip's own edge.
      if (w !== chip.grainW) {
        chip.grain?.destroy();
        chip.grain = this.kit.grain(cx, SHOP_CHIP_Y, w, SHOP_CHIP_H - 2);
        chip.grainW = w;
      }
      chip.grain?.setPosition(cx, SHOP_CHIP_Y);
      chip.box.paint({
        fill: v.active ? skin.chipOn : skin.chipFace,
        stroke: skin.chipEdge,
        strokeWidth: 2,
        radius: 0,
      });
      // The chosen chip keeps the mockup's 2px brass underrule.
      if (v.active) {
        chip.box.g.fillStyle(hexToInt(skin.accent), 1);
        chip.box.g.fillRect(cx, SHOP_CHIP_Y + SHOP_CHIP_H - 2, w, 2);
      }
      chip.label.setPosition(cx + CHIP_PAD_X, SHOP_CHIP_Y + SHOP_CHIP_H / 2);
      chip.tap.move(cx, SHOP_CHIP_Y - 4, w, SHOP_CHIP_H + 8);
      cx += w + CHIP_GAP;
    }
  }
}
