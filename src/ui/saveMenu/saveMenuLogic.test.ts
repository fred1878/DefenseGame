import { describe, expect, it } from "vitest";
import type { SaveSlotView } from "../../core/save/saveSlots";
import {
  applyDeleteResult,
  applyWriteResult,
  canDeleteSelected,
  canLoadSelected,
  canSaveToSelected,
  createSaveMenuState,
  isBlankSlotSelected,
  isLiveSlot,
  reduceSaveMenu,
  saveMenuPrompt,
  selectedSlot,
} from "./saveMenuLogic";

const empty: SaveSlotView = { index: 0, name: "Slot 1", empty: true };
const filled: SaveSlotView = {
  index: 1,
  name: "Slot 2",
  empty: false,
  night: 3,
  gold: 120,
  savedAt: 1,
};
const slots: SaveSlotView[] = [
  empty,
  filled,
  { index: 2, name: "Slot 3", empty: true },
];

describe("saveMenuLogic", () => {
  it("starts on slot 1 with save enabled and load/delete disabled", () => {
    const state = createSaveMenuState(slots);
    expect(state.selected).toBe(0);
    expect(selectedSlot(state)).toEqual(empty);
    expect(canSaveToSelected(state)).toBe(true);
    expect(canLoadSelected(state)).toBe(false);
    expect(canDeleteSelected(state)).toBe(false);
    expect(saveMenuPrompt(state)).toBe("");
  });

  it("saves immediately into an empty slot", () => {
    const state = createSaveMenuState(slots);
    const result = reduceSaveMenu(state, { type: "requestSave" });
    expect(result.effect).toEqual({ type: "write", index: 0 });
    expect(result.state.confirm).toBeNull();
  });

  it("flags a blank slot so the menu can offer Start New Save", () => {
    expect(isBlankSlotSelected(createSaveMenuState(slots))).toBe(true);
    let state = reduceSaveMenu(createSaveMenuState(slots), {
      type: "select",
      index: 1,
    }).state;
    expect(isBlankSlotSelected(state)).toBe(false);
    state = reduceSaveMenu(state, { type: "select", index: 99 }).state;
    expect(state.selected).toBe(1);
    expect(isBlankSlotSelected(state)).toBe(false);
  });

  it("starts a fresh save in a blank slot", () => {
    const state = createSaveMenuState(slots);
    expect(reduceSaveMenu(state, { type: "requestStartNew" }).effect).toEqual({
      type: "startNew",
      index: 0,
    });
    let occupied = createSaveMenuState(slots);
    occupied = reduceSaveMenu(occupied, { type: "select", index: 1 }).state;
    expect(
      reduceSaveMenu(occupied, { type: "requestStartNew" }).effect.type,
    ).toBe("none");
  });

  it("opens with the live autosave slot selected", () => {
    expect(createSaveMenuState(slots, 1).selected).toBe(1);
    expect(selectedSlot(createSaveMenuState(slots, 1))).toEqual(filled);
    // No live slot yet, or one outside the list, falls back to the first slot.
    expect(createSaveMenuState(slots).selected).toBe(0);
    expect(createSaveMenuState(slots, 99).selected).toBe(0);
  });

  it("marks only the slot the run autosaves into as live", () => {
    const state = createSaveMenuState(slots, 1);
    expect(isLiveSlot(state, 1)).toBe(true);
    expect(isLiveSlot(state, 0)).toBe(false);
    expect(isLiveSlot(createSaveMenuState(slots), 0)).toBe(false);
  });

  it("asks before overwrite of an occupied slot, then writes", () => {
    let state = createSaveMenuState(slots);
    state = reduceSaveMenu(state, { type: "select", index: 1 }).state;
    expect(canLoadSelected(state)).toBe(true);
    const asked = reduceSaveMenu(state, { type: "requestSave" });
    expect(asked.effect.type).toBe("none");
    expect(asked.state.confirm).toBe("overwrite");
    expect(saveMenuPrompt(asked.state)).toBe("Overwrite Slot 2?");
    const confirmed = reduceSaveMenu(asked.state, { type: "confirm" });
    expect(confirmed.effect).toEqual({ type: "write", index: 1 });
  });

  it("asks to confirm load and delete, and cancel clears the prompt", () => {
    let state = createSaveMenuState(slots);
    state = reduceSaveMenu(state, { type: "select", index: 1 }).state;
    const load = reduceSaveMenu(state, { type: "requestLoad" });
    expect(load.state.confirm).toBe("load");
    expect(saveMenuPrompt(load.state)).toBe(
      "Load Slot 2? Current game will be replaced.",
    );
    const cancelled = reduceSaveMenu(load.state, { type: "cancel" });
    expect(cancelled.state.confirm).toBeNull();
    expect(saveMenuPrompt(cancelled.state)).toBe("");

    const del = reduceSaveMenu(state, { type: "requestDelete" });
    expect(del.state.confirm).toBe("delete");
    expect(saveMenuPrompt(del.state)).toBe("Delete Slot 2?");
    const confirmed = reduceSaveMenu(del.state, { type: "confirm" });
    expect(confirmed.effect).toEqual({ type: "delete", index: 1 });
  });

  it("ignores load and delete on an empty slot", () => {
    const state = createSaveMenuState(slots);
    expect(reduceSaveMenu(state, { type: "requestLoad" }).effect.type).toBe(
      "none",
    );
    expect(reduceSaveMenu(state, { type: "requestDelete" }).effect.type).toBe(
      "none",
    );
  });

  it("selecting another slot clears an open confirm", () => {
    let state = createSaveMenuState(slots);
    state = reduceSaveMenu(state, { type: "select", index: 1 }).state;
    state = reduceSaveMenu(state, { type: "requestDelete" }).state;
    const next = reduceSaveMenu(state, { type: "select", index: 0 });
    expect(next.state.selected).toBe(0);
    expect(next.state.confirm).toBeNull();
  });

  it("warns that deleting the active slot restarts the run", () => {
    let state = createSaveMenuState(slots, 1);
    state = reduceSaveMenu(state, { type: "select", index: 1 }).state;
    const asked = reduceSaveMenu(state, { type: "requestDelete" });
    expect(asked.state.confirm).toBe("deleteActive");
    expect(saveMenuPrompt(asked.state)).toBe(
      "Delete Slot 2? This run restarts from the beginning.",
    );
    expect(reduceSaveMenu(asked.state, { type: "confirm" }).effect).toEqual({
      type: "deleteActive",
      index: 1,
    });

    const other = reduceSaveMenu(createSaveMenuState(slots, 0), {
      type: "select",
      index: 1,
    }).state;
    expect(reduceSaveMenu(other, { type: "requestDelete" }).state.confirm).toBe(
      "delete",
    );
  });

  it("does not list a slot as saved when the write failed", () => {
    const state = createSaveMenuState(slots);
    const attempted: SaveSlotView = {
      index: 0,
      name: "Slot 1",
      empty: false,
      night: 7,
      gold: 50,
      savedAt: 9,
    };
    const next = applyWriteResult(
      state,
      attempted,
      false,
      "Progress not saved: storage is full.",
    );
    expect(next.slots[0]).toEqual(state.slots[0]);
    expect(next.status).toBe("Progress not saved: storage is full.");
  });

  it("falls back to a generic failure line without a reason", () => {
    const state = createSaveMenuState(slots);
    const next = applyWriteResult(state, slots[0]!, false);
    expect(next.status).toBe("Could not save.");
    expect(next.slots[0]).toEqual(state.slots[0]);
  });

  it("applies write and delete results to the listed slots", () => {
    let state = createSaveMenuState(slots);
    const written: SaveSlotView = {
      index: 0,
      name: "Slot 1",
      empty: false,
      night: 7,
      gold: 50,
      savedAt: 9,
    };
    state = applyWriteResult(state, written, true);
    expect(state.slots[0]).toEqual(written);
    expect(state.status).toBe("Saved Slot 1");
    state = applyDeleteResult(state, 0);
    expect(state.slots[0]?.empty).toBe(true);
    expect(state.status).toBe("Deleted Slot 1");
  });
});

