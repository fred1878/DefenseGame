import {
  isNewerVersionSlot,
  type SaveSlotView,
} from "../../core/save/saveSlots";

export type SaveMenuConfirmKind =
  | "overwrite"
  | "overwriteNewer"
  | "load"
  | "delete"
  | "deleteActive";

export type SaveMenuState = {
  slots: SaveSlotView[];
  selected: number;
  confirm: SaveMenuConfirmKind | null;
  status: string;
  /** Slot the live run autosaves into (null before the first autosave). */
  activeSlot: number | null;
};

export type SaveMenuCommand =
  | { type: "select"; index: number }
  | { type: "requestSave" }
  | { type: "requestStartNew" }
  | { type: "requestLoad" }
  | { type: "requestDelete" }
  | { type: "confirm" }
  | { type: "cancel" };

export type SaveMenuEffect =
  | { type: "none" }
  | { type: "write"; index: number }
  | { type: "startNew"; index: number }
  | { type: "deleteActive"; index: number }
  | { type: "load"; index: number }
  | { type: "delete"; index: number };

export type SaveMenuStep = {
  state: SaveMenuState;
  effect: SaveMenuEffect;
};

export function createSaveMenuState(
  slots: SaveSlotView[],
  activeSlot: number | null = null,
): SaveMenuState {
  return {
    slots,
    // Open on the live run's own slot (the autosave), so it is the one selected.
    selected:
      activeSlot !== null && slots[activeSlot] !== undefined ? activeSlot : 0,
    confirm: null,
    status: "",
    activeSlot,
  };
}

export function selectedSlot(state: SaveMenuState): SaveSlotView | undefined {
  return state.slots[state.selected];
}

export function canSaveToSelected(state: SaveMenuState): boolean {
  return state.confirm === null && selectedSlot(state) !== undefined;
}

/** True when the selected slot holds no save at all, so a new one can start there. */
export function isBlankSlotSelected(state: SaveMenuState): boolean {
  const slot = selectedSlot(state);
  if (!slot) return false;
  return slot.empty && !isNewerVersionSlot(slot);
}

/** True when the slot is the one the live run autosaves into. */
export function isLiveSlot(state: SaveMenuState, index: number): boolean {
  return state.activeSlot === index;
}

export function canLoadSelected(state: SaveMenuState): boolean {
  const slot = selectedSlot(state);
  return state.confirm === null && slot !== undefined && !slot.empty;
}

/** Occupied slots and newer-version slots (so a stale newer save can be cleared). */
export function canDeleteSelected(state: SaveMenuState): boolean {
  const slot = selectedSlot(state);
  return (
    state.confirm === null &&
    slot !== undefined &&
    (!slot.empty || isNewerVersionSlot(slot))
  );
}

export function saveMenuPrompt(state: SaveMenuState): string {
  const slot = selectedSlot(state);
  const name = slot?.name ?? "this slot";
  if (state.confirm === "overwrite") return `Overwrite ${name}?`;
  if (state.confirm === "overwriteNewer") {
    return `${name} was saved by a newer version. Overwrite it anyway?`;
  }
  if (state.confirm === "load") {
    return `Load ${name}? Current game will be replaced.`;
  }
  if (state.confirm === "delete") return `Delete ${name}?`;
  if (state.confirm === "deleteActive") {
    return `Delete ${name}? This run restarts from the beginning.`;
  }
  return state.status;
}

function withStatus(state: SaveMenuState, status: string): SaveMenuState {
  return { ...state, confirm: null, status };
}

function unchanged(state: SaveMenuState): SaveMenuStep {
  return { state, effect: { type: "none" } };
}

function selectSlot(state: SaveMenuState, index: number): SaveMenuStep {
  if (!state.slots[index]) return unchanged(state);
  return {
    state: { ...state, selected: index, confirm: null, status: "" },
    effect: { type: "none" },
  };
}

function requestStartNew(state: SaveMenuState): SaveMenuStep {
  const slot = selectedSlot(state);
  if (!slot || !isBlankSlotSelected(state)) return unchanged(state);
  return { state, effect: { type: "startNew", index: slot.index } };
}

function requestSave(state: SaveMenuState): SaveMenuStep {
  const slot = selectedSlot(state);
  if (!slot || state.confirm !== null) return unchanged(state);
  if (isNewerVersionSlot(slot)) {
    return {
      state: { ...state, confirm: "overwriteNewer", status: "" },
      effect: { type: "none" },
    };
  }
  if (slot.empty) {
    return { state, effect: { type: "write", index: slot.index } };
  }
  return {
    state: { ...state, confirm: "overwrite", status: "" },
    effect: { type: "none" },
  };
}

function requestLoad(state: SaveMenuState): SaveMenuStep {
  const slot = selectedSlot(state);
  if (!slot || slot.empty || state.confirm !== null) return unchanged(state);
  return {
    state: { ...state, confirm: "load", status: "" },
    effect: { type: "none" },
  };
}

function requestDelete(state: SaveMenuState): SaveMenuStep {
  const slot = selectedSlot(state);
  if (!slot || !canDeleteSelected(state)) return unchanged(state);
  return {
    state: {
      ...state,
      confirm: slot.index === state.activeSlot ? "deleteActive" : "delete",
      status: "",
    },
    effect: { type: "none" },
  };
}

function confirmCommand(state: SaveMenuState): SaveMenuStep {
  const slot = selectedSlot(state);
  if (!slot || state.confirm === null) return unchanged(state);
  if (state.confirm === "overwrite" || state.confirm === "overwriteNewer") {
    return { state, effect: { type: "write", index: slot.index } };
  }
  if (state.confirm === "load") {
    return { state, effect: { type: "load", index: slot.index } };
  }
  if (state.confirm === "deleteActive") {
    return { state, effect: { type: "deleteActive", index: slot.index } };
  }
  return { state, effect: { type: "delete", index: slot.index } };
}

export function reduceSaveMenu(
  state: SaveMenuState,
  command: SaveMenuCommand,
): SaveMenuStep {
  switch (command.type) {
    case "select":
      return selectSlot(state, command.index);
    case "requestSave":
      return requestSave(state);
    case "requestStartNew":
      return requestStartNew(state);
    case "requestLoad":
      return requestLoad(state);
    case "requestDelete":
      return requestDelete(state);
    case "confirm":
      return confirmCommand(state);
    case "cancel":
      return {
        state: { ...state, confirm: null, status: "" },
        effect: { type: "none" },
      };
  }
}

/**
 * Record a slot write. A failed write leaves the listed slot exactly as it was
 * (an empty slot stays empty, an older timestamp is not replaced) and says so,
 * so the menu never claims "Saved" for a write the browser refused.
 */
export function applyWriteResult(
  state: SaveMenuState,
  slot: SaveSlotView,
  written: boolean,
  failureMessage = "Could not save.",
): SaveMenuState {
  if (!written) return withStatus(state, failureMessage);
  const slots = state.slots.map((s) => (s.index === slot.index ? slot : s));
  return withStatus(
    { ...state, slots, selected: slot.index, activeSlot: slot.index },
    `Saved ${slot.name}`,
  );
}

export function applyDeleteResult(
  state: SaveMenuState,
  index: number,
): SaveMenuState {
  const name = state.slots[index]?.name ?? saveMenuFallbackName(index);
  const slots = state.slots.map((s) =>
    s.index === index ? { index, name: s.name, empty: true as const } : s,
  );
  return withStatus({ ...state, slots, selected: index }, `Deleted ${name}`);
}

function saveMenuFallbackName(index: number): string {
  return `Slot ${index + 1}`;
}
