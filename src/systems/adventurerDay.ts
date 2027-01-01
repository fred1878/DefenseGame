import dayActivitiesJson from "../../public/data/day_activities.json";
import questsJson from "../../public/data/quests.json";
import dayRewardProfilesJson from "../../public/data/day_reward_profiles.json";
import dayShopsJson from "../../public/data/day_shops.json";
import permanentsJson from "../../public/data/permanents.json";
import { setDayActivitiesConfig } from "../content/dayActivitiesConfig";
import { setQuestsConfig } from "../content/questsConfig";
import { normalizeQuests } from "../core/data/normalizeQuests";
import { setDayRewardProfilesConfig } from "../content/dayRewardProfilesConfig";
import { setDayShopsConfig } from "../content/dayShopsConfig";
import { normalizeDayActivities } from "../core/data/normalizeDayActivities";
import { normalizeDayRewardProfiles } from "../core/data/normalizeDayRewardProfiles";
import { normalizeDayShops } from "../core/data/normalizeDayShops";
import { normalizePermanents } from "../core/data/normalizePermanents";
import { setPermanentsConfig } from "../content/permanentsConfig";
import type { SaveGame } from "../core/save/saveTypes";
import * as dayRules from "./dayRules";

const TOWN_PICKS = [
  "scout_report",
  "fortify_inspector",
  "well_blessing",
  "yard_rush",
  "debt_road_patrol",
  "town_council",
  "memorial_rite",
  "gallows_oath",
  "wall_mourning",
  "night_watch_briefing",
] as const;

function ensureDayCatalogs(): void {
  setDayActivitiesConfig(normalizeDayActivities(dayActivitiesJson));
  setQuestsConfig(normalizeQuests(questsJson));
  setDayRewardProfilesConfig(normalizeDayRewardProfiles(dayRewardProfilesJson));
  setDayShopsConfig(normalizeDayShops(dayShopsJson));
  setPermanentsConfig(normalizePermanents(permanentsJson));
}

/**
 * Spend the current calendar day on cheap town activities. Adventures stay
 * out of this helper: the economy sim does not play encounter maps.
 */
export function playAdventurerDay(save: SaveGame): SaveGame {
  if (!save.day) return save;
  ensureDayCatalogs();
  let next = save;
  for (const id of TOWN_PICKS) {
    const check = dayRules.canStartActivity(next, id);
    if (!check.ok) continue;
    const committed = dayRules.commitActivity(next, id);
    next = committed.ok ? committed.save : next;
  }
  return next;
}
