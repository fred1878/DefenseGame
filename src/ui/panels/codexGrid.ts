/**
 * The Uniques tab: a group chip row above the panel, a full-body grid of codex
 * cards inside it over the gear card and the bag, and a pager under the last
 * row. A found card opens the item info card; a locked card stays a dim "???"
 * row with its item-level gate, so a name is the reward.
 *
 * The chips and the cards sit straight on the screen backdrop, with no frame
 * around the grid: the chips spread across the panel's width with even gaps
 * and are centred, and a cover in the backdrop's own gradient hides the gear
 * body while the codex is open. Each chip label is centred in its own box so a
 * long count keeps equal room on both sides.
 *
 * The chip row is shared with the Inventory Gear tab (`ChipRow`), and the pager
 * with the Sets view (`CodexSets`), which draws set rows in the cards' place:
 * on that page the grid gives up its cards and its pager, but keeps the chips.
 *
 * Everything is drawn from the shared label atlas (a wrapped run included), and
 * a page that did not change repaints nothing: the panel refreshes on every
 * command, so a warm repaint has to be free.
 */
import type { ItemInfoView } from "../../gear/itemInfo";
import { CODEX_GROUPS, type CodexGroup } from "../../gear/uniqueCodex";
import type { CardLabel } from "../gearPanel/cardLabelAtlas";
import {
  codexPagerText,
  OWNERSHIP_LABELS,
  type CodexCardView,
  type CodexPageView,
} from "../gearPanel/codexView";
import { paintBackdrop } from "../gearPanel/chromeOverlayRoot";
import type { Box, DgKit, Tap, Tile } from "../gearPanel/dgPanelKit";
import { DG_THEME } from "../theme/dgTheme";
import { ChipRow } from "./chipRow";

/** Panel edge and inner width, for the chip row and the card columns. */
const PANEL_X = 16;
const PANEL_W = 508;
const COLS_X = [PANEL_X, 188, 360] as const;
/**
 * The backdrop cover hides the gear body from the tabs' foot (150) to the
 * detail card's foot (1124). It starts at the frame's foot, not above it, so
 * the cover never clips the tab frame's bottom border.
 */
const COVER_TOP = 150;
const COVER_BOTTOM = 1124;
const GRID_TOP = 200;
const CARD_W = 164;
const CARD_H = 140;
const ROW_PITCH = 146;
const TILE = 40;
const TEXT_X = 8 + TILE + 8;
const TEXT_W = CARD_W - TEXT_X - 8;
/** Mechanic lines a card may draw before the info card holds the rest. */
const LINE_LINES = 4;
/** "NEW" badge on the tile's top edge, for a find from this night. */
const NEW_W = 32;
const NEW_H = 13;
/** Clear space between the set block and the card's bottom edge. */
const SETS_MARGIN = 10;
/** Card text rows, in card-local pixels. */
const NAME_Y = 12;
const META_Y = 32;
const NIGHT_Y = 47;
const LINE_Y = 58;
/** Name lines a card may use before the run is trimmed. */
const NAME_LINES = 2;
/** Line pitch of the 10px mechanic run, for counting the lines that fit. */
const MECH_LINE_H = 12;

/** Group chips: one centred row across the panel, spaced by its own free room. */
const CHIP_Y = 161;
const CHIP_H = 26;
const CHIP_GAP_MIN = 3;
const CHIP_GAP_MAX = 14;
/**
 * The chip touch band: just under the tabs' foot (146) and 10 px clear of the
 * first card row (200). A chip is then a 42 px high target, taller than the
 * 36 px pager.
 */
const CHIP_TAP_TOP = 148;
const CHIP_TAP_H = 42;
/** The pager's own strip under the last card row, centred on the panel. */
const PAGER_Y = 1090;
const PAGER_PREV_X = 236;
const PAGER_NEXT_X = 306;
const PAGER_LABEL_X = (PAGER_PREV_X + PAGER_NEXT_X) / 2;

type Slot = {
  card: CodexCardView | null;
  box: Box;
  tile: Tile;
  name: CardLabel;
  meta: CardLabel;
  night: CardLabel;
  line: CardLabel;
  sets: CardLabel;
  newBox: Box;
  newLabel: CardLabel;
  tap: Tap;
  /** What the tap was last armed for, so a repaint does not re-arm it. */
  tapOn: boolean;
};

export type CodexGridHandlers = {
  page: (delta: number) => void;
  info: (view: ItemInfoView) => void;
  group: (group: CodexGroup) => void;
};

export class CodexGrid {
  /** The cover and pager; the chips and cards paint themselves in `show`. */
  private readonly shown: { setVisible(on: boolean): unknown }[] = [];
  private readonly slots: Slot[] = [];
  private readonly chipRow: ChipRow<CodexGroup>;
  private readonly pager: ReturnType<DgKit["pager"]>;
  /** "2/6" between the arrows; hidden for a one-page codex. */
  private readonly pageLabel: CardLabel;
  /** What the grid last drew; a matching refresh paints nothing. */
  private paintKey = "";
  /** True while the grid is off (its first paint must not be skipped). */
  private hidden = true;

