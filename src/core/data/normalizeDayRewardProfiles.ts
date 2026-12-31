import {
  ConfigLoadError,
  requirePositiveInt,
  requireRecord,
  requireString,
} from "./configValidation";
import type { DayReward } from "./normalizeDayActivities";
import {
  normalizeRewardLines,
  normalizeRows,
  requireNonEmptyArray,
} from "./normalizeDaytimeRows";

export const DAY_REWARD_PROFILES_FILE_BOOT_KEYS = ["profiles"] as const;
export const DAY_REWARD_PROFILE_ROW_BOOT_KEYS = ["id", "bands"] as const;
export const DAY_REWARD_PROFILE_BAND_BOOT_KEYS = [
  "nightMin",
  "nightMax",
  "rewards",
] as const;
export const DAY_REWARD_LINE_BOOT_KEYS = [
  "kind",
  "amountNightScale",
  "tableId",
  "uniqueId",
  "rolls",
  "shopId",
  "chance",
  "buffId",
  "durationNights",
  "requiresPermanent",
] as const;

export type DayRewardProfileBand = {
  nightMin: number;
  nightMax: number;
  rewards: DayReward[];
};

export type DayRewardProfileDef = {
  id: string;
  bands: DayRewardProfileBand[];
};

export type DayRewardProfilesConfig = {
  profiles: DayRewardProfileDef[];
};

function normalizeBand(raw: unknown, path: string): DayRewardProfileBand {
  const band = requireRecord(raw, path);
  const nightMin = requirePositiveInt(band.nightMin, `${path}.nightMin`);
  const nightMax = requirePositiveInt(band.nightMax, `${path}.nightMax`);
  if (nightMax < nightMin) {
    throw new ConfigLoadError(
      `nightMax must be >= nightMin at ${path}.nightMax`,
    );
  }
  return {
    nightMin,
    nightMax,
    rewards: normalizeRewardLines(band.rewards, `${path}.rewards`),
  };
}

function normalizeProfile(
  row: Record<string, unknown>,
  path: string,
): DayRewardProfileDef {
  const rawBands = requireNonEmptyArray(row.bands, `${path}.bands`);
  const bands = rawBands.map((entry, index) =>
    normalizeBand(entry, `${path}.bands[${index}]`),
  );
  return {
    id: requireString(row.id, `${path}.id`),
    bands,
  };
}

/** Validate `public/data/day_reward_profiles.json`. */
export function normalizeDayRewardProfiles(
  raw: unknown,
): DayRewardProfilesConfig {
  const root = requireRecord(raw, "day_reward_profiles");
  return {
    profiles: normalizeRows(
      root.profiles,
      "day_reward_profiles.profiles",
      normalizeProfile,
    ),
  };
}
