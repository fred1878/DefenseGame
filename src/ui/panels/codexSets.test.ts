import type Phaser from "phaser";
import { describe, expect, it, vi } from "vitest";
import {
  asScene,
  fakeScene,
  type FakeGameObject,
  type FakeScene,
} from "../../test/fakeScene";
import type { CodexSetRow } from "../gearPanel/codexView";
import { DgKit } from "../gearPanel/dgPanelKit";
import { CodexSets } from "./codexSets";

/** Kit on a recording scene; labels fall back to canvas Texts, as in a test. */
function makeKit() {
  const scene = fakeScene();
  const root = fake(
    (
      scene.add as unknown as {
        container: (...args: unknown[]) => unknown;
      }
    ).container(0, 0),
  );
  const kit = new DgKit(
    asScene(scene),
    root as unknown as Phaser.GameObjects.Container,
  );
  return { scene, kit };
}

const fake = (go: unknown) => go as unknown as FakeGameObject;

/** A painted box face: `fillRoundedRect(x, y, w, h, radius)`. */
type Face = { x: number; y: number; w: number; h: number; visible: boolean };

/** The set rows' boxes, oldest first (each face is 508 wide; a bar is not). */
function rowBoxes(scene: FakeScene): Face[] {
  return scene
    .made("graphics")
    .map((g) => ({
      g,
      args: g.last("fillRoundedRect") as unknown as number[] | undefined,
    }))
    .filter((entry) => entry.args?.[2] === 508)
    .map((entry) => ({
      x: entry.args![0]!,
      y: entry.args![1]!,
      w: entry.args![2]!,
      h: entry.args![3]!,
      visible: entry.g.visible === true,
    }));
}

type Shown = { text: string; x: number; y: number; visible: boolean };

/** Every label with the string it shows and where it sits. */
function shownTexts(scene: FakeScene): Shown[] {
  return scene.made("text").map((t) => ({
    text:
      (t.last("setText")?.[0] as string | undefined) ?? String(t.args[2] ?? ""),
    x: t.x,
    y: t.y,
    visible: t.visible,
  }));
}

/** Draw calls and label writes so far: a skipped repaint adds none of either. */
function writes(scene: FakeScene) {
  return {
    faces: scene
      .made("graphics")
      .reduce((n, g) => n + g.callsTo("fillRoundedRect").length, 0),
    texts: scene
      .made("text")
      .reduce((n, t) => n + t.callsTo("setText").length, 0),
    objects: scene.created.length,
  };
}

/** One set row: `pieces` members, the first `found` of them found. */
function row(id: string, found: number, pieces: number): CodexSetRow {
  return {
    id,
    name: `Set ${id}`,
    found,
    total: pieces,
    complete: found === pieces,
    reward: 100 + pieces,
    claimed: false,
    pieces: Array.from({ length: pieces }, (_, i) => ({
      id: `${id}-${i}`,
      found: i < found,
      label: i < found ? `Piece ${i}` : "??? · Magic Ring",
      color: i < found ? "#93c5fd" : "",
      ownership: null,
      info: null,
    })),
  };
}