  constructor(kit: DgKit, handlers: CodexGridHandlers) {
    // Hide the gear body under a cover in the backdrop's own gradient: the
    // cards and set rows then sit straight on the dark ground, with no frame.
    const cover = kit.scene.add.graphics({ x: 0, y: 0 });
    kit.root.add(cover);
    paintBackdrop(cover, COVER_TOP, COVER_BOTTOM, kit.skin);
    this.shown.push(cover);
    this.pager = kit.pager(PAGER_PREV_X, PAGER_NEXT_X, PAGER_Y, handlers.page);
    this.pageLabel = kit.label(PAGER_LABEL_X, PAGER_Y, "", {
      size: 9,
      color: DG_THEME.textSecondary,
      originX: 0.5,
      originY: 0.5,
    });
    this.shown.push(
      this.pageLabel.obj,
      this.pager.prev.zone,
      this.pager.next.zone,
    );

    this.chipRow = new ChipRow<CodexGroup>(kit, CODEX_GROUPS.length, {
      x: PANEL_X,
      width: PANEL_W,
      y: CHIP_Y,
      height: CHIP_H,
      gapMin: CHIP_GAP_MIN,
      gapMax: CHIP_GAP_MAX,
      tapTop: CHIP_TAP_TOP,
      tapH: CHIP_TAP_H,
      onTap: handlers.group,
    });

    for (let i = 0; i < COLS_X.length * 6; i++) {
      const x = COLS_X[i % COLS_X.length]!;
      const y = GRID_TOP + Math.floor(i / COLS_X.length) * ROW_PITCH;
      const box = kit.box(x, y, CARD_W, CARD_H, {
        fill: DG_THEME.bgPanel,
        stroke: DG_THEME.borderIron,
        radius: 10,
      });
      const tile = kit.tile(x + 8, y + 8, TILE, null);
      const name = kit.label(x + TEXT_X, y + NAME_Y, "", {
        size: 12,
        bold: true,
      });
      const meta = kit.label(x + TEXT_X, y + META_Y, "", {
        size: 9,
        color: DG_THEME.textSecondary,
      });
      const night = kit.label(x + TEXT_X, y + NIGHT_Y, "", {
        size: 9,
        color: DG_THEME.textMuted,
      });
      // An atlas label, wrapped by measured advances: no canvas texture per card.
      const line = kit.label(x + 9, y + LINE_Y, "", {
        size: 10,
        color: DG_THEME.textSecondary,
      });
      // The sets this unique belongs to, under the mechanic. Its paint moves it
      // up by its own height; this parks it on the card's bottom edge.
      const sets = kit.label(x + 9, y + CARD_H - SETS_MARGIN, "", {
        size: 9,
        color: DG_THEME.textMuted,
      });
      // The gold NEW badge sits on the tile's top edge, clear of the text.
      const newBox = kit.box(x + 6, y + 4, NEW_W, NEW_H, {
        fill: DG_THEME.accentGold,
        radius: 4,
      });
      const newLabel = kit.label(x + 6 + NEW_W / 2, y + 4 + NEW_H / 2, "NEW", {
        size: 9,
        bold: true,
        color: DG_THEME.bgPanel,
        originX: 0.5,
        originY: 0.5,
      });
      newBox.g.setVisible(false);
      newLabel.obj.setVisible(false);
      const slot: Slot = {
        card: null,
        box,
        tile,
        name,
        meta,
        night,
        line,
        sets,
        newBox,
        newLabel,
        // Armed only by a paint for a card that has an info card.
        tap: kit.tap(x, y, CARD_W, CARD_H, () =>
          handlers.info(slot.card!.info!),
        ),
        tapOn: false,
      };
      slot.tap.setEnabled(false);
      this.slots.push(slot);
    }
  }

  /** Show one page of the codex (and the grid itself). */
  show(page: CodexPageView): void {
    const key = this.keyFor(page);
    const wasShown = !this.hidden;
    const setsView = page.sets !== null;
    this.hidden = false;
    // A settled page (a reopen, a status line) repaints nothing.
    if (wasShown && key === this.paintKey) return;
    this.paintKey = key;
    for (const part of this.shown) part.setVisible(true);
    // One set page: the set rows draw under this chrome, so no pager and no cards.
    this.pager.set(setsView ? 0 : page.page, setsView ? 1 : page.pages);
    this.pageLabel
      .setText(setsView ? "" : codexPagerText(page))
      .setVisible(!setsView && page.pages > 1);
    this.chipRow.show(
      page.chips.map((chip) => ({
        id: chip.id,
        label: `${chip.label.toUpperCase()} ${chip.count}`,
        active: chip.active,
      })),
    );
    this.slots.forEach((slot, i) => {
      this.paint(slot, setsView ? null : (page.cards[i] ?? null));
    });
  }

