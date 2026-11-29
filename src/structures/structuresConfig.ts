import type { StructuresConfig } from "./structureTypes";

let current: StructuresConfig | null = null;

/**
 * Boot (and tests/sim) install the validated `structures.json`, in
 * `loadTownBoot` before any save is read. Same module-store pattern as the
 * gear catalog, loot, consumables and shops configs. Reading it before boot
 * is a bug and throws (there are no silent fallbacks).
 */
export function setStructuresConfig(config: StructuresConfig): void {
  current = config;
}

export function getStructuresConfig(): StructuresConfig {
  if (!current) {
    throw new Error("structures config not loaded (call setStructuresConfig)");
  }
  return current;
}
