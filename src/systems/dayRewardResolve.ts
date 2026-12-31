import type {
  DayActivityDef,
  DayReward,
} from "../core/data/normalizeDayActivities";
import type { DayRewardProfilesConfig } from "../core/data/normalizeDayRewardProfiles";
import { dayRewardProfilesOrEmpty } from "../content/dayRewardProfilesConfig";

/**
 * Success rewards for one activity on `night`. A matching `rewardsProfile`
 * band replaces reward kinds the band authors; activity lines of other kinds
 * stay, so a delve still grants its permanents and shop unlock. Missing
 * profiles or bands fall back to the activity `rewards` array.
 */
export function resolveActivityRewards(
  def: DayActivityDef,
  night: number,
  profiles: DayRewardProfilesConfig = dayRewardProfilesOrEmpty(),
): DayReward[] {
  if (!def.rewardsProfile) return def.rewards;
  const profile = profiles.profiles.find(
    (row) => row.id === def.rewardsProfile,
  );
  const band = profile?.bands.find(
    (row) => night >= row.nightMin && night <= row.nightMax,
  );
  if (!band) return def.rewards;
  const bandRewards = band.rewards.filter((reward) => {
    if (reward.kind !== "permanentUpgrade") return true;
    return typeof reward.upgradeId === "string" && reward.upgradeId.length > 0;
  });
  const kinds = new Set(bandRewards.map((reward) => reward.kind));
  const extras = def.rewards.filter((reward) => !kinds.has(reward.kind));
  return [...bandRewards, ...extras];
}
