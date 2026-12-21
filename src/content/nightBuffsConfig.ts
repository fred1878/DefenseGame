import type { NightBuffsConfig } from "../core/data/normalizeNightBuffs";

let current: NightBuffsConfig | null = null;

/**
 * Boot (and tests) install the validated `night_buffs.json`. Same module-store
 * pattern as the other config stores.
 */
export function setNightBuffsConfig(config: NightBuffsConfig | null): void {
  current = config;
}

export function getNightBuffsConfig(): NightBuffsConfig {
  if (!current) {
    throw new Error("night buffs config not loaded (call setNightBuffsConfig)");
  }
  return current;
}
