import type { DayReward } from "../core/data/normalizeDayActivities";
import { gameplayRandom, type Rng } from "../core/rng";
import type { SaveGame } from "../core/save/saveTypes";
import { getGearCatalog } from "../gear/gearCatalog";
import type { GearCatalog } from "../gear/gearTypes";
import { createUniqueItem } from "../gear/itemGen";
import {
  addLootToSave,
  getLootConfig,
  rollLoot,
  type LootConfig,
} from "../gear/loot";
import { foundUniqueIds } from "../gear/uniqueCodex";
import { hasPermanent } from "./permanents";

/** Options for loot lines and deterministic tests. */
export type DayRewardOptions = {
  /** Random stream for loot rolls; defaults to the gameplay stream. */
  rng?: Rng;
  /** Gear catalog for loot lines; defaults to the loaded catalog. */
  catalog?: GearCatalog;
  /** Loot config for table lookup and auto-sell; defaults to the loaded config. */
  loot?: LootConfig;
  /** Item level for loot lines without their own `level`; defaults to `save.night`. */
  level?: number;
};

export type DayRewardApplication = {
  save: SaveGame;
  soldGold: number;
  soldCount: number;
};

type RewardContext = {
  save: SaveGame;
  soldGold: number;
  soldCount: number;
  rng: Rng;
  catalog: GearCatalog;
  loot: LootConfig;
  level: number;
};

function nonEmpty(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function positiveNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? value
    : undefined;
}

/** Authored reward chance, including 0. Missing or invalid values mean always. */
function rewardChance(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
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

function applyAllyContract(save: SaveGame, reward: DayReward): SaveGame {
  const allyId = nonEmpty(reward.allyId);
  if (!allyId) return save;
  const nights = positiveFloor(reward.nights) ?? 1;
  const list = save.allies ?? [];
  const existing = list.find((ally) => ally.allyId === allyId);
  const allies = existing
    ? list.map((ally) =>
        ally.allyId === allyId
          ? { ...ally, nightsLeft: Math.max(ally.nightsLeft, nights) }
          : ally,
      )
    : [...list, { allyId, nightsLeft: nights }];
  return { ...save, allies };
}

function applyAllySpawnLane(save: SaveGame, reward: DayReward): SaveGame {
  const lane =
    reward.lane === "north" || reward.lane === "south"
      ? reward.lane
      : undefined;
  if (!lane) return save;
  const list = save.allies ?? [];
  if (list.length === 0) return save;
  return {
    ...save,
    allies: list.map((ally) => ({ ...ally, spawnLane: lane })),
  };
}

function applyAreaUnlock(save: SaveGame, reward: DayReward): SaveGame {
  const id = nonEmpty(reward.areaId);
  if (!id) return save;
  const list = save.adventure?.unlockedAreaIds ?? [];
  if (list.includes(id)) return save;
  return { ...save, adventure: { unlockedAreaIds: [...list, id] } };
}

function applyUnlockShop(save: SaveGame, reward: DayReward): SaveGame {
  const id = nonEmpty(reward.shopId);
  if (!id) return save;
  const list = save.shops.unlockedShopIds ?? [];
  if (list.includes(id)) return save;
  return {
    ...save,
    shops: { ...save.shops, unlockedShopIds: [...list, id] },
  };
}

function applyTalentPoint(save: SaveGame, reward: DayReward): SaveGame {
  const amount = positiveFloor(reward.amount);
  if (amount === undefined) return save;
  return {
    ...save,
    talents: { ...save.talents, earned: save.talents.earned + amount },
  };
}

const REWARD_HANDLERS: Record<string, RewardHandler> = {
  gold: applyGold,
  nightBuff: applyNightBuff,
  flag: applyFlag,
  townMaterial: applyTownMaterial,
  permanentUpgrade: applyPermanentUpgrade,
  allyContract: applyAllyContract,
  unlockArea: applyAreaUnlock,
  unlockShop: applyUnlockShop,
  talentPoint: applyTalentPoint,
  allySpawnLane: applyAllySpawnLane,
};

/** Grant one named unique; overflow sells like a night drop. */
function resolveUniqueLine(ctx: RewardContext, reward: DayReward): boolean {
  const uniqueId = nonEmpty(reward.uniqueId);
  if (!uniqueId || !ctx.catalog.uniques[uniqueId]) return false;
  const level = positiveFloor(reward.level) ?? ctx.level;
  const draft = createUniqueItem(ctx.catalog, uniqueId, level);
  const added = addLootToSave(
    ctx.save,
    [draft],
    ctx.catalog,
    ctx.loot,
    ctx.save.night,
  );
  ctx.save = added.save;
  ctx.soldGold += added.soldGold;
  ctx.soldCount += added.soldCount;
  return true;
}

/** Roll one `loot` line into the bag; overflow sells like a night drop. */
function resolveLootLine(ctx: RewardContext, reward: DayReward): void {
  if (resolveUniqueLine(ctx, reward)) return;
  const tableId = nonEmpty(reward.tableId);
  if (!tableId) return;
  const table = ctx.loot.tables[tableId];
  if (!table) return;
  const level = positiveFloor(reward.level) ?? ctx.level;
  const rolls = positiveFloor(reward.rolls) ?? 1;
  for (let i = 0; i < rolls; i++) {
    const claimed = foundUniqueIds(ctx.save);
    const drops = rollLoot(ctx.catalog, table, level, ctx.rng, claimed);
    const added = addLootToSave(
      ctx.save,
      drops,
      ctx.catalog,
      ctx.loot,
      ctx.save.night,
    );
    ctx.save = added.save;
    ctx.soldGold += added.soldGold;
    ctx.soldCount += added.soldCount;
  }
}

function optionsOf(value?: DayRewardOptions | Rng): DayRewardOptions {
  if (!value) return {};
  return typeof value === "function" ? { rng: value } : value;
}

/**
 * Apply one activity's reward lines to the save, with auto-sell totals for
 * loot lines. Lines resolve in array order; unknown kinds are ignored.
 */
export function applyDayRewardsDetailed(
  save: SaveGame,
  rewards: readonly DayReward[],
  options?: DayRewardOptions | Rng,
): DayRewardApplication {
  const opts = optionsOf(options);
  const ctx: RewardContext = {
    save,
    soldGold: 0,
    soldCount: 0,
    rng: opts.rng ?? gameplayRandom,
    catalog: opts.catalog ?? getGearCatalog(),
    loot: opts.loot ?? getLootConfig(),
    level: opts.level ?? save.night,
  };
  for (const reward of rewards) {
    const requires = nonEmpty(reward.requiresPermanent);
    if (requires && !hasPermanent(ctx.save, requires)) continue;
    const chance = rewardChance(reward.chance);
    if (
      chance !== undefined &&
      chance < 1 &&
      (chance <= 0 || ctx.rng() >= chance)
    ) {
      continue;
    }
    if (reward.kind === "loot") {
      resolveLootLine(ctx, reward);
      continue;
    }
    const handler = REWARD_HANDLERS[reward.kind];
    if (handler) ctx.save = handler(ctx.save, reward);
  }
  return { save: ctx.save, soldGold: ctx.soldGold, soldCount: ctx.soldCount };
}

/** Apply one activity's reward lines to the save. */
export function applyDayRewards(
  save: SaveGame,
  rewards: readonly DayReward[],
  options?: DayRewardOptions | Rng,
): SaveGame {
  return applyDayRewardsDetailed(save, rewards, options).save;
}
