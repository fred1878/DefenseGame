import type { DayShopsConfig } from "../core/data/normalizeDayShops";

let current: DayShopsConfig | null = null;

/** Boot and tests install the validated `day_shops.json`. */
export function setDayShopsConfig(config: DayShopsConfig | null): void {
  current = config;
}

export function getDayShopsConfig(): DayShopsConfig {
  if (!current) {
    throw new Error("day shops config not loaded (call setDayShopsConfig)");
  }
  return current;
}
