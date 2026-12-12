import type { SaveGame } from "../core/save/saveTypes";
import type { SaveGear } from "./gearTypes";
import { ownedUniqueIds } from "./inventory";

/**
 * Record the uniques `after` carries that `before` did not, each with the night
 * it was first found. Returns `save` unchanged (same object) when nothing is
 * new, so callers can skip a write.
 *
 * Acquisition is a diff on purpose: `ownedUniqueIds` is the same set the
 * one-unique rule uses, so a unique cannot be found twice or missed when it
 * arrives inside a batch.
 */
export function noteUniqueDiscoveries(
  save: SaveGame,
  before: SaveGear,
  after: SaveGear,
  night: number,
): SaveGame {
  const firstNight =
    Number.isFinite(night) && night >= 1 ? Math.floor(night) : 1;
  const held = ownedUniqueIds(before);
  let next: Record<string, number> | null = null;
  for (const id of ownedUniqueIds(after)) {
    if (held.has(id) || save.discoveredUniques[id] !== undefined) continue;
    next ??= { ...save.discoveredUniques };
    next[id] = firstNight;
  }
  return next ? { ...save, discoveredUniques: next } : save;
}
