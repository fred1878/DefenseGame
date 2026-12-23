import type { PermanentsConfig } from "../core/data/normalizePermanents";

let current: PermanentsConfig | null = null;

/**
 * Boot (and tests) install the validated `permanents.json`. Same module-store
 * pattern as the other config stores.
 */
export function setPermanentsConfig(config: PermanentsConfig | null): void {
  current = config;
}

export function getPermanentsConfig(): PermanentsConfig {
  if (!current) {
    throw new Error("permanents config not loaded (call setPermanentsConfig)");
  }
  return current;
}
