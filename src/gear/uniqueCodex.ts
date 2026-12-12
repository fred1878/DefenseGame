import type { SaveGame } from "../core/save/saveTypes";

/** Clamp a night to a positive whole number; a bad value counts as night 1. */
function firstNight(night: number): number {
  return Number.isFinite(night) && night >= 1 ? Math.floor(night) : 1;
}

/**
 * Record one unique at the night it was found. Returns `save` unchanged (same
 * object) when the id is already known, so a repeat cannot overwrite the first
 * night and a caller can skip a write.
 *
 * Callers pass the id of the unique that entered the save (a drop, a sold
 * full-bag drop, a purchase); the save never writes the field directly.
 */
export function recordUniqueDiscovery(
  save: SaveGame,
  uniqueId: string,
  night: number,
): SaveGame {
  if (save.discoveredUniques[uniqueId] !== undefined) return save;
  return {
    ...save,
    discoveredUniques: {
      ...save.discoveredUniques,
      [uniqueId]: firstNight(night),
    },
  };
}