describe("saveMenuLogic leftover branches", () => {
  it("falls back to a generic name when the selected slot is missing", () => {
    const state = {
      ...createSaveMenuState(slots),
      selected: 99,
      confirm: "load" as const,
    };
    expect(saveMenuPrompt(state)).toContain("this slot");
  });

  it("ignores select, save, and confirm when the slot or confirm is invalid", () => {
    const state = createSaveMenuState(slots);
    expect(
      reduceSaveMenu(state, { type: "select", index: 99 }).effect.type,
    ).toBe("none");
    const confirming = {
      ...state,
      selected: 1,
      confirm: "delete" as const,
    };
    expect(
      reduceSaveMenu(confirming, { type: "requestSave" }).effect.type,
    ).toBe("none");
    expect(reduceSaveMenu(state, { type: "confirm" }).effect.type).toBe("none");
  });

  it("uses a fallback slot name when deleting an unknown index", () => {
    const state = createSaveMenuState([]);
    const next = applyDeleteResult(state, 4);
    expect(next.status).toBe("Deleted Slot 5");
  });
});

describe("newer-version slots", () => {
  const newer = {
    index: 0,
    name: "Slot 1",
    empty: true as const,
    newerVersion: true as const,
  };

  it("asks before overwriting a slot saved by a newer version", () => {
    const state = createSaveMenuState([newer]);
    const asked = reduceSaveMenu(state, { type: "requestSave" });
    expect(asked.effect).toEqual({ type: "none" });
    expect(asked.state.confirm).toBe("overwriteNewer");
    expect(saveMenuPrompt(asked.state)).toBe(
      "Slot 1 was saved by a newer version. Overwrite it anyway?",
    );
    expect(reduceSaveMenu(asked.state, { type: "confirm" }).effect).toEqual({
      type: "write",
      index: 0,
    });
    expect(reduceSaveMenu(asked.state, { type: "cancel" }).state.confirm).toBe(
      null,
    );
  });

  it("cannot load a newer-version slot but can delete it", () => {
    const state = createSaveMenuState([newer]);
    expect(canLoadSelected(state)).toBe(false);
    expect(reduceSaveMenu(state, { type: "requestLoad" }).effect).toEqual({
      type: "none",
    });
    expect(canDeleteSelected(state)).toBe(true);
    expect(reduceSaveMenu(state, { type: "requestDelete" }).state.confirm).toBe(
      "delete",
    );
  });

  it("still writes an ordinary empty slot without asking", () => {
    const state = createSaveMenuState([
      { index: 0, name: "Slot 1", empty: true },
    ]);
    expect(isBlankSlotSelected(state)).toBe(true);
    expect(reduceSaveMenu(state, { type: "requestSave" }).effect).toEqual({
      type: "write",
      index: 0,
    });
    expect(canDeleteSelected(state)).toBe(false);
  });

  it("does not treat a newer-version slot as blank", () => {
    expect(isBlankSlotSelected(createSaveMenuState([newer]))).toBe(false);
  });
});
