import type { StructuresConfig } from "./structureTypes";

let current: StructuresConfig | null = null;

/** Boot (and tests/sim) install the validated `structures.json`. */
export function setStructuresConfig(config: StructuresConfig): void {
  current = config;
}

export function getStructuresConfig(): StructuresConfig {
  if (!current) {
    throw new Error("structures config not loaded (call setStructuresConfig)");
  }
  return current;
}

/** True once boot loaded `structures.json`; saves normalise without it. */
export function hasStructuresConfig(): boolean {
  return current !== null;
}
