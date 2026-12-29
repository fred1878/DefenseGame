import type { DayRewardProfilesConfig } from "../core/data/normalizeDayRewardProfiles";

let current: DayRewardProfilesConfig | null = null;

/**
 * Boot (and tests) install the validated `day_reward_profiles.json` in
 * `loadTownBoot`. Same module-store pattern as the day activities config.
 */
export function setDayRewardProfilesConfig(
  config: DayRewardProfilesConfig | null,
): void {
  current = config;
}

export function getDayRewardProfilesConfig(): DayRewardProfilesConfig {
  if (!current) {
    throw new Error(
      "day reward profiles config not loaded (call setDayRewardProfilesConfig)",
    );
  }
  return current;
}

/** Profiles when boot has loaded them; empty catalog otherwise (tests). */
export function dayRewardProfilesOrEmpty(): DayRewardProfilesConfig {
  return current ?? { profiles: [] };
}
