/**
 * A card / night-drop row stat line: runs laid out left to right, the one that
 * runs out of room trimmed and ended with "…".
 */
import type Phaser from "phaser";
import type { StatPart } from "../gearPanelView";
import { type CardLabel, createCardLabel } from "../cardLabelAtlas";
import type { KitPaint } from "./kitTypes";

/**
 * A card / night-drop row stat line. Its runs are labels from the shared atlas
 * (canvas Texts where a scene cannot draw one), created on demand, so every
 * part of `itemKeyStatParts` gets laid out and nothing is dropped by a fixed
 * pool; the part that no longer fits keeps the start of itself that still reads
 * and ends the line with "…", so a cut line never looks like the whole item.
 */
export type StatLine = {
  /** Runs created so far (hidden ones included). */
  readonly runs: readonly CardLabel[];
  /** Hide every run (empty card slot / no item). */
  hide(): void;
  /** Place `parts` left to right from `x`, ending at `right`. */
  layout(
    parts: readonly StatPart[],
    x: number,
    y: number,
    right: number,
    baseColor: string,
  ): void;
};

/** How a card line separates its stats; a trailing one is hidden. */
const SEPARATOR = /^[\s·]+$/;

/**
 * The words of `full` the label still shows whole: a trim cuts the glyph run, so
 * the last word on screen is usually a fragment of the full one.
 */
function wholeWords(text: string, full: string): string[] {
  const shown = text.replace(/…$/, "").trimEnd().split(" ");
  const words = full.split(" ");
  let n = 0;
  while (n < shown.length && shown[n] === words[n]) n++;
  return words.slice(0, n);
}

/**
 * End the line on the stat it ran out of room for: its readable head, the value
 * and at least one whole word ("+10 Max…") but never half a word ("+10 Ma…"),
 * or a bare "…" when the room left cannot show even that — a fragment that
 * reads as nothing says less than the marker on its own.
 */
function endCut(
  runs: readonly CardLabel[],
  parts: readonly StatPart[],
  cursor: number,
  y: number,
): void {
  const t = runs[runs.length - 1]!;
  const part = parts[runs.length - 1]!;
  // No room left after the last stat: the marker follows it like a separator,
  // so it cannot be read as that stat going on.
  if (!t.obj.visible) {
    t.setText(" …").setVisible(true).setPosition(cursor, y);
    return;
  }
  const kept = wholeWords(t.text, part.text);
  if (kept.length > 1) {
    t.setText(`${kept.join(" ")}…`);
    return;
  }
  // A bare marker: take the separator's place, so the line reads "Armour …"
  // rather than "Armour · …" with a dot leading nowhere.
  const prev = runs[runs.length - 2];
  if (prev?.obj.visible && SEPARATOR.test(prev.text)) {
    prev.setVisible(false);
    t.setPosition(prev.obj.x, y);
  }
  t.setText("…");
}

/**
 * What a laid-out line does next: fill it further, finish, or mark a cut. A
 * hidden separator still has the stat it separates to come; a hidden stat is
 * the line's cut unless it was the last thing asked for.
 */
function lineStep(
  last: CardLabel | undefined,
  part: StatPart | undefined,
  more: boolean,
): "fill" | "end" | "cut" {
  // Nothing built yet: the first pass has to make a run to lay out.
  if (!last) return more ? "fill" : "end";
  if (!part) return "end";
  if (!last.obj.visible) {
    if (!SEPARATOR.test(part.text)) return "cut";
    return more ? "fill" : "end";
  }
  // Room ran out inside the stat when it does not show what it asked for.
  if (last.text !== part.text) return "cut";
  return more ? "fill" : "end";
}

/**
 * An empty stat line for one card or night-drop row. `after` is the last object
 * of the row it belongs to: runs are built on first layout, so each one is put
 * back behind whatever the panel built later instead of on top of it.
 */
export function statLine(
  kit: KitPaint,
  size = 12,
  after?: Phaser.GameObjects.GameObject,
): StatLine {
  const runs: CardLabel[] = [];
  return {
    runs,
    hide: () => {
      for (const t of runs) t.setVisible(false);
    },
    layout: (parts, x, y, right, baseColor) => {
      // Built with the text, colour and weight of the part it lays out: a
      // fresh label painted in place costs no extra canvas re-render.
      const grow = (): void => {
        const part = parts[runs.length]!;
        const t = createCardLabel(kit, x, y, part.text, {
          size,
          color: part.color ?? baseColor,
          ...(part.bold ? { bold: true } : {}),
        });
        if (after) {
          const prev = runs[runs.length - 1]?.obj ?? after;
          kit.root.moveTo(t.obj, kit.root.getIndex(prev) + 1);
        }
        runs.push(t);
      };
      // One run per part until the line is full. The part it ran out of room
      // for keeps as much of itself as still reads and ends the line, so a card
      // says it holds more stats instead of quietly leaving them off.
      for (;;) {
        const cursor = layoutRuns(runs, parts, x, y, right, baseColor);
        const step = lineStep(
          runs[runs.length - 1],
          parts[runs.length - 1],
          runs.length < parts.length,
        );
        if (step === "fill") {
          grow();
          continue;
        }
        if (step === "cut") endCut(runs, parts, cursor, y);
        return;
      }
    },
  };
}

/**
 * Lay a one-line stat entry (card / night-drop row) out left to right, trimming
 * the run that no longer fits and hiding the ones after it. Plain runs fall
 * back to `baseColor`; rolled runs keep their own colour and boldness. Returns
 * the right edge of the last run it showed.
 */
export function layoutRuns(
  runs: readonly CardLabel[],
  parts: readonly StatPart[],
  x: number,
  y: number,
  right: number,
  baseColor: string,
): number {
  let px = x;
  let cut = false;
  for (let i = 0; i < runs.length; i++) {
    const t = runs[i]!;
    const part = parts[i];
    if (!part || cut || px >= right) {
      t.setVisible(false);
      continue;
    }
    t.setPosition(px, y).setVisible(true);
    t.setColor(part.color ?? baseColor);
    t.setFontStyle(part.bold ? "bold" : "normal");
    t.fit(part.text, right - px);
    px += t.width();
    // A trimmed run ends in "…", so nothing after it can fit either.
    cut = t.text !== part.text;
  }
  // Nothing may dangle at the end of the line: a separator whose stat did not
  // fit, or one left in front of a bare "…" marker — a dot leading nowhere.
  let tail = -1;
  for (let i = runs.length - 1; i >= 0; i--) {
    if (runs[i]!.obj.visible) {
      tail = i;
      break;
    }
  }
  if (tail < 0) return px;
  const last = runs[tail]!;
  if (SEPARATOR.test(last.text)) {
    last.setVisible(false);
    return px;
  }
  const before = runs[tail - 1];
  if (last.text === "…" && before?.obj.visible && SEPARATOR.test(before.text)) {
    before.setVisible(false);
    last.setPosition(before.obj.x, y);
  }
  return px;
}
