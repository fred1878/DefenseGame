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
 * The chip row and the pager are shared with the Sets view (`CodexSets`), which
 * draws set rows in the cards' place: on that page the grid gives up its cards
 * and its pager, but keeps the chips.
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
  type CodexCardView,
  type CodexGroupChip,
  type CodexPageView,
} from "../gearPanel/codexView";
import { paintBackdrop } from "../gearPanel/chromeOverlayRoot";
import type { Box, DgKit, Tap, Tile } from "../gearPanel/dgPanelKit";
import { DG_THEME, hexToInt } from "../theme/dgTheme";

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
/** Pill radius: full round ends read as a button, not a flat label box. */
const CHIP_R = CHIP_H / 2;
const CHIP_GAP_MIN = 3;
const CHIP_GAP_MAX = 14;
const CHIP_PAD = 8;
/**
 * Room for the last glyph's ink, which spills past its advance. Measured
 * advances size the box; without this the final character sits on the border.
 * The reserve is split across both sides, so the ink is centred too.
 */
export const CHIP_INK = 3;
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
  tap: Tap;
  /** What the tap was last armed for, so a repaint does not re-arm it. */
  tapOn: boolean;
};

type Chip = {
  id: CodexGroup | null;
  box: Box;
  label: CardLabel;
  tap: Tap;
};

export type CodexGridHandlers = {
  page: (delta: number) => void;
  info: (view: ItemInfoView) => void;
  group: (group: CodexGroup) => void;
};

export class CodexGrid {
  /** The cover, pager and chips; the cards paint themselves in `show`. */
  private readonly shown: { setVisible(on: boolean): unknown }[] = [];
  private readonly slots: Slot[] = [];
  private readonly chips: Chip[] = [];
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

