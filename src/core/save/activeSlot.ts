import { SAVE_SLOT_COUNT } from "./saveSlots";
import { activeSaveSlotStorageKey } from "./storageKeys";

/**
 * Slot the live run autosaves into, or null before the first autosave. A run
 * started from scratch claims the first empty slot in {@link saveProgress}.
 */
export function readActiveSaveSlot(): number | null {
  if (typeof localStorage === "undefined") return null;
  const raw = localStorage.getItem(activeSaveSlotStorageKey());
  if (raw === null || !/^\d+$/.test(raw)) return null;
  const index = Number(raw);
  return index < SAVE_SLOT_COUNT ? index : null;
}

export function setActiveSaveSlot(index: number | null): void {
  if (typeof localStorage === "undefined") return;
  if (index === null) localStorage.removeItem(activeSaveSlotStorageKey());
  else localStorage.setItem(activeSaveSlotStorageKey(), String(index));
}
