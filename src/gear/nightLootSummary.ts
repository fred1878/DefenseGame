import type { NightResult, SaveGame } from "../core/save/saveTypes";
import type { CampaignNightLossReason } from "../systems/nightEndMessaging";
import {
  campaignNightEndFlavor,
  campaignNightEndHeadline,
} from "../systems/nightEndMessaging";
import type { PlacedStructure } from "../structures/structureTypes";
import { applyNightResultDetailed } from "../core/save/GameState";
import { bagItems } from "./inventory";
import type { ItemDraft } from "./itemGen";
import { resolveItem } from "./itemStats";
import type { GearCatalog } from "./gearTypes";
import { getLootConfig, type LootConfig } from "./loot";
import { bagCapacityWithPermanents } from "../systems/permanents";

export type NightLootSummaryItem = {
  name: string;
  rarityLabel: string;
  color: string;
  sold: boolean;
};

export type NightLootSummary = {
  won: boolean;
  night: number;
  headline: string;
  flavor: string;
  progressNote: string;
  goldEarned: number;
  goldTotal: number;
  goldEarnedText: string;
  goldTotalText: string;
  items: NightLootSummaryItem[];
  emptyLootText: string | null;
  soldCount: number;
  soldGold: number;
  soldNote: string | null;
  wallHp: number;
  wallHpMax: number;
  wallDamage: number;
  wallText: string;
  wallRatio: number;
  wallFill: number;
  /** "Lost 2 palisades · repair 38g" for the base layout, or null. */
  structureNote: string | null;
  /** Vigils this night added to the talent purse (0 on a night that pays none). */
  vigilsEarned: number;
};

/** Gold paid for a campaign night (full reward on a win, `loot.lostNightGoldPct` on a loss). */
export function campaignNightGoldEarned(
  won: boolean,
  rewardGold: number,
  lostNightGoldPct = getLootConfig().lostNightGoldPct,
): number {
  return won ? rewardGold : Math.floor((rewardGold * lostNightGoldPct) / 100);
}

/** Wall HP left when the night ends (whole HP, no wear penalty). */
export function campaignNightFinalWallHp(wallHp: number): number {
  return Math.max(0, Math.floor(wallHp));
}

/** Green / amber / red fill for the remaining-wall bar. */
export function wallHpBarFill(ratio: number): number {
  if (ratio <= 0.25) return 0xf87171;
  if (ratio <= 0.5) return 0xfbbf24;
  return 0x4ade80;
}

/** Note shown when the bag was full and overflow drops were sold. */
export function soldLootNote(
  soldCount: number,
  soldGold: number,
): string | null {
  if (soldCount <= 0) return null;
  const n = soldCount === 1 ? "1 item" : `${soldCount} items`;
  return `${n} auto-sold because the bag was full (${soldGold} gold)`;
}

/** Enter / Space (and numpad Enter) go back to town; key repeat is ignored. */
export function isNightSummaryReturnKey(event: {
  repeat?: boolean;
  code?: string;
  key?: string;
}): boolean {
  if (event.repeat) return false;
  return (
    event.code === "Enter" ||
    event.code === "NumpadEnter" ||
    event.code === "Space" ||
    event.key === "Enter" ||
    event.key === " "
  );
}

export type AssembleNightLootSummaryInput = {
  won: boolean;
  night: number;
  goldEarned: number;
  goldTotal: number;
  wallHp: number;
  wallHpMax: number;
  wallDamage: number;
  drops: readonly ItemDraft[];
  soldCount: number;
  soldGold: number;
  bagFreeSlots: number;
  catalog: GearCatalog;
  lossReason?: CampaignNightLossReason;
  structureNote?: string | null;
  vigilsEarned?: number;
};

