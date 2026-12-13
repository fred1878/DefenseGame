/**
 * The Uniques tab: a full-body grid of codex cards over the gear card and the
 * bag, with its own heading and pager. A found card opens the item info card;
 * a locked card stays a dim "???" row, so a name is the reward.
 */
import type Phaser from "phaser";
import type { ItemInfoView } from "../../gear/itemInfo";
import type { CardLabel } from "../gearPanel/cardLabelAtlas";
import {
  codexPagerText,
  type CodexCardView,
  type CodexPageView,
} from "../gearPanel/codexView";
import type { Box, DgKit, Tap, Tile } from "../gearPanel/dgPanelKit";
import { DG_THEME } from "../theme/dgTheme";

const COLS_X = [16, 188, 360] as const;
const GRID_TOP = 214;
const CARD_W = 164;
const CARD_H = 140;
const ROW_PITCH = 148;
const TILE = 40;
const TEXT_X = 8 + TILE + 8;
const TEXT_W = CARD_W - TEXT_X - 8;

type Slot = {
  card: CodexCardView | null;
  box: Box;
  tile: Tile;
  name: CardLabel;
  meta: CardLabel;
  night: CardLabel;
  line: Phaser.GameObjects.Text;
  tap: Tap;
};

export type CodexGridHandlers = {
  page: (delta: number) => void;
  info: (view: ItemInfoView) => void;
};

export class CodexGrid {
  private readonly shown: { setVisible(on: boolean): unknown }[] = [];
  private readonly slots: Slot[] = [];
  private readonly head: ReturnType<DgKit["section"]>;
  private readonly pager: ReturnType<DgKit["pager"]>;
  /** "2/6" between the arrows; hidden for a one-page codex. */
  private readonly pageLabel: CardLabel;

  constructor(kit: DgKit, handlers: CodexGridHandlers) {
    const keep = <T extends { setVisible(on: boolean): unknown }>(p: T): T => {
      this.shown.push(p);
      return p;
    };
    // The backing panel hides the gear card and the bag underneath.
    keep(
      kit.box(16, 160, 508, 948, {
        fill: DG_THEME.bgPanel,
        stroke: DG_THEME.borderIron,
        radius: 14,
      }).g,
    );
    this.head = kit.section(176);
    this.pager = kit.pager(316, 404, 176, handlers.page);
    this.pageLabel = kit.label(360, 176, "", {
      size: 9,
      color: DG_THEME.textSecondary,
      originX: 0.5,
      originY: 0.5,
    });
    this.shown.push(this.head.left.obj, this.head.right.obj);
    this.shown.push(this.pageLabel.obj);
    this.shown.push(this.pager.prev.zone, this.pager.next.zone);
    for (let i = 0; i < COLS_X.length * 6; i++) {
      const x = COLS_X[i % COLS_X.length]!;
      const y = GRID_TOP + Math.floor(i / COLS_X.length) * ROW_PITCH;
      const box = kit.box(x, y, CARD_W, CARD_H, {
        fill: DG_THEME.bgPanel,
        stroke: DG_THEME.borderIron,
        radius: 10,
      });
      const tile = kit.tile(x + 8, y + 8, TILE, null);
      const name = kit.label(x + TEXT_X, y + 12, "", {
        size: 12,
        bold: true,
      });
      const meta = kit.label(x + TEXT_X, y + 32, "", {
        size: 9,
        color: DG_THEME.textSecondary,
      });
      const night = kit.label(x + TEXT_X, y + 47, "", {
        size: 9,
        color: DG_THEME.textMuted,
      });
      const line = kit.text(x + 9, y + 58, "", {
        size: 10,
        color: DG_THEME.textSecondary,
        wrap: CARD_W - 18,
        lineSpacing: 2,
      });
      const slot: Slot = {
        card: null,
        box,
        tile,
        name,
        meta,
        night,
        line,
        tap: kit.tap(x, y, CARD_W, CARD_H, () => {
          if (slot.card?.info) handlers.info(slot.card.info);
        }),
      };
      this.slots.push(slot);
      this.shown.push(
        box.g,
        tile,
        name.obj,
        meta.obj,
        night.obj,
        line,
        slot.tap.zone,
      );
    }
  }

  /** Show one page of the codex (and the grid itself). */
  show(page: CodexPageView): void {
    for (const part of this.shown) part.setVisible(true);
    this.head.left.setText("UNIQUE CODEX");
    this.head.right.setText(`${page.found}/${page.total} FOUND`);
    this.pager.set(page.page, page.pages);
    this.pageLabel.setText(codexPagerText(page)).setVisible(page.pages > 1);
    this.slots.forEach((slot, i) => {
      this.paint(slot, page.cards[i] ?? null);
    });
  }

  /** Leave the tab: hide the grid without destroying it. */
  hide(): void {
    for (const part of this.shown) part.setVisible(false);
    for (const slot of this.slots) slot.tap.setEnabled(false);
    // `pager.set` owns the arrow boxes and glyphs, so hiding the grid must
    // park it on one page: the arrows would otherwise stay over the gear card.
    this.pager.set(0, 1);
  }

  private paint(slot: Slot, card: CodexCardView | null): void {
    slot.card = card;
    const on = card !== null;
    slot.box.g.setVisible(on);
    slot.tile.setVisible(on);
    slot.name.obj.setVisible(on);
    slot.meta.obj.setVisible(on);
    slot.night.obj.setVisible(on);
    slot.line.setVisible(on);
    slot.tap.setEnabled(on && !!card?.info);
    if (!card) return;
    slot.box.paint({
      fill: DG_THEME.bgPanel,
      stroke: card.found ? card.tile.color : DG_THEME.borderIron,
      strokeWidth: 2,
      radius: 10,
    });
    slot.tile.show(card.tile, { dim: !card.found });
    slot.name
      .setText(card.name)
      .setColor(card.found ? card.tile.color : DG_THEME.textMuted)
      .fit(card.name, TEXT_W);
    slot.meta.setText(card.meta).fit(card.meta, TEXT_W);
    slot.night.setText(card.night);
    slot.line
      .setText(card.line)
      .setColor(card.found ? DG_THEME.textSecondary : DG_THEME.textMuted);
  }

  /** The found cards on the page, with the slot index each answers to. */
  taps(): Array<{ index: number; tap: Tap }> {
    return this.slots.flatMap((slot, index) =>
      slot.card?.info ? [{ index, tap: slot.tap }] : [],
    );
  }
}