  /**
   * Paint the next `show()` even if the page matches. The chips are sized from
   * their labels, so a face that arrived after the first measure needs one.
   */
  relayout(): void {
    this.paintKey = "";
    this.chipRow.relayout();
  }

  /** Leave the tab: hide the grid without destroying it. */
  hide(): void {
    if (this.hidden) return;
    this.hidden = true;
    this.paintKey = "";
    for (const part of this.shown) part.setVisible(false);
    this.chipRow.hide();
    for (const slot of this.slots) this.paint(slot, null);
    // `pager.set` owns the arrow boxes and glyphs, so hiding the grid must
    // park it on one page: the arrows would otherwise stay over the gear card.
    this.pager.set(0, 1);
  }

  private keyFor(page: CodexPageView): string {
    const chips = page.chips
      .map((chip) => `${chip.id}:${chip.count}:${chip.active ? 1 : 0}`)
      .join(",");
    const cards = page.cards
      .map(
        (card) =>
          `${card.id}:${card.found ? 1 : 0}:${card.night}:${card.isNew ? 1 : 0}:${card.ownership ?? ""}:${card.line}:${card.sets.join("+")}`,
      )
      .join(",");
    // The Sets page draws its own rows, so its chrome repaints on the switch.
    const view = page.sets ? "sets" : "cards";
    return `${view}|${page.page}/${page.pages}|${chips}|${cards}`;
  }

  private paint(slot: Slot, card: CodexCardView | null): void {
    slot.card = card;
    const on = card !== null;
    slot.box.g.setVisible(on);
    slot.tile.setVisible(on);
    slot.name.obj.setVisible(on);
    slot.meta.obj.setVisible(on);
    slot.night.obj.setVisible(on);
    slot.line.obj.setVisible(on);
    slot.sets.obj.setVisible(on);
    const newOn = on && !!card?.isNew;
    slot.newBox.g.setVisible(newOn);
    slot.newLabel.obj.setVisible(newOn);
    const tapOn = on && !!card?.info;
    if (slot.tapOn !== tapOn) {
      slot.tapOn = tapOn;
      slot.tap.setEnabled(tapOn);
    }
    if (!card) return;
    slot.box.paint({
      fill: DG_THEME.bgPanel,
      stroke: card.found ? card.tile.color : DG_THEME.borderIron,
      strokeWidth: 2,
      radius: 10,
    });
    slot.tile.show(card.tile, { dim: !card.found });
    // A longer name takes a second line and pushes the rows under it down, so no
    // name is cut while the two-line title ("Cinderweave Grips") still reads.
    slot.name
      .setText(card.name)
      .setColor(card.found ? card.tile.color : DG_THEME.textMuted)
      .wrap(card.name, TEXT_W, NAME_LINES);
    const nameLines = slot.name.text.split("\n").length;
    const drop = nameLines > 1 ? Math.round(slot.name.height() / nameLines) : 0;
    slot.meta
      .setPosition(slot.box.x + TEXT_X, slot.box.y + META_Y + drop)
      .setText(card.meta)
      .fit(card.meta, TEXT_W);
    const night = card.ownership
      ? `${card.night} · ${OWNERSHIP_LABELS[card.ownership]}`
      : card.night;
    slot.night
      .setPosition(slot.box.x + TEXT_X, slot.box.y + NIGHT_Y + drop)
      .setText(night)
      .fit(night, TEXT_W);
    // One set per line, the block sat above the card's bottom edge by its own
    // drawn height: a two-set card gets two lines, and neither crosses the frame.
    const setText = card.sets.join("\n");
    slot.sets
      .setText(setText)
      .setColor(
        card.sets.some((line) => line.endsWith("paid"))
          ? DG_THEME.accentGoldBright
          : DG_THEME.textMuted,
      );
    const setsTop =
      slot.box.y + CARD_H - SETS_MARGIN - (setText ? slot.sets.height() : 0);
    // The mechanic gets the lines left between its row and the set block.
    const room = setsTop - (slot.box.y + LINE_Y + drop);
    slot.line
      .setPosition(slot.box.x + 9, slot.box.y + LINE_Y + drop)
      .setColor(card.found ? DG_THEME.textSecondary : DG_THEME.textMuted)
      .wrap(
        card.line,
        TEXT_W,
        Math.max(1, Math.min(LINE_LINES, Math.floor(room / MECH_LINE_H))),
      );
    slot.sets.setPosition(slot.box.x + 9, setsTop);
  }

  /** The codex pager's taps (both disabled when the codex has one page). */
  pagerTaps(): { prev: Tap; next: Tap } {
    return { prev: this.pager.prev, next: this.pager.next };
  }

  /** The group chips' taps, one per drawn chip. */
  groupTaps(): Array<{ id: CodexGroup; tap: Tap }> {
    return this.chipRow.taps();
  }

  /** The found cards on the page, with the slot index each answers to. */
  taps(): Array<{ index: number; tap: Tap }> {
    return this.slots.flatMap((slot, index) =>
      slot.card?.info ? [{ index, tap: slot.tap }] : [],
    );
  }
}
