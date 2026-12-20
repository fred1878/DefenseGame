import type { DayActivitiesConfig } from "../core/data/normalizeDayActivities";

let current: DayActivitiesConfig | null = null;

/**
 * Boot (and tests) install the validated `day_activities.json` in
 * `loadTownBoot`. Same module-store pattern as the structures config.
 */
export function setDayActivitiesConfig(
  config: DayActivitiesConfig | null,
): void {
  current = config;
}

export function getDayActivitiesConfig(): DayActivitiesConfig {
  if (!current) {
    throw new Error(
      "day activities config not loaded (call setDayActivitiesConfig)",
    );
  }
  return current;
}
