/**
 * Inline `shops.json` for the gear shop tests. Consumables and loot come from
 * the shared inline shop config fixture, and the item catalogue comes from
 * `gearFixture()`; nothing here reads `public/data`, so tuning the shipped
 * shops or items cannot break these tests.
 */
import { normalizeConsumables } from "../core/data/normalizeConsumables";
import { normalizeItems } from "../core/data/normalizeItems";
import { normalizeLoot } from "../core/data/normalizeLoot";
import { normalizeShops } from "../core/data/normalizeShops";
import type { GearCatalog } from "../gear/gearTypes";
import type { ShopContext } from "../gear/shops";
import { gearFixtureRaw } from "./gearFixture";
import { shopConsumablesRaw, shopLootRaw } from "./shopConfigFixture";

/** Trader / blacksmith rules: three upgrade levels each, fixture-only numbers. */
export function shopShopsRaw(): Record<string, unknown> {
  return {
    trader: {
      title: "Test Trader",
      itemCount: 2,
      minItemLevelOffset: 0,
      maxItemLevelOffset: 1,
      priceMulPct: 200,
      rarityWeights: { common: 1, magic: 1 },
      rerollCost: 0,
      requestCount: 2,
      requests: {
        payoutPct: 150,
        kindWeights: { base: 1, type: 1, unique: 1 },
        minRarityWeights: { magic: 1, rare: 1 },
      },
      consumables: [{ id: "fire_bomb", qty: 1, chancePct: 100 }],
      levels: [
        { itemCount: 3, rerollCost: 20 },
        { itemCount: 4, priceMulPct: 125, rerollCost: 15 },
        { itemCount: 5, priceMulPct: 110, rerollCost: 10, requestCount: 4 },
      ],
    },
    blacksmith: {
      title: "Test Forge",
      priceMulPct: 100,
      stockCount: 0,
      stockItemLevelOffset: 0,
      stockRarityWeights: { magic: 1 },
      unlockNightsEarly: 0,
      items: [
        { baseId: "blade", unlockNight: 1 },
        { baseId: "cap", unlockNight: 1 },
        { baseId: "bow", unlockNight: 2 },
        { baseId: "band", unlockNight: 3 },
        { baseId: "idol", unlockNight: 5 },
      ],
      consumables: [{ id: "healing_potion", unlockNight: 1 }],
      levels: [
        {
          priceMulPct: 90,
          stockCount: 1,
          stockRarityWeights: { magic: 80, rare: 20 },
        },
        {
          priceMulPct: 85,
          stockCount: 2,
          stockItemLevelOffset: 1,
          unlockNightsEarly: 1,
          stockRarityWeights: { magic: 60, rare: 40 },
        },
        {
          priceMulPct: 80,
          stockCount: 3,
          stockItemLevelOffset: 2,
          unlockNightsEarly: 2,
          stockRarityWeights: { magic: 40, rare: 45, epic: 15 },
        },
      ],
    },
  };
}

/**
 * `gearFixture` plus one affix for the ranged / trinket bases, which that
 * fixture leaves bare on purpose: a rolled masterwork keeps its rarity only
 * when at least one affix fits its base type.
 */
function shopCatalog(): GearCatalog {
  const raw = gearFixtureRaw();
  const affixes = raw.affixes as Record<string, unknown>;
  affixes.of_steady = {
    label: "of Steadying",
    position: "suffix",
    types: ["rangedWeapon", "trinket"],
    weight: 5,
    effect: { stat: "damagePct" },
    tiers: [{ minItemLevel: 1, min: 2, max: 2 }],
  };
  return normalizeItems(raw);
}

/** Full shop context for the gear shop tests. */
export function shopFixture(): ShopContext {
  return {
    catalog: shopCatalog(),
    consumables: normalizeConsumables(shopConsumablesRaw()),
    shops: normalizeShops(shopShopsRaw()),
    loot: normalizeLoot(shopLootRaw()),
  };
}