/** Build the campaign night-end summary from already-applied gold, drops and wall HP. */
export function assembleNightLootSummary(
  input: AssembleNightLootSummaryInput,
): NightLootSummary {
  const items: NightLootSummaryItem[] = [];
  for (const [i, draft] of input.drops.entries()) {
    const resolved = resolveItem(input.catalog, { ...draft, uid: 0 });
    if (!resolved) continue;
    items.push({
      name: resolved.name,
      rarityLabel: resolved.rarity.label,
      color: resolved.rarity.color,
      sold: i >= input.bagFreeSlots,
    });
  }
  const max = Math.max(0, Math.floor(input.wallHpMax));
  const hp = Math.max(0, Math.floor(input.wallHp));
  const vigils = Math.max(0, Math.floor(input.vigilsEarned ?? 0));
  const wallRatio = max <= 0 ? 0 : Math.min(1, hp / max);
  return {
    won: input.won,
    night: input.night,
    headline: campaignNightEndHeadline(
      input.won,
      input.night,
      input.lossReason,
    ),
    flavor: campaignNightEndFlavor(input.won, input.lossReason),
    progressNote: "",
    goldEarned: input.goldEarned,
    goldTotal: input.goldTotal,
    goldEarnedText: `+${input.goldEarned} gold`,
    goldTotalText: `${input.goldTotal} gold`,
    items,
    emptyLootText: items.length === 0 ? "No loot this night." : null,
    soldCount: input.soldCount,
    soldGold: input.soldGold,
    soldNote: soldLootNote(input.soldCount, input.soldGold),
    wallHp: hp,
    wallHpMax: max,
    wallDamage: input.wallDamage,
    wallText: `${hp} / ${max} HP`,
    wallRatio,
    wallFill: wallHpBarFill(wallRatio),
    structureNote: input.structureNote ?? null,
    vigilsEarned: vigils,
  };
}

export type CampaignNightEndResolution = {
  result: NightResult;
  save: SaveGame;
  soldGold: number;
  soldCount: number;
  summary: NightLootSummary;
};

export type ResolveCampaignNightEndInput = {
  won: boolean;
  lossReason?: CampaignNightLossReason;
  wallHp: number;
  wallHpStart: number;
  rewardGold: number;
  /** Gold banked by won coin flips (Jackpot); paid only on a won night. */
  jackpotGold?: number;
  /** Wall HP max for the night (after night buffs); defaults to the saved max. */
  wallHpMax?: number;
  save: SaveGame;
  drops: readonly ItemDraft[];
  catalog: GearCatalog;
  loot?: LootConfig;
  /** The base layout after the night (already settled) and its summary line. */
  structures?: { settled: PlacedStructure[]; note: string | null };
};

/**
 * Apply a campaign night's gold, drops and wall damage and build the summary
 * shown on the loot panel (endless / planner runs do not use this).
 */
export function resolveCampaignNightEnd(
  input: ResolveCampaignNightEndInput,
): CampaignNightEndResolution {
  const loot = input.loot ?? getLootConfig();
  const finalWallHp = campaignNightFinalWallHp(input.wallHp);
  const wallHpMax = input.wallHpMax ?? input.save.townWallHpMax;
  const wallDamage = Math.max(0, input.wallHpStart - finalWallHp);
  // Jackpot gold is its own pot: never cut by a loss (it pays nothing at all
  // then), and never part of the night's reward percentage.
  const jackpotGold = input.won
    ? Math.max(0, Math.floor(input.jackpotGold ?? 0))
    : 0;
  const goldEarned =
    campaignNightGoldEarned(
      input.won,
      input.rewardGold,
      loot.lostNightGoldPct,
    ) + jackpotGold;
  const result: NightResult = {
    won: input.won,
    goldEarned,
    wallDamage,
    night: input.save.night,
    drops: [...input.drops],
    ...(input.structures ? { structures: input.structures.settled } : {}),
  };
  const bagFreeSlots = Math.max(
    0,
    bagCapacityWithPermanents(loot.inventoryCapacity, input.save) -
      bagItems(input.save.gear).length,
  );
  const applied = applyNightResultDetailed(
    input.save,
    result,
    input.catalog,
    loot,
  );
  // The wall is rebuilt to full HP for the next night; the summary still
  // reports the HP it held at the end of this night.
  const next: SaveGame = {
    ...applied.save,
    townWallHp: applied.save.townWallHpMax,
  };
  // A won night pays a vigil into the talent purse.
  const vigilsEarned = Math.max(
    0,
    next.talents.earned - input.save.talents.earned,
  );
  return {
    result,
    save: next,
    soldGold: applied.soldGold,
    soldCount: applied.soldCount,
    summary: assembleNightLootSummary({
      won: input.won,
      night: result.night,
      ...(input.lossReason !== undefined
        ? { lossReason: input.lossReason }
        : {}),
      goldEarned,
      goldTotal: next.gold,
      wallHp: finalWallHp,
      wallHpMax,
      wallDamage,
      drops: input.drops,
      soldCount: applied.soldCount,
      soldGold: applied.soldGold,
      bagFreeSlots,
      catalog: input.catalog,
      structureNote: input.structures?.note ?? null,
      vigilsEarned,
    }),
  };
}
