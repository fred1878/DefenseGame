/**
 * The Sets view of the Uniques tab: one wide row per unique set, with its
 * progress, its reward and its pieces. It shares the codex heading, chips and
 * pager (drawn by `CodexGrid`) and takes the card grid's place, so a set reads
 * without paging through six pages of cards.
 *
 * A piece stays "???" until it is found, like a locked codex card: a set names
 * a missing piece's rarity and slot, never its name.
 */
import type { CardLabel } from "../gearPanel/cardLabelAtlas";
import type { CodexSetRow } from "../gearPanel/codexView";
import type { Box, DgKit } from "../gearPanel/dgPanelKit";
import { DG_THEME } from "../theme/dgTheme";

const X = 16;
const W = 508;
const TOP = 214;
/** The last row stops clear of the panel's bottom edge (which ends at 1108). */
const BOTTOM = 1088;
const PAD = 16;
const ROW_GAP = 12;
/** Tallest a row may grow while the sets are few (four sets fill the panel). */
const MAX_ROW_H = 210;
/** Row-local text rows: name, reward, progress bar, then one line per piece. */
const NAME_Y = 16;
const REWARD_Y = 40;
const BAR_Y = 58;
const PIECES_Y = 76;
const PIECE_PITCH = 15;
const BAR_H = 6;

type Row = {
  box: Box;
  name: CardLabel;
  progress: CardLabel;
  reward: CardLabel;
  track: Box;
  fill: Box;
  pieces: CardLabel[];
};

export class CodexSets {
  /** Built on first use; a row per set, reused while the game runs. */
  private readonly rows: Row[] = [];
  /** What the view last drew; a matching refresh paints nothing. */
  private paintKey = "";
  private hidden = true;

  constructor(private readonly kit: DgKit) {}

  /** Show the set rows (the codex chrome is the grid's). */
  show(sets: readonly CodexSetRow[]): void {
    const key = this.keyFor(sets);
    const wasShown = !this.hidden;
    this.hidden = false;
    if (wasShown && key === this.paintKey) return;
    this.paintKey = key;
    this.paint(sets);
  }

  /** Leave the sets view (or the tab): hide the rows, keep them built. */
  hide(): void {
    if (this.hidden) return;
    this.hidden = true;
    this.paintKey = "";
    for (const row of this.rows) this.showRow(row, false);
  }

  /** A set and its pieces only change on a find, so an unchanged page is free. */
  private keyFor(sets: readonly CodexSetRow[]): string {
    return sets
      .map(
        (set) =>
          `${set.id}:${set.found}/${set.total}:${set.claimed ? 1 : 0}:${set.pieces
            .map((piece) => (piece.found ? 1 : 0))
            .join("")}`,
      )
      .join(",");
  }

  private paint(sets: readonly CodexSetRow[]): void {
    const available = BOTTOM - TOP;
    // The rows share one height: tall enough for the longest set, then the
    // panel's spare room up to the cap, so four sets read as one list.
    const tallest = sets.reduce(
      (h, set) => Math.max(h, PIECES_Y + set.pieces.length * PIECE_PITCH),
      0,
    );
    const share =
      sets.length > 0
        ? Math.floor((available - ROW_GAP * (sets.length - 1)) / sets.length)
        : available;
    const h = Math.max(tallest, Math.min(MAX_ROW_H, share));
    sets.forEach((set, i) => {
      const row = this.row(i);
      const y = TOP + i * (h + ROW_GAP);
      this.showRow(row, true);
      this.paintRow(row, set, y, h);
    });
    for (let i = sets.length; i < this.rows.length; i++) {
      this.showRow(this.rows[i]!, false);
    }
  }

