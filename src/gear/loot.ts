import bundledLoot from "../../public/data/loot.json";
import { normalizeLoot } from "../core/data/normalizeLoot";
import type { SaveGame } from "../core/save/saveTypes";
import { addItem, bagItems } from "./inventory";
import { rollItem, type ItemDraft, type RarityWeights } from "./itemGen";
import { resolveItem, sellValue } from "./itemStats";
import type { GearCatalog, RarityId } from "./gearTypes";
import { pickWeighted, randInt, type Rng } from "../core/rng";

export type LootTable = {
  minRolls: number;
  maxRolls: number;
  /**
   * Optional weight for each roll count from `minRolls` to `maxRolls`
   * (e.g. `[80, 20]` = one item 80%, two 20%); missing = all counts equal.
   */
  rollWeights?: number[];
  minItemLevelOffset: number;
  maxItemLevelOffset: number;
  rarityByLevel: {
    fromLevel: number;
    weights: Partial<Record<RarityId, number>>;
  }[];
};

export type LootConfig = {
  inventoryCapacity: number;
  sellBackPct: number;
  /** Percent of a night's rewardGold paid when the night is lost. */
  lostNightGoldPct: number;
  tables: Record<string, LootTable>;
};

let activeLoot: LootConfig | null = null;

export function setLootConfig(config: LootConfig): void {
  activeLoot = config;
}

/** Active loot config; falls back to the bundled `loot.json` before Boot. */
export function getLootConfig(): LootConfig {
  if (!activeLoot) activeLoot = normalizeLoot(bundledLoot);
  return activeLoot;
}

/** Rarity weights of the highest band at or below `level`. */
export function rarityWeightsAt(
  table: LootTable,
  level: number,
): RarityWeights {
  let weights = table.rarityByLevel[0]!.weights;
  for (const band of table.rarityByLevel) {
    if (band.fromLevel <= level) weights = band.weights;
  }
  // Rarities missing from the band never roll.
  return {
    common: 0,
    magic: 0,
    rare: 0,
    epic: 0,
    legendary: 0,
    ...weights,
  };
}

/** How many items a table drops: weighted by `rollWeights`, else uniform. */
export function rollCount(table: LootTable, rng: Rng): number {
  const weights = table.rollWeights;
  if (!weights) return randInt(rng, table.minRolls, table.maxRolls);
  const counts = weights.map((_, i) => table.minRolls + i);
  return pickWeighted(rng, counts, (n) => weights[n - table.minRolls]!) ?? 0;
}

/**
 * Roll a loot table at `level` (night number today; adventure areas later).
 * Returns item drafts; add them with `addLootToSave`.
 *
 * A unique is one of a kind: the uniques in `claimedUniques` (what the save
 * already carries) are left out of the pool a roll can pick, and each accepted
 * drop joins that set, so one night can never drop the same unique twice
 * either. If nothing but claimed uniques can roll, the drop comes back as a
 * plain item of the rarity it rolled.
 */
export function rollLoot(
  catalog: GearCatalog,
  table: LootTable,
  level: number,
  rng: Rng,
  claimedUniques?: ReadonlySet<string>,
): ItemDraft[] {
  const out: ItemDraft[] = [];
  const claimed = new Set(claimedUniques ?? []);
  const rolls = rollCount(table, rng);
  for (let i = 0; i < rolls; i++) {
    const itemLevel = Math.max(
      1,
      level + randInt(rng, table.minItemLevelOffset, table.maxItemLevelOffset),
    );
    const item = rollItem(catalog, rng, {
      itemLevel,
      rarityWeights: rarityWeightsAt(table, itemLevel),
      source: "loot",
      claimedUniques: claimed,
    });
    if (!item) continue;
    if (item.uniqueId) claimed.add(item.uniqueId);
    out.push(item);
  }
  return out;
}

/** Config and ownership for an end-of-night drop roll. */
export type NightDropOptions = {
  /** Loot config; defaults to the active one (`loot.json`). */
  loot?: LootConfig;
  /** Uniques the save carries; a drop never duplicates one. */
  claimedUniques?: ReadonlySet<string>;
};

export type LootAddResult = {
  save: SaveGame;
  /** Drafts that did not fit in the bag and were sold. */
  soldGold: number;
  soldCount: number;
};

/** Add drops to the bag; items beyond `inventoryCapacity` are sold at the sell-back rate. */
export function addLootToSave(
  save: SaveGame,
  drops: readonly ItemDraft[],
  catalog: GearCatalog,
  loot: LootConfig = getLootConfig(),
): LootAddResult {
  let gear = save.gear;
  let soldGold = 0;
  let soldCount = 0;
  for (const draft of drops) {
    if (bagItems(gear).length >= loot.inventoryCapacity) {
      const r = resolveItem(catalog, { ...draft, uid: 0 });
      soldGold += r ? sellValue(r.price, loot.sellBackPct) : 0;
      soldCount += 1;
      continue;
    }
    gear = addItem(gear, draft).gear;
  }
  return {
    save: { ...save, gear, gold: save.gold + soldGold },
    soldGold,
    soldCount,
  };
}

/** Gear dropped at the end of a campaign night (`nightWon` / `nightLost` tables). */
export function rollNightDrops(
  catalog: GearCatalog,
  won: boolean,
  night: number,
  rng: Rng,
  opts: NightDropOptions = {},
): ItemDraft[] {
  const { loot = getLootConfig(), claimedUniques } = opts;
  const table = loot.tables[won ? "nightWon" : "nightLost"];
  if (!table) return [];
  return rollLoot(catalog, table, night, rng, claimedUniques);
}
