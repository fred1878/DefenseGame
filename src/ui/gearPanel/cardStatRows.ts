/**
 * A card's stat facts, packed over up to three rows of its slip.
 */
import type Phaser from "phaser";
import { type CardLabel, createCardLabel } from "./cardLabelAtlas";
import { SEPARATOR } from "./cardGeometry";
import { type DgKit, layoutRuns } from "./dgPanelKit";
import type { StatPart } from "./gearPanelView";

/** A stat row's labels, laid out by `layoutRuns` (one pool, up to `rows`). */
type StatRows = {
  hide(): void;
  /**
   * Place `parts` from (x, y) over at most `rows` rows (`pitch` apart),
   * wrapping at a separator when one runs out.
   */
  layout(
    parts: readonly StatPart[],
    x: number,
    y: number,
    right: number,
    base: string,
    rows?: number,
  ): void;
};

/**
 * Index of the first stat the first row could not show whole — the fact the
 * next row has to start with, or -1 when the whole line fits.
 */
function firstCut(
  runs: readonly CardLabel[],
  parts: readonly { text: string }[],
): number {
  for (let i = 0; i < runs.length; i++) {
    if (!runs[i]!.obj.visible) return i;
    if (runs[i]!.text !== parts[i]!.text) return i;
  }
  return -1;
}

/**
 * A card's stat facts across up to `rows` rows. The facts pack left to right
 * and a row breaks at a separator: a weapon's damage, timing and affixes share
 * one row, and a magic piece with four affixes spills the rest onto the next
 * instead of stacking every fact on a line of its own. A slip with no tag row
 * takes a third (the mockup's six rows left one spare).
 */
export function statRows(
  kit: DgKit,
  size: number,
  pitch: number,
  after: Phaser.GameObjects.GameObject,
): StatRows {
  const runs: CardLabel[] = [];
  /** A run is built with the text and colour of the fact it lays out. */
  const grow = (part: StatPart, base: string): void => {
    const t = createCardLabel(kit, 0, 0, part.text, {
      size,
      color: part.color ?? base,
      ...(part.bold ? { bold: true } : {}),
    });
    const prev = runs[runs.length - 1]?.obj ?? after;
    kit.root.moveTo(t.obj, kit.root.getIndex(prev) + 1);
    runs.push(t);
  };
  return {
    hide: () => {
      for (const t of runs) t.setVisible(false);
    },
    layout: (parts, x, y, right, base, rows = 2) => {
      if (parts.length === 0) return;
      while (runs.length < parts.length) grow(parts[runs.length]!, base);
      let start = 0;
      for (let row = 0; row < rows; row++) {
        const left = parts.slice(start);
        layoutRuns(runs.slice(start), left, x, y + row * pitch, right, base);
        if (row === rows - 1 || left.length === 0) return;
        // The fact that overflowed this row starts the next one — never the
        // separator it broke on, which would open a row with a lone dot.
        let cut = firstCut(runs.slice(start), left);
        while (
          cut > 0 &&
          cut < left.length &&
          SEPARATOR.test(left[cut]!.text)
        ) {
          cut++;
        }
        if (cut <= 0 || cut >= left.length) return;
        // The row keeps only what it shows: its last run must not stay
        // trimmed now that the rest of the facts moved down.
        layoutRuns(
          runs.slice(start),
          left.slice(0, cut),
          x,
          y + row * pitch,
          right,
          base,
        );
        start += cut;
      }
    },
  };
}
