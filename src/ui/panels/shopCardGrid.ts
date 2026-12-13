import type Phaser from "phaser";
import type { DgKit, Tap } from "../gearPanel/dgPanelKit";
import { type Card, createCard } from "../gearPanel/gearPanelChrome";
import type { ShopCardView } from "../gearPanel/shopPanelView";
import type { ShopSkin } from "../theme/shopTheme";

/** First row of the grid: the taller slips still leave four rows above the item sheet. */
const GRID_TOP = 214;
const ROW_PITCH = 136;
const COLS_X = [16, 278] as const;

/**
 * The shop's 2-column grid of slips.
 *
 * Slots are built up to the page's own count and then reused, so a nine-item
 * shop does not pay for eight slips' worth of text it never paints. A slot
 * keeps its grid position by index, and goes under the item sheet, which is
 * built first and grows up over the grid it covers.
 */
export class ShopCardGrid {
  private readonly cards: Card[] = [];

  constructor(
    private readonly kit: DgKit,
    private readonly skin: ShopSkin,
    /** The sheet built before the grid: a slip stays under its face. */
    private readonly under: Phaser.GameObjects.GameObject,
    private readonly onTap: (card: Card) => void,
    /** Hold on a slip: the shop locks the bag item it shows. */
    private readonly onHold?: (card: Card) => void,
  ) {}

  /** Paint the page: `null` in a slot shows its hint instead of an item. */
  show(slots: readonly (ShopCardView | null)[]): void {
    while (this.cards.length < slots.length) {
      const i = this.cards.length;
      this.cards.push(
        createCard(
          this.kit,
          COLS_X[i % 2]!,
          GRID_TOP + Math.floor(i / 2) * ROW_PITCH,
          this.onTap,
          {
            skin: this.skin,
            under: this.under,
            ...(this.onHold ? { onHold: this.onHold } : {}),
          },
        ),
      );
    }
    this.cards.forEach((card, i) => {
      // Slots built for a larger page are hidden here, since `slots` has
      // nothing for them.
      card.show(slots[i] ?? null);
    });
  }

  /** The tappable slips of the page, with the grid index they answer to. */
  taps(): Array<{ index: number; tap: Tap }> {
    return this.cards.flatMap((card, index) =>
      card.key !== null && card.tap ? [{ index, tap: card.tap }] : [],
    );
  }
}
