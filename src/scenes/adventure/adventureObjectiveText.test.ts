import type Phaser from "phaser";
import { describe, expect, it } from "vitest";
import type { AdventureMapDef } from "../../core/data/normalizeAdventureMaps";
import {
  countsForLinkedMaps,
  linkedMapChain,
  linkedMapRemainingSummary,
} from "./adventureMapTransitions";
import { setAdventureObjectiveText } from "./adventureObjectiveText";

function map(id: string, ...to: string[]): AdventureMapDef {
  return {
    id,
    locationLabel: id,
    spawnZones: [],
    exits: to.map((toMap) => ({ x: 0.5, y: 0.5, w: 0.1, h: 0.1, toMap })),
  };
}

const first = map("first", "second");
const second = map("second", "first", "third", "third");
const third = map("third", "second");
const other = map("other", "other-next");
const otherNext = map("other-next", "other");
const alone: AdventureMapDef = {
  id: "alone",
  locationLabel: "alone",
  spawnZones: [],
};
const maps = [other, first, otherNext, second, third, alone];

function fakeLabel(canvas = false, extra = 0) {
  const state = { text: "", font: 16 };
  const widthOf = (text: string) => text.length * state.font * 0.5 + extra;
  const label = {
    get text() {
      return state.text;
    },
    get width() {
      return widthOf(state.text);
    },
    style: {
      fontFamily: canvas ? "Fixture Font" : "",
      fontStyle: "",
      get fontSize() {
        return `${state.font}px`;
      },
    },
    context: canvas
      ? {
          font: "",
          measureText(text: string) {
            return { width: widthOf(text) - extra };
          },
        }
      : null,
    padding: { left: extra, right: 0 },
    setText(text: string) {
      state.text = text;
      return label;
    },
    setFontSize(font: number) {
      state.font = font;
      return label;
    },
  };
  return { label, state, phaser: label as unknown as Phaser.GameObjects.Text };
}

describe("linked map chains", () => {
  it("includes only the current chain, nearest maps first, without looping", () => {
    const chain = linkedMapChain(first, maps);
    expect([...chain]).toEqual(["first", "second", "third"]);
    const all = new Map([
      ["other", 9],
      ["third", 3],
      ["second", 2],
      ["first", 1],
      ["other-next", 8],
    ]);
    const counts = countsForLinkedMaps(chain, all);
    expect([...counts]).toEqual([
      ["first", 1],
      ["second", 2],
      ["third", 3],
    ]);
    expect(linkedMapRemainingSummary("first", counts, (id) => id)).toBe(
      "second 2 left · third 3 left",
    );
  });

  it("has no linked maps for an isolated map and keeps exits to missing maps", () => {
    expect([...linkedMapChain(alone, maps)]).toEqual(["alone"]);
    expect([...linkedMapChain(map("start", "missing"), [])]).toEqual([
      "start",
      "missing",
    ]);
  });
});

describe("objective text fitting", () => {
  it("keeps short text at its normal size and restores it after a long line", () => {
    const f = fakeLabel(true);
    setAdventureObjectiveText(f.phaser, "A somewhat longer objective", 100, 16);
    expect(f.state.font).toBeLessThan(16);
    setAdventureObjectiveText(f.phaser, "Short", 100, 16);
    expect(f.state).toEqual({ text: "Short", font: 16 });
  });

  it("shrinks moderately long text without cutting it", () => {
    const f = fakeLabel(true);
    const text = "x".repeat(20);
    setAdventureObjectiveText(f.phaser, text, 130, 16);
    expect(f.state).toEqual({ text, font: 13 });
    expect(f.label.width).toBeLessThanOrEqual(130);
  });

  it("shrinks further when padding keeps the proportional size too wide", () => {
    const f = fakeLabel(true, 40);
    const text = "x".repeat(20);
    setAdventureObjectiveText(f.phaser, text, 150, 16);
    expect(f.state).toEqual({ text, font: 11 });
    expect(f.label.width).toBeLessThanOrEqual(150);
  });

  it.each([true, false])(
    "truncates very long text with an ellipsis (canvas measurement: %s)",
    (canvas) => {
      const f = fakeLabel(canvas);
      const text = `Defeat all groups · ${"Fixture map 2 left · ".repeat(10)}`;
      setAdventureObjectiveText(f.phaser, text, 300, 13);
      expect(f.state.font).toBe(11);
      expect(f.state.text.endsWith("…")).toBe(true);
      expect(text.startsWith(f.state.text.slice(0, -1))).toBe(true);
      expect(f.label.width).toBeLessThanOrEqual(300);
    },
  );
});
