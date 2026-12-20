import type { DayActivitiesConfig } from "../core/data/normalizeDayActivities";
import { gameplayRandom, type Rng } from "../core/rng";
import { applyAdventureResultDetailed } from "../core/save/GameState";
import type { AdventureResult, SaveGame } from "../core/save/saveTypes";
import { getDayActivitiesConfig } from "../content/dayActivitiesConfig";
import { getGearCatalog } from "../gear/gearCatalog";
import type { GearCatalog } from "../gear/gearTypes";
import { getLootConfig, type LootConfig } from "../gear/loot";
import { applyDayRewardsDetailed } from "./dayRewards";

/**
 * End of a committed adventure (single map or one route leg). Pure rules in
 * the night-end pattern: the scene emits an `AdventureResult`; this resolves
 * the save once. Triggered drops stay on a win or a loss; the activity reward
 * bundle and completion flag apply only when the run (final leg) is won.
 */
export type ResolveAdventureEndInput = {
  save: SaveGame;
  result: AdventureResult;
  cfg?: DayActivitiesConfig;
  catalog?: GearCatalog;
  loot?: LootConfig;
  rng?: Rng;
};

export type AdventureEndResolution = {
  result: AdventureResult;
  save: SaveGame;
  soldGold: number;
  soldCount: number;
};

export function resolveAdventureEndSave(
  input: ResolveAdventureEndInput,
): AdventureEndResolution {
  const cfg = input.cfg ?? getDayActivitiesConfig();
  const catalog = input.catalog ?? getGearCatalog();
  const loot = input.loot ?? getLootConfig();
  const rng = input.rng ?? gameplayRandom;
  const applied = applyAdventureResultDetailed(
    input.save,
    input.result,
    catalog,
    loot,
  );
  let save = applied.save;
  let soldGold = applied.soldGold;
  let soldCount = applied.soldCount;
  const def = cfg.activities.find(
    (activity) => activity.id === input.result.activityId,
  );
  const completed = input.result.won && input.result.nextRouteLeg === undefined;
  if (completed && def) {
    const flag = def.setsFlagOnComplete;
    if (flag && !save.flags.includes(flag)) {
      save = { ...save, flags: [...save.flags, flag] };
    }
    const rewarded = applyDayRewardsDetailed(save, def.rewards, {
      rng,
      catalog,
      loot,
      level: save.night,
    });
    save = rewarded.save;
    soldGold += rewarded.soldGold;
    soldCount += rewarded.soldCount;
  }
  return { result: input.result, save, soldGold, soldCount };
}
