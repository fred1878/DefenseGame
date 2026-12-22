import { requireRecord, requireString } from "./configValidation";
import { normalizeRows, normalizeStringList } from "./normalizeDaytimeRows";

export const ADVENTURE_MAPS_FILE_BOOT_KEYS = ["maps"] as const;
export const ADVENTURE_MAP_ROW_BOOT_KEYS = [
  "id",
  "locationLabel",
  "spawnZones",
] as const;

export type AdventureMapDef = {
  id: string;
  locationLabel: string;
  spawnZones: string[];
};

export type AdventureMapsConfig = {
  maps: AdventureMapDef[];
};

function normalizeMap(
  row: Record<string, unknown>,
  path: string,
): AdventureMapDef {
  return {
    id: requireString(row.id, `${path}.id`),
    locationLabel: requireString(row.locationLabel, `${path}.locationLabel`),
    spawnZones: normalizeStringList(row.spawnZones, `${path}.spawnZones`),
  };
}

/** Validate `public/data/adventure-maps.json`. */
export function normalizeAdventureMaps(raw: unknown): AdventureMapsConfig {
  const root = requireRecord(raw, "adventure_maps");
  return {
    maps: normalizeRows(root.maps, "adventure_maps.maps", normalizeMap),
  };
}
