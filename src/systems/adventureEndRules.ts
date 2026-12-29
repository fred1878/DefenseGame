import type { DayActivitiesConfig } from "../core/data/normalizeDayActivities";
import type { QuestsConfig } from "../core/data/normalizeQuests";
import { gameplayRandom, type Rng } from "../core/rng";
import { applyAdventureResultDetailed } from "../core/save/GameState";
import type { AdventureResult, SaveGame } from "../core/save/saveTypes";
import { getDayActivitiesConfig } from "../content/dayActivitiesConfig";
import { getGearCatalog } from "../gear/gearCatalog";
import type { GearCatalog } from "../gear/gearTypes";
import { getLootConfig, type LootConfig } from "../gear/loot";
import { applyDayRewardsDetailed } from "./dayRewards";
import { resolveActivityRewards } from "./dayRewardResolve";
import { unlockedPermanentLine } from "./permanents";
import { advanceActivityQuests, EMPTY_QUESTS } from "./questRules";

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
  quests?: QuestsConfig;
  catalog?: GearCatalog;
  loot?: LootConfig;
  rng?: Rng;
};

export type AdventureEndResolution = {
  result: AdventureResult;
  save: SaveGame;
  soldGold: number;
  soldCount: number;
  /** Short "Permanent unlocked" line, or empty when the run granted none. */
  unlockedLine: string;
  /** Haul summary for the Town status line. */
  haulLine: string;
};

export function resolveAdventureEndSave(
  input: ResolveAdventureEndInput,
): AdventureEndResolution {
  const cfg = input.cfg ?? getDayActivitiesConfig();
  const quests = input.quests ?? EMPTY_QUESTS;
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
  let unlockedLine = "";
  const completed = input.result.won && input.result.nextRouteLeg === undefined;
  if (completed && def) {
    const flag = def.setsFlagOnComplete;
    if (flag && !save.flags.includes(flag)) {
      save = { ...save, flags: [...save.flags, flag] };
    }
    const beforeRewards = save;
    const rewards = resolveActivityRewards(def, save.night);
    const rewarded = applyDayRewardsDetailed(save, rewards, {
      rng,
      catalog,
      loot,
      level: save.night,
    });
    unlockedLine = unlockedPermanentLine(beforeRewards, rewarded.save);
    save = advanceActivityQuests(
      rewarded.save,
      input.result.activityId,
      quests,
    );
    soldGold += rewarded.soldGold;
    soldCount += rewarded.soldCount;
  }
  // Drops are applied before the reward bundle, so the haul starts from the
  // save that entered this resolution and counts every overflow sale.
  const haulLine = adventureHaulLine(input.save, save, soldCount);
  return {
    result: input.result,
    save,
    soldGold,
    soldCount,
    unlockedLine,
    haulLine,
  };
}

function adventureHaulLine(
  before: SaveGame,
  after: SaveGame,
  soldCount: number,
): string {
  const parts: string[] = [];
  const gold = after.gold - before.gold;
  if (gold > 0) parts.push(`+${gold}g`);
  const bag = after.gear.items.length - before.gear.items.length;
  if (bag > 0) parts.push(`${bag} item${bag === 1 ? "" : "s"}`);
  if (soldCount > 0) parts.push(`${soldCount} sold`);
  const beforeMats = before.materials ?? {};
  const afterMats = after.materials ?? {};
  for (const [id, qty] of Object.entries(afterMats)) {
    const gained = qty - (beforeMats[id] ?? 0);
    if (gained > 0) parts.push(`${id} ×${gained}`);
  }
  if (parts.length === 0) return "";
  return `Haul: ${parts.join(" · ")}`;
}
