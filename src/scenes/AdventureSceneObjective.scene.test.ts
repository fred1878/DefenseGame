import type Phaser from "phaser";
import { describe, expect, it, vi } from "vitest";
import { GAME } from "../config";
import type { AdventureMapDef } from "../core/data/normalizeAdventureMaps";
import { AdventureScene } from "./AdventureScene";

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

describe("AdventureScene objective line", () => {
  function render(current: AdventureMapDef, objective = "Clear groups") {
    const f = fakeLabel(true);
    const remaining = new Map([
      ["first", 1],
      ["second", 2],
      ["third", 3],
      ["other", 9],
      ["other-next", 8],
      ["alone", 4],
    ]);
    const expected = vi.fn(() => new Map(remaining));
    const scene = {
      boot: { map: current },
      store: { adventureMaps: { maps } },
      enemyCounts: null,
      countsStale: true,
      lastObjectiveText: null,
      objectiveText: f.phaser,
      lootText: { setText: vi.fn() },
      playerHpText: { setText: vi.fn() },
      stage: { playerHp: 10, playerHpMax: 10 },
      exitsHandle: { refresh: vi.fn() },
      encounter: {
        expectedEnemiesByMap: expected,
        nextStepHint: () => "",
        objectiveLabel: () => objective,
        lootLabel: () => "Loot: none",
      },
      currentEnemyCounts: undefined as unknown,
      syncEncounterView: undefined as unknown,
    };
    const proto = AdventureScene.prototype as unknown as {
      currentEnemyCounts(): Map<string, number>;
      syncEncounterView(): void;
    };
    scene.currentEnemyCounts = proto.currentEnemyCounts;
    proto.syncEncounterView.call(scene);
    return { f, expected, scene };
  }

  it("shows enemies on the current activity's chain only", () => {
    const { f, expected } = render(second);
    expect(f.state.text).toBe("Clear groups · first 1 left · third 3 left");
    expect(expected).toHaveBeenCalledWith(
      new Set(["second", "first", "third"]),
    );
  });

  it("shows no linked summary on a map without exits", () => {
    const { f } = render(alone);
    expect(f.state).toEqual({ text: "Clear groups", font: 16 });
  });

  it("fits an unusually long objective inside the screen margins", () => {
    const { f } = render(alone, "Very long objective ".repeat(20));
    expect(f.state.text.endsWith("…")).toBe(true);
    expect(f.label.width).toBeLessThanOrEqual(GAME.width - 64);
  });
});