describe("CodexSets", () => {
  it("stacks one row per set with a gap and none overlapping", () => {
    const { scene, kit } = makeKit();
    new CodexSets(kit, { info: vi.fn() }).show([
      row("a", 2, 5),
      row("b", 1, 4),
      row("c", 0, 4),
      row("d", 4, 4),
    ]);
    const boxes = rowBoxes(scene);
    expect(boxes).toHaveLength(4);
    for (const [i, box] of boxes.entries()) {
      expect(box.x).toBe(16);
      expect(box.w).toBe(508);
      expect(box.h).toBeGreaterThan(0);
      expect(box.visible).toBe(true);
      // Every row starts below the one above it: 12 px of clear space.
      if (i > 0) expect(box.y).toBe(boxes[i - 1]!.y + boxes[i - 1]!.h + 12);
    }
    // The last row stops clear of the panel's bottom edge (1108).
    const last = boxes.at(-1)!;
    expect(last.y + last.h).toBeLessThanOrEqual(1088);

    // Each row's labels sit inside its own box, pieces included.
    const texts = shownTexts(scene);
    for (const [i, box] of boxes.entries()) {
      const name = texts.find((t) => t.text === `Set ${"abcd"[i]}`)!;
      expect(name.y).toBeGreaterThan(box.y);
      expect(name.y).toBeLessThan(box.y + box.h);
      const inside = texts.filter(
        (t) => t.visible && t.y > box.y && t.y < box.y + box.h,
      );
      expect(inside.length).toBeGreaterThanOrEqual(4);
      // One line per piece, each below the one before it.
      const pieces = inside.filter((t) => /^(Piece|\?\?\?)/.test(t.text));
      const ys = pieces.map((t) => t.y);
      expect(ys).toEqual([...ys].sort((a, b) => a - b));
      expect(new Set(ys).size).toBe(ys.length);
    }
  });

  it("hides the rows a shorter set list no longer draws", () => {
    const { scene, kit } = makeKit();
    const sets = new CodexSets(kit, { info: vi.fn() });
    sets.show([row("a", 2, 5), row("b", 1, 4), row("c", 0, 4), row("d", 4, 4)]);
    expect(rowBoxes(scene).filter((box) => box.visible)).toHaveLength(4);

    sets.show([row("a", 2, 5), row("b", 1, 4)]);
    const boxes = rowBoxes(scene);
    expect(boxes).toHaveLength(4);
    // The two rows that lost their set keep their labels but draw nothing.
    expect(boxes.map((box) => box.visible)).toEqual([true, true, false, false]);
    const texts = shownTexts(scene);
    for (const name of ["Set a", "Set b"]) {
      expect(texts.find((t) => t.text === name)!.visible).toBe(true);
    }
    for (const name of ["Set c", "Set d"]) {
      expect(texts.find((t) => t.text === name)!.visible).toBe(false);
    }
    // The live rows take the taller layout the two sets now allow.
    expect(boxes[0]!.h).toBe(210);
    expect(boxes[1]!.y).toBe(boxes[0]!.y + boxes[0]!.h + 12);
  });

  it("says paid only for a set this run has paid", () => {
    const { scene, kit } = makeKit();
    const paid = { ...row("a", 5, 5), claimed: true };
    // Every piece found, yet no claim recorded: the gold is due, not paid.
    const earned = { ...row("b", 4, 4), claimed: false };
    new CodexSets(kit, { info: vi.fn() }).show([paid, earned]);
    const texts = shownTexts(scene).map((t) => t.text);
    expect(texts).toContain("Reward 105g · paid");
    expect(texts).toContain("Reward 104g");
    expect(texts.filter((text) => text.includes("· paid"))).toHaveLength(1);
  });

  it("hides rows and skips work when already hidden", () => {
    const { scene, kit } = makeKit();
    const sets = new CodexSets(kit, { info: vi.fn() });
    sets.hide();
    expect(rowBoxes(scene)).toHaveLength(0);
    sets.show([row("a", 0, 3)]);
    expect(rowBoxes(scene).filter((box) => box.visible)).toHaveLength(1);
    const before = writes(scene);
    sets.hide();
    sets.hide();
    expect(writes(scene)).toEqual(before);
    expect(rowBoxes(scene).every((box) => !box.visible)).toBe(true);
  });

  it("hides the progress fill when no pieces are found yet", () => {
    const { scene, kit } = makeKit();
    new CodexSets(kit, { info: vi.fn() }).show([row("a", 0, 4)]);
    const fillBars = scene.made("graphics").filter((g) => {
      const w = (g.last("fillRoundedRect") as number[] | undefined)?.[2];
      return w !== undefined && w > 0 && w < 100;
    });
    expect(fillBars.every((g) => g.visible === false)).toBe(true);
    expect(shownTexts(scene).some((t) => t.text === "0/4")).toBe(true);
  });

  it("hides leftover piece labels when a set has fewer pieces", () => {
    const { kit } = makeKit();
    const sets = new CodexSets(kit, { info: vi.fn() });
    sets.show([row("a", 2, 5)]);
    sets.show([row("a", 2, 3)]);
    const rows = (
      sets as unknown as {
        rows: Array<{ pieces: Array<{ label: { obj: FakeGameObject } }> }>;
      }
    ).rows;
    expect(rows[0]!.pieces).toHaveLength(5);
    expect(rows[0]!.pieces.slice(0, 3).every((p) => p.label.obj.visible)).toBe(
      true,
    );
    expect(rows[0]!.pieces.slice(3).every((p) => !p.label.obj.visible)).toBe(
      true,
    );
  });

  it("draws nothing when the same sets are shown again", () => {
    const { scene, kit } = makeKit();
    const sets = new CodexSets(kit, { info: vi.fn() });
    sets.show([row("a", 2, 5), row("b", 1, 4)]);
    const before = writes(scene);

    // A fresh list with the same rows: the page is settled, so it repaints nothing.
    sets.show([row("a", 2, 5), row("b", 1, 4)]);
    expect(writes(scene)).toEqual(before);

    // One more find changes the page, and it draws again.
    sets.show([row("a", 3, 5), row("b", 1, 4)]);
    expect(writes(scene).faces).toBeGreaterThan(before.faces);
    expect(writes(scene).texts).toBeGreaterThan(before.texts);
  });

  it("names ownership on found pieces and opens their info card", () => {
    const { scene, kit } = makeKit();
    const info = vi.fn();
    const set = row("a", 2, 3);
    set.pieces[0] = {
      ...set.pieces[0]!,
      ownership: "worn",
      info: { title: "Piece 0" } as never,
    };
    set.pieces[1] = {
      ...set.pieces[1]!,
      ownership: "bag",
      info: { title: "Piece 1" } as never,
    };
    const sets = new CodexSets(kit, { info });
    sets.show([set]);
    const texts = shownTexts(scene).map((t) => t.text);
    expect(texts).toContain("Piece 0 · Worn");
    expect(texts).toContain("Piece 1 · In bag");
    // A missing piece has neither ownership text nor a tap target.
    expect(texts).toContain("??? · Magic Ring");
    const taps = sets.pieceTaps();
    expect(taps.map((entry) => [entry.setId, entry.id])).toEqual([
      ["a", "a-0"],
      ["a", "a-1"],
    ]);
    taps[0]!.tap.zone.emit("pointerup");
    expect(info).toHaveBeenCalledWith({ title: "Piece 0" });

    // Ownership is part of the paint key: a move repaints the row.
    const moved = {
      ...set,
      pieces: set.pieces.map((piece) => ({
        ...piece,
        ownership: piece.found ? ("gone" as const) : null,
      })),
    };
    sets.show([moved]);
    expect(shownTexts(scene).map((t) => t.text)).toContain(
      "Piece 0 · Not owned",
    );

    // Hiding the rows drops their piece taps.
    sets.hide();
    expect(sets.pieceTaps()).toEqual([]);
  });
});
