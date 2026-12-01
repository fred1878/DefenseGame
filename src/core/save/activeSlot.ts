import { SAVE_SLOT_COUNT } from "./saveSlots";
import { activeSaveSlotStorageKey } from "./storageKeys";
import { readStored, removeStored, writeStoredRaw } from "./storageWrite";

/**
 * Slot the live run autosaves into, or null before the first autosave. A run
 * started from scratch claims the first empty slot in {@link saveProgress}.
 */
export function readActiveSaveSlot(): number | null {
  const raw = readStored(activeSaveSlotStorageKey());
  if (raw === null || !/^\d+$/.test(raw)) return null;
  const index = Number(raw);
  return index < SAVE_SLOT_COUNT ? index : null;
}

export function setActiveSaveSlot(index: number | null): void {
  if (index === null) removeStored(activeSaveSlotStorageKey());
  else writeStoredRaw(activeSaveSlotStorageKey(), String(index));
}