  private paintRow(row: Row, set: CodexSetRow, y: number, h: number): void {
    // The content is centred in the row, so a short set does not float at its top.
    const content = PIECES_Y + set.pieces.length * PIECE_PITCH;
    const top = y + Math.max(0, Math.round((h - content) / 2));
    // Paid means the gold was actually handed over, not merely earned: a set
    // completed without a claim (an edited or restored save) is not "paid".
    const paid = set.claimed;
    row.box.move(X, y, W, h);
    row.box.paint({
      fill: DG_THEME.bgPanel,
      stroke: set.complete ? DG_THEME.accentGold : DG_THEME.borderIron,
      strokeWidth: 2,
      radius: 10,
    });
    row.name
      .setPosition(X + PAD, top + NAME_Y)
      .setText(set.name)
      .setColor(set.complete ? DG_THEME.accentGoldBright : DG_THEME.textPrimary)
      .fit(set.name, W - PAD * 2 - 70);
    row.progress
      .setPosition(X + W - PAD, top + NAME_Y + 1)
      .setText(`${set.found}/${set.total}`)
      .setColor(
        set.complete ? DG_THEME.accentGoldBright : DG_THEME.textSecondary,
      );
    row.reward
      .setPosition(X + PAD, top + REWARD_Y)
      .setText(`Reward ${set.reward}g${paid ? " · paid" : ""}`)
      .setColor(paid ? DG_THEME.accentGoldBright : DG_THEME.textMuted);
    // The bar reads the set's progress without counting the numbers.
    const trackW = W - PAD * 2;
    row.track.move(X + PAD, top + BAR_Y, trackW, BAR_H);
    row.track.paint({ fill: DG_THEME.bgSlot, radius: 3 });
    if (set.found === 0) {
      row.fill.g.setVisible(false);
    } else {
      const w = Math.max(2, Math.round((trackW * set.found) / set.total));
      row.fill.move(X + PAD, top + BAR_Y, w, BAR_H);
      row.fill.paint({
        fill: set.complete ? DG_THEME.accentGold : DG_THEME.borderSteel,
        radius: 3,
      });
      row.fill.g.setVisible(true);
    }
    set.pieces.forEach((piece, j) => {
      const label = this.piece(row, j);
      const text = piece.label;
      label
        .setPosition(X + PAD, top + PIECES_Y + j * PIECE_PITCH)
        .setText(text)
        .setColor(
          piece.found
            ? piece.color || DG_THEME.textSecondary
            : DG_THEME.textMuted,
        )
        .fit(text, W - PAD * 2);
    });
    for (let j = set.pieces.length; j < row.pieces.length; j++) {
      row.pieces[j]!.obj.setVisible(false);
    }
  }

  private showRow(row: Row, on: boolean): void {
    row.box.g.setVisible(on);
    row.name.obj.setVisible(on);
    row.progress.obj.setVisible(on);
    row.reward.obj.setVisible(on);
    row.track.g.setVisible(on);
    row.fill.g.setVisible(on && row.fill.w > 0);
    for (const piece of row.pieces) piece.obj.setVisible(on);
  }

  /** The row at `i`, built once (a set's row keeps its own labels). */
  private row(i: number): Row {
    const built = this.rows[i];
    if (built) return built;
    const kit = this.kit;
    const row: Row = {
      box: kit.box(X, TOP, W, 0, {
        fill: DG_THEME.bgPanel,
        stroke: DG_THEME.borderIron,
        radius: 10,
      }),
      name: kit.label(X + PAD, TOP + NAME_Y, "", {
        size: 14,
        bold: true,
      }),
      progress: kit.label(X + W - PAD, TOP + NAME_Y + 1, "", {
        size: 12,
        bold: true,
        color: DG_THEME.textSecondary,
        originX: 1,
      }),
      reward: kit.label(X + PAD, TOP + REWARD_Y, "", {
        size: 10,
        color: DG_THEME.textMuted,
      }),
      track: kit.box(X + PAD, TOP + BAR_Y, W - PAD * 2, BAR_H, {
        fill: DG_THEME.bgSlot,
        radius: 3,
      }),
      fill: kit.box(X + PAD, TOP + BAR_Y, 0, BAR_H, {
        fill: DG_THEME.borderSteel,
        radius: 3,
      }),
      pieces: [],
    };
    this.rows[i] = row;
    return row;
  }

  /** The piece label at `j` of a row, created on demand. */
  private piece(row: Row, j: number): CardLabel {
    const built = row.pieces[j];
    if (built) return built;
    const label = this.kit.label(X + PAD, TOP + PIECES_Y, "", {
      size: 10,
      color: DG_THEME.textMuted,
    });
    row.pieces[j] = label;
    return label;
  }
}