    for (let i = 0; i < CODEX_GROUPS.length; i++) {
      const box = kit.box(COLS_X[0], CHIP_Y, 0, CHIP_H, {
        fill: DG_THEME.bgRaised,
        stroke: DG_THEME.borderIron,
        radius: CHIP_R,
      });
      const label = kit.label(COLS_X[0], CHIP_Y + CHIP_H / 2, "", {
        size: 10,
        color: DG_THEME.textSecondary,
        originY: 0.5,
      });
      const chip: Chip = {
        id: null,
        box,
        label,
        tap: kit.tap(COLS_X[0], CHIP_TAP_TOP, 0, CHIP_TAP_H, () => {
          if (chip.id) handlers.group(chip.id);
        }),
      };
      this.chips.push(chip);
      this.shown.push(box.g, label.obj, chip.tap.zone);
    }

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
      const slot: Slot = {
        card: null,
        box,
        tile,
        name,
        meta,
        night,
        line,
        sets,
        // Armed only by a paint for a card that has an info card.
        tap: kit.tap(x, y, CARD_W, CARD_H, () =>
          handlers.info(slot.card!.info!),
        ),
        tapOn: true,
      };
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
    this.paintChips(page.chips);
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
  }

  /** Leave the tab: hide the grid without destroying it. */
  hide(): void {
    if (this.hidden) return;
    this.hidden = true;
    this.paintKey = "";
    for (const part of this.shown) part.setVisible(false);
    for (const chip of this.chips) {
      chip.id = null;
      chip.label.setText("");
    }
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
          `${card.id}:${card.found ? 1 : 0}:${card.night}:${card.line}:${card.sets.join("+")}`,
      )
      .join(",");
    // The Sets page draws its own rows, so its chrome repaints on the switch.
    const view = page.sets ? "sets" : "cards";
    return `${view}|${page.page}/${page.pages}|${chips}|${cards}`;
  }

  /**
   * Lay the chips out as one centred row across the panel. Each chip keeps
   * the width its label measures, so a count like `98/98` is never trimmed;
   * its label is centred in that width, so the ink has the same room on both
   * sides. Labels stay normal weight: a 10 px bold chip is drawn from the
   * 18 px bold atlas, scaled down, and looks thick and soft. Each chip is a
   * raised pill with a hard foot shadow; the active one adds a gold rim, a
   * faint warm halo, the selected fill and gold-bright text. The spare room
   * goes evenly into the gaps, and the row is centred whatever the counts
   * leave. The page always carries one view per group, so a chip and its view
   * share an index.
   */
  private paintChips(chips: readonly CodexGroupChip[]): void {
    const widths = this.chips.map((chip, i) => {
      const view = chips[i]!;
      chip.id = view.id;
      chip.label.setText(`${view.label.toUpperCase()} ${view.count}`);
      return chip.label.width();
    });
    const gaps = this.chips.length - 1;
    const rowWidth = (pad: number) =>
      widths.reduce(
        (w, width) => w + Math.round(width) + pad * 2 + CHIP_INK,
        0,
      );
    // Padding gives way before the gaps do, so a full codex (`ALL 98/98`)
    // still reads as one row.
    let pad = CHIP_PAD;
    while (pad > 4 && rowWidth(pad) + CHIP_GAP_MIN * gaps > PANEL_W) pad -= 1;
    // One chip per CODEX_GROUPS entry, so a row always has gaps between them.
    const gap = Math.min(
      CHIP_GAP_MAX,
      Math.max(CHIP_GAP_MIN, Math.floor((PANEL_W - rowWidth(pad)) / gaps)),
    );
    // Centred: the spare room is split between the gaps and the two ends.
    const used = rowWidth(pad) + gap * gaps;
    let cx = PANEL_X + Math.max(0, Math.round((PANEL_W - used) / 2));
    for (const [i, chip] of this.chips.entries()) {
      const view = chips[i]!;
      const w = Math.round(widths[i]!) + pad * 2 + CHIP_INK;
      chip.label
        .setColor(
          view.active ? DG_THEME.accentGoldBright : DG_THEME.textSecondary,
        )
        // Centred by a whole-pixel offset, not an origin: a half-pixel start
        // blurs the atlas glyphs. The ink reserve is split between the two
        // sides, so the last glyph has the same room as the first.
        .setPosition(
          cx + Math.round((w - widths[i]!) / 2) - Math.round(CHIP_INK / 2),
          CHIP_Y + CHIP_H / 2,
        );
      chip.box.move(cx, CHIP_Y, w, CHIP_H);
      chip.box.paint({
        fill: view.active ? DG_THEME.bgSelected : DG_THEME.bgRaised,
        stroke: view.active ? DG_THEME.accentGold : DG_THEME.borderIron,
        strokeWidth: view.active ? 2 : 1,
        radius: CHIP_R,
        // A hard foot shadow lifts the chip off the dark ground.
        drop: {
          color: "#000000",
          height: 2,
          alpha: view.active ? 0.55 : 0.4,
        },
      });
      // A faint warm halo marks the chosen chip without a second border.
      if (view.active) {
        chip.box.g.lineStyle(3, hexToInt(DG_THEME.accentGold), 0.25);
        chip.box.g.strokeRoundedRect(
          cx - 2,
          CHIP_Y - 2,
          w + 4,
          CHIP_H + 4,
          CHIP_R + 2,
        );
      }
      chip.tap.move(cx, CHIP_TAP_TOP, w, CHIP_TAP_H);
      cx += w + gap;
    }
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
    slot.night
      .setPosition(slot.box.x + TEXT_X, slot.box.y + NIGHT_Y + drop)
      .setText(card.night);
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
    return this.chips.flatMap((chip) =>
      chip.id ? [{ id: chip.id, tap: chip.tap }] : [],
    );
  }

  /** The found cards on the page, with the slot index each answers to. */
  taps(): Array<{ index: number; tap: Tap }> {
    return this.slots.flatMap((slot, index) =>
      slot.card?.info ? [{ index, tap: slot.tap }] : [],
    );
  }
}
