import { describe, expect, it } from "vitest";
import { createNewSave } from "./save/GameState";
import type { SaveGame } from "./save/saveTypes";
import {
  DEFENSE_LAYOUT_PICK_KEY,
  layoutPickLabel,
  nextLayoutPick,
  readLayoutPick,
  setLayoutPick,
} from "./defenseLayoutPick";

function saveWith(names: string[]): SaveGame {
  const save = createNewSave();
  return {
    ...save,
    defense: {
      ...save.defense,
      layouts: names.map((name, i) => ({
        id: `l${i + 1}`,
        name,
        structures: [],
      })),
    },
  };
}

function fakeRegistry() {
  const store = new Map<string, unknown>();
  return {
    get: (k: string) => store.get(k),
    set: (k: string, v: unknown) => store.set(k, v),
  } as unknown as Phaser.Data.DataManager;
}

describe("layout pick", () => {
  it("defaults to the base layout and forgets a deleted saved layout", () => {
    const reg = fakeRegistry();
    const save = saveWith(["A", "B"]);
    expect(readLayoutPick(reg, save)).toEqual({ kind: "base" });
    setLayoutPick(reg, { kind: "saved", id: "l2" });
    expect(readLayoutPick(reg, save)).toEqual({ kind: "saved", id: "l2" });
    expect(readLayoutPick(reg, saveWith(["A"]))).toEqual({ kind: "base" });
    expect(readLayoutPick(reg, undefined)).toEqual({ kind: "base" });
    expect(reg.get(DEFENSE_LAYOUT_PICK_KEY)).toEqual({
      kind: "saved",
      id: "l2",
    });
  });

  it("cycles Current → A → B → Current, and stays on Current with no layouts", () => {
    const save = saveWith(["A", "B"]);
    let ref = nextLayoutPick(save, { kind: "base" });
    expect(ref).toEqual({ kind: "saved", id: "l1" });
    ref = nextLayoutPick(save, ref);
    expect(ref).toEqual({ kind: "saved", id: "l2" });
    expect(nextLayoutPick(save, ref)).toEqual({ kind: "base" });
    expect(nextLayoutPick(saveWith([]), { kind: "base" })).toEqual({
      kind: "base",
    });
    expect(nextLayoutPick(save, { kind: "saved", id: "gone" })).toEqual({
      kind: "saved",
      id: "l1",
    });
  });

  it("labels the pick and truncates long names", () => {
    const save = saveWith(["A very long layout name"]);
    expect(layoutPickLabel(save, { kind: "base" })).toBe("Layout: Current");
    expect(layoutPickLabel(save, { kind: "saved", id: "l1" }, 10)).toBe(
      "Layout: A very lo…",
    );
  });
});
