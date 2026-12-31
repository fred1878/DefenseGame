import type {
  DayActivitiesConfig,
  DayActivityDef,
} from "../core/data/normalizeDayActivities";
import type { QuestsConfig } from "../core/data/normalizeQuests";
import { gameplayRandom, type Rng } from "../core/rng";
import type { SaveGame } from "../core/save/saveTypes";
import { getDayActivitiesConfig } from "../content/dayActivitiesConfig";
import { destroyFragileOnDeath } from "../gear/deathEffects";
import { getGearCatalog } from "../gear/gearCatalog";
import type { GearCatalog } from "../gear/gearTypes";
import { getLootConfig, type LootConfig } from "../gear/loot";
import type { CampaignNightLossReason } from "./nightEndMessaging";
import { reverseSiegePlacePhrase } from "../content/reverseSiegePlaces";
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

function carryReverseSiegeSave(save: SaveGame, playerHp: number): SaveGame {
  const hp = survivedPlayerHp(playerHp);
  const next: SaveGame = {
    ...save,
    player: { ...save.player, hp: hp > 0 ? hp : save.player.hp },
    townWallHp: save.townWallHpMax,
  };
  const day = next.day;
  if (!day) return next;
  const { beforeCommit, activeRun: _run, ...rest } = day;
  return { ...next, day: rest };
}

function reverseSiegeHeadline(input: ResolveReverseSiegeEndInput): string {
  const place = reverseSiegePlacePhrase(input.activityId);
  if (input.quit) return "Left the street.";
  if (input.won) return `Raid repelled — the ${place} holds.`;
  if (input.lossReason === "player") return `You fell on the ${place}.`;
  return "The raid broke through — you were driven back.";
}

function applyReverseSiegeWin(
  save: SaveGame,
  input: ResolveReverseSiegeEndInput,
  def: DayActivityDef,
  catalog: GearCatalog,
  loot: LootConfig,
  rng: Rng,
  quests: QuestsConfig,
): Pick<
  ReverseSiegeEndResolution,
  "save" | "soldGold" | "soldCount" | "unlockedLine"
> {
  let next = save;
  const flag = def.setsFlagOnComplete;
  if (flag && !next.flags.includes(flag)) {
    next = { ...next, flags: [...next.flags, flag] };
  }
  const rewarded = applyDayRewardsDetailed(next, def.rewards, {
    rng,
    catalog,
    loot,
    level: next.night,
  });
  return {
    save: advanceActivityQuests(rewarded.save, input.activityId, quests),
    soldGold: rewarded.soldGold,
    soldCount: rewarded.soldCount,
    unlockedLine: unlockedPermanentLine(next, rewarded.save),
  };
}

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
  let save = carryReverseSiegeSave(input.save, input.playerHp);
  let soldGold = 0;
  let soldCount = 0;
  let unlockedLine = "";
  if (input.won && def) {
    const paid = applyReverseSiegeWin(
      save,
      input,
      def,
      catalog,
      loot,
      rng,
      quests,
    );
    save = paid.save;
    soldGold = paid.soldGold;
    soldCount = paid.soldCount;
    unlockedLine = paid.unlockedLine;
  }
  if (!input.won && !input.quit && input.lossReason === "player") {
    save = destroyFragileOnDeath(catalog, save).save;
  }
  return {
    save,
    soldGold,
    soldCount,
    unlockedLine,
    headline: reverseSiegeHeadline(input),
  };
}
