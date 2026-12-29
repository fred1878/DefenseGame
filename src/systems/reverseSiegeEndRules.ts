import type { DayActivitiesConfig } from "../core/data/normalizeDayActivities";
import type { QuestsConfig } from "../core/data/normalizeQuests";
import { gameplayRandom, type Rng } from "../core/rng";
import type { SaveGame } from "../core/save/saveTypes";
import { getDayActivitiesConfig } from "../content/dayActivitiesConfig";
import { destroyFragileOnDeath } from "../gear/deathEffects";
import { getGearCatalog } from "../gear/gearCatalog";
import type { GearCatalog } from "../gear/gearTypes";
import { getLootConfig, type LootConfig } from "../gear/loot";
import type { CampaignNightLossReason } from "./nightEndMessaging";
import { applyDayRewardsDetailed } from "./dayRewards";
import { unlockedPermanentLine } from "./permanents";
import { advanceActivityQuests, EMPTY_QUESTS } from "./questRules";
import { survivedPlayerHp } from "./nightEndRules";

export type ResolveReverseSiegeEndInput = {
  save: SaveGame;
  activityId: string;
  won: boolean;
  playerHp: number;
  quit?: boolean;
  lossReason?: CampaignNightLossReason;
  cfg?: DayActivitiesConfig;
  quests?: QuestsConfig;
  catalog?: GearCatalog;
  loot?: LootConfig;
  rng?: Rng;
};

export type ReverseSiegeEndResolution = {
  save: SaveGame;
  soldGold: number;
  soldCount: number;
  unlockedLine: string;
  headline: string;
};

/** Daytime reverse siege: clear activeRun, carry HP, pay activity rewards on a win. */
export function resolveReverseSiegeEndSave(
  input: ResolveReverseSiegeEndInput,
): ReverseSiegeEndResolution {
  const cfg = input.cfg ?? getDayActivitiesConfig();
  const quests = input.quests ?? EMPTY_QUESTS;
  const catalog = input.catalog ?? getGearCatalog();
  const loot = input.loot ?? getLootConfig();
  const rng = input.rng ?? gameplayRandom;
  const def = cfg.activities.find((row) => row.id === input.activityId);
  let save = input.save;
  const hp = survivedPlayerHp(input.playerHp);
  save = {
    ...save,
    player: { ...save.player, hp: hp > 0 ? hp : save.player.hp },
    townWallHp: save.townWallHpMax,
  };
  const day = save.day;
  if (day) {
    const { beforeCommit, activeRun: _run, ...rest } = day;
    save = { ...save, day: rest };
  }
  let soldGold = 0;
  let soldCount = 0;
  let unlockedLine = "";
  if (input.won && def) {
    const flag = def.setsFlagOnComplete;
    if (flag && !save.flags.includes(flag)) {
      save = { ...save, flags: [...save.flags, flag] };
    }
    const beforeRewards = save;
    const rewarded = applyDayRewardsDetailed(save, def.rewards, {
      rng,
      catalog,
      loot,
      level: save.night,
    });
    unlockedLine = unlockedPermanentLine(beforeRewards, rewarded.save);
    save = advanceActivityQuests(rewarded.save, input.activityId, quests);
    soldGold = rewarded.soldGold;
    soldCount = rewarded.soldCount;
  }
  if (!input.won && !input.quit && input.lossReason === "player") {
    save = destroyFragileOnDeath(catalog, save).save;
  }
  const headline = input.quit
    ? "Left the street."
    : input.won
      ? "Raid repelled — the market street holds."
      : input.lossReason === "player"
        ? "You fell on the market street."
        : "The raid broke through — you were driven back.";
  return { save, soldGold, soldCount, unlockedLine, headline };
}
