import type { DayReward } from "../core/data/normalizeDayActivities";
import type { SaveGame } from "../core/save/saveTypes";

/**
 * Apply one activity's reward lines to the save: gold, night buffs, flags,
 * cap materials, permanents and adventure area unlocks. Loot rolls go through
 * the loot pipeline (WP6) and are not handled here yet.
 */
export function applyDayRewards(
  save: SaveGame,
  rewards: readonly DayReward[],
): SaveGame {
  let next = save;
  for (const reward of rewards) next = applyReward(next, reward);
  return next;
}

function nonEmpty(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function positiveNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? value
    : undefined;
}

function positiveFloor(value: unknown): number | undefined {
  const n = positiveNumber(value);
  return n === undefined ? undefined : Math.max(1, Math.floor(n));
}

type RewardHandler = (save: SaveGame, reward: DayReward) => SaveGame;

function applyGold(save: SaveGame, reward: DayReward): SaveGame {
  const flat = positiveNumber(reward.amount);
  const scale = positiveNumber(reward.amountNightScale);
  const amount =
    flat !== undefined
      ? Math.round(flat)
      : scale === undefined
        ? 0
        : Math.round(scale * save.night);
  if (amount <= 0) return save;
  return { ...save, gold: save.gold + amount };
}

function applyNightBuff(save: SaveGame, reward: DayReward): SaveGame {
  const buffId = nonEmpty(reward.buffId);
  if (!buffId) return save;
  const nights = positiveFloor(reward.durationNights) ?? 1;
  const list = save.nightBuffs ?? [];
  const existing = list.find((buff) => buff.buffId === buffId);
  const nightBuffs = existing
    ? list.map((buff) =>
        buff.buffId === buffId
          ? { ...buff, nightsLeft: Math.max(buff.nightsLeft, nights) }
          : buff,
      )
    : [...list, { buffId, nightsLeft: nights }];
  return { ...save, nightBuffs };
}

function applyFlag(save: SaveGame, reward: DayReward): SaveGame {
  const flag = nonEmpty(reward.flagId);
  if (!flag || save.flags.includes(flag)) return save;
  return { ...save, flags: [...save.flags, flag] };
}

function applyTownMaterial(save: SaveGame, reward: DayReward): SaveGame {
  const id = nonEmpty(reward.materialId);
  const qty = positiveFloor(reward.qty);
  if (!id || qty === undefined) return save;
  const materials = save.materials ?? {};
  return {
    ...save,
    materials: { ...materials, [id]: (materials[id] ?? 0) + qty },
  };
}

function applyPermanentUpgrade(save: SaveGame, reward: DayReward): SaveGame {
  const id = nonEmpty(reward.upgradeId);
  if (!id) return save;
  const list = save.permanents ?? [];
  if (list.includes(id)) return save;
  return { ...save, permanents: [...list, id] };
}

function applyAreaUnlock(save: SaveGame, reward: DayReward): SaveGame {
  const id = nonEmpty(reward.areaId);
  if (!id) return save;
  const list = save.adventure?.unlockedAreaIds ?? [];
  if (list.includes(id)) return save;
  return { ...save, adventure: { unlockedAreaIds: [...list, id] } };
}

const REWARD_HANDLERS: Record<string, RewardHandler> = {
  gold: applyGold,
  nightBuff: applyNightBuff,
  flag: applyFlag,
  townMaterial: applyTownMaterial,
  permanentUpgrade: applyPermanentUpgrade,
  unlockArea: applyAreaUnlock,
};

function applyReward(save: SaveGame, reward: DayReward): SaveGame {
  const handler = REWARD_HANDLERS[reward.kind];
  return handler ? handler(save, reward) : save;
}
