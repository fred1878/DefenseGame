import { readActiveSaveSlot, setActiveSaveSlot } from "./activeSlot";
import { persistSave } from "./saveRepository";
import {
  isNewerVersionSlot,
  listSaveSlots,
  slotHasNewerVersion,
  writeSaveSlot,
} from "./saveSlots";
import type { SaveGame } from "./saveTypes";

/**
 * Write the live run to the autosave and to the slot it belongs to, so the save
 * menu always shows the game being played. A run without a slot (fresh install,
 * or a save from before slots mirrored the run) claims the first empty slot;
 * with every slot taken it stays in the autosave only. Returns false when the
 * browser refused the autosave write (the HUD shows `saveHealth`).
 */
export function saveProgress(save: SaveGame): boolean {
  const saved = persistSave(save);
  const index = autosaveSlotIndex();
  if (index === null) return saved;
  const slotSaved = writeSaveSlot(index, save).written;
  return saved && slotSaved;
}

function autosaveSlotIndex(): number | null {
  const active = readActiveSaveSlot();
  if (active !== null) {
    // Keep a save from a newer build intact; the menu warns before overwriting.
    return slotHasNewerVersion(active) ? null : active;
  }
  const free = listSaveSlots().find(
    (slot) => slot.empty && !isNewerVersionSlot(slot),
  );
  if (!free) return null;
  setActiveSaveSlot(free.index);
  return free.index;
}
