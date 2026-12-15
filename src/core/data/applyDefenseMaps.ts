import {
  normalizeDefenseMaps,
  resolveDefenseMap,
  type DefenseMapsFileInput,
  type DefenseMapsRegistry,
} from "./normalizeDefenseMaps";
import { applyDefenseMapLayout } from "../../config/defense";

/** Load map registry from JSON and apply a map layout (default unless `mapId` is given). */
export function applyDefenseMaps(
  raw: DefenseMapsFileInput | null | undefined,
  mapId?: string,
): void {
  const registry = normalizeDefenseMaps(raw);
  const map = resolveDefenseMap(registry, mapId);
  applyDefenseMapLayout(map.field, map.obstacles, map.art, map.gameplay);
}

/** Re-apply one already-normalized map (Endless / Wave Planner map picks). */
export function applyDefenseMapById(
  registry: DefenseMapsRegistry,
  mapId: string,
): void {
  const map = resolveDefenseMap(registry, mapId);
  applyDefenseMapLayout(map.field, map.obstacles, map.art, map.gameplay);
}
