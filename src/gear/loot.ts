import bundledLoot from "../../public/data/loot.json";
import { normalizeLoot } from "../core/data/normalizeLoot";
import type { SaveGame } from "../core/save/saveTypes";
import { addItem, bagItems } from "./inventory";
import { rollItem, type ItemDraft, type RarityWeights } from "./itemGen";
import { resolveItem, sellValue } from "./itemStats";
import { RARITY_IDS, type GearCatalog, type RarityId } from "./gearTypes";
import { pickWeighted, randInt, type Rng } from "../core/rng";
import { recordUniqueDiscovery } from "./uniqueCodex";
import { bagCapacityWithPermanents } from "../systems/permanents";

/** One step of a table's roll-count ramp, keyed by the drop's level. */
export type RollCountBand = {
  fromLevel: number;
  minRolls: number;
  maxRolls: number;
};

export type LootTable = {
  minRolls: number;
  maxRolls: number;
  /**
   * Optional roll-count bands: the highest band at or below the level sets how
   * many items drop, so a deep night drops more than an early one. `minRolls` /
   * `maxRolls` are the fallback for a table with no bands.
   */
  rollsByLevel?: RollCountBand[];
  /**
   * Optional weight for each roll count from `minRolls` to `maxRolls`
   * (e.g. `[80, 20]` = one item 80%, two 20%); missing = all counts equal.
   */
  rollWeights?: number[];
  /**
   * Optional per-rarity weight multipliers for a drop's first item, so the
   * first slot leans toward the better rarities. Rarities left out are ×1.
   */
  firstRollRarityMul?: Partial<Record<RarityId, number>>;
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

/**
 * Roll-count bounds at `level`: the highest `rollsByLevel` band at or below
 * it (the first band covers levels under it), else the flat min/maxRolls.
 */
export function rollCountRangeAt(
  table: LootTable,
  level: number,
): { minRolls: number; maxRolls: number } {
  const bands = table.rollsByLevel;
  if (!bands || bands.length === 0) {
    return { minRolls: table.minRolls, maxRolls: table.maxRolls };
  }
  let band = bands[0]!;
  for (const b of bands) {
    if (b.fromLevel <= level) band = b;
  }
  return { minRolls: band.minRolls, maxRolls: band.maxRolls };
}

/** How many items a table drops: weighted by `rollWeights`, else uniform. */
export function rollCount(table: LootTable, rng: Rng, level: number): number {
  const weights = table.rollWeights;
  if (!weights) {
    const { minRolls, maxRolls } = rollCountRangeAt(table, level);
    return randInt(rng, minRolls, maxRolls);
  }
  const counts = weights.map((_, i) => table.minRolls + i);
  return pickWeighted(rng, counts, (n) => weights[n - table.minRolls]!) ?? 0;
}

/**
 * Rarity weights at `itemLevel` for a drop's first item: each weight scaled by
 * `firstRollRarityMul`, so the first slot reaches the better rarities more
 * often than the rest of the drop does.
 */
export function firstRollWeightsAt(
  table: LootTable,
  itemLevel: number,
): RarityWeights {
  const base = rarityWeightsAt(table, itemLevel);
  const mul = table.firstRollRarityMul;
  if (!mul) return base;
  const out: RarityWeights = {};
  // `rarityWeightsAt` fills every rarity, so `base` has each id.
  for (const id of RARITY_IDS) out[id] = base[id]! * (mul[id] ?? 1);
  return out;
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
  const rolls = rollCount(table, rng, level);
  for (let i = 0; i < rolls; i++) {
    const itemLevel = Math.max(
      1,
      level + randInt(rng, table.minItemLevelOffset, table.maxItemLevelOffset),
    );
    const item = rollItem(catalog, rng, {
      itemLevel,
      rarityWeights:
        i === 0
          ? firstRollWeightsAt(table, itemLevel)
          : rarityWeightsAt(table, itemLevel),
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
  night: number = save.night,
): LootAddResult {
  let gear = save.gear;
  let soldGold = 0;
  let soldCount = 0;
  const found: string[] = [];
  const capacity = bagCapacityWithPermanents(loot.inventoryCapacity, save);
  for (const draft of drops) {
    if (bagItems(gear).length >= capacity) {
      const r = resolveItem(catalog, { ...draft, uid: 0 });
      soldGold += r ? sellValue(r.price, loot.sellBackPct) : 0;
      soldCount += 1;
    } else {
      gear = addItem(gear, draft).gear;
    }
    // A drop sold because the bag is full still counts as found.
    if (draft.uniqueId && catalog.uniques[draft.uniqueId]) {
      found.push(draft.uniqueId);
    }
  }
  let next: SaveGame = { ...save, gear, gold: save.gold + soldGold };
  for (const id of found) next = recordUniqueDiscovery(next, id, night);
  return {
    save: next,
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
