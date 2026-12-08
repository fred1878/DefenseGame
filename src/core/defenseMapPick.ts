/**
 * The defense map the next Endless / Wave Planner run starts on, chosen on the
 * setup panels. Kept in the registry (not the save) like the layout pick: it is
 * a debug-mode setting, defaults to the campaign map and resets when it dangles.
 */
export const DEFENSE_MAP_PICK_KEY = "defenseMapPick";

type MapIdList = readonly string[];

/** The pick, or the campaign map when none is set or the picked map is gone. */
export function readMapPick(
  registry: Phaser.Data.DataManager,
  mapIds: MapIdList,
  fallbackId: string,
): string {
  const raw = registry.get(DEFENSE_MAP_PICK_KEY);
  const id = typeof raw === "string" ? raw.trim() : "";
  if (mapIds.includes(id)) return id;
  return mapIds.includes(fallbackId) ? fallbackId : (mapIds[0] ?? "");
}

export function setMapPick(
  registry: Phaser.Data.DataManager,
  mapId: string,
): void {
  registry.set(DEFENSE_MAP_PICK_KEY, mapId);
}

/** Cycle through every map in file order, wrapping back to the first. */
export function nextMapPick(mapIds: MapIdList, current: string): string {
  if (mapIds.length === 0) return "";
  const i = mapIds.indexOf(current);
  return mapIds[(i + 1) % mapIds.length]!;
}

/** Button text for a pick ("night-crossroads" reads as "Night crossroads"). */
export function mapPickLabel(mapId: string, maxChars = 18): string {
  const words = mapId.replace(/[-_]+/g, " ").trim();
  const name = words ? words.charAt(0).toUpperCase() + words.slice(1) : "";
  if (!name) return "Map:";
  const cut = name.length > maxChars ? `${name.slice(0, maxChars - 1)}…` : name;
  return `Map: ${cut}`;
}
