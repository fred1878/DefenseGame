/**
 * Inline fixtures for the gear / shop panel tests.
 *
 * These used to normalize the shipped `public/data` files, which made every
 * balance edit (prices, unlock nights, shop levels, building costs, item
 * names) a potential test change. Every value here belongs to the tests.
 */
import type { BuildingDef } from "../core/data/DataStore";
import { normalizeConsumables } from "../core/data/normalizeConsumables";
import { normalizeItems } from "../core/data/normalizeItems";
import { normalizeLoot } from "../core/data/normalizeLoot";
import { normalizeShops } from "../core/data/normalizeShops";
import { createNewSave } from "../core/save/GameState";
import type { SaveGame } from "../core/save/saveTypes";
import type { ConsumablesConfig } from "../gear/consumableTypes";
import type { GearCatalog, ItemInstance } from "../gear/gearTypes";
import type { LootConfig } from "../gear/loot";
import { createRng } from "../gear/rng";
import type { ShopContext, ShopId, ShopsConfig } from "../gear/shops";
import type { GearPanelContext } from "../ui/gearPanel/gearPanelLogic";

/** Small `items.json` with one base per panel-relevant type. */
function panelItemsRaw(): Record<string, unknown> {
  return {
    armour: { halfReductionAt: 40, maxReductionPct: 50 },
    itemLevelPriceStepPct: 10,
    generation: {
      maxAffixesPerPosition: 2,
      outdatedBaseStartLevels: 4,
      outdatedBaseEndLevels: 8,
      outdatedBaseStartWeight: 0.5,
    },
    uniqueChanceByRarity: { magic: 0, rare: 0, epic: 0, legendary: 0 },
    statCaps: {},
    rarities: {
      common: {
        label: "Common",
        color: "#d4d4d8",
        minAffixes: 0,
        maxAffixes: 0,
        priceMul: 1,
        minItemLevel: 1,
        weight: 60,
      },
      magic: {
        label: "Magic",
        color: "#60a5fa",
        minAffixes: 1,
        maxAffixes: 2,
        priceMul: 2,
        minItemLevel: 1,
        weight: 28,
      },
      rare: {
        label: "Rare",
        color: "#facc15",
        minAffixes: 2,
        maxAffixes: 3,
        priceMul: 3,
        minItemLevel: 3,
        weight: 9,
      },
      epic: {
        label: "Epic",
        color: "#c084fc",
        minAffixes: 3,
        maxAffixes: 4,
        priceMul: 4,
        minItemLevel: 6,
        weight: 2.5,
      },
      legendary: {
        label: "Legendary",
        color: "#fb923c",
        minAffixes: 0,
        maxAffixes: 0,
        priceMul: 5,
        minItemLevel: 8,
        weight: 0.5,
      },
    },
    bases: {
      rusty_sword: {
        name: "Rusty Sword",
        type: "meleeWeapon",
        minItemLevel: 1,
        price: 25,
        melee: {
          style: "sword",
          damage: 12,
          windupMs: 100,
          activeMs: 100,
          recoveryMs: 200,
          rangeWu: 90,
          arcDeg: 120,
          knockbackWu: 200,
        },
      },
      iron_sword: {
        name: "Iron Sword",
        type: "meleeWeapon",
        minItemLevel: 3,
        price: 70,
        melee: {
          style: "sword",
          damage: 18,
          windupMs: 110,
          activeMs: 100,
          recoveryMs: 220,
          rangeWu: 92,
          arcDeg: 120,
          knockbackWu: 220,
        },
      },
      steel_sword: {
        name: "Steel Sword",
        type: "meleeWeapon",
        minItemLevel: 7,
        price: 140,
        melee: {
          style: "sword",
          damage: 26,
          windupMs: 100,
          activeMs: 100,
          recoveryMs: 210,
          rangeWu: 95,
          arcDeg: 125,
          knockbackWu: 240,
        },
      },
      leather_cap: {
        name: "Leather Cap",
        type: "helm",
        minItemLevel: 1,
        price: 20,
        modifiers: [{ stat: "armour", value: 3 }],
      },
      iron_helm: {
        name: "Iron Helm",
        type: "helm",
        minItemLevel: 4,
        price: 60,
        modifiers: [
          { stat: "armour", value: 8 },
          { stat: "maxHp", value: 5 },
        ],
      },
      copper_ring: {
        name: "Copper Ring",
        type: "ring",
        minItemLevel: 1,
        price: 40,
        modifiers: [{ stat: "maxHp", value: 8 }],
      },
    },
    affixes: {
      vital: {
        label: "Vital",
        position: "prefix",
        types: ["helm", "ring"],
        weight: 1,
        effect: { stat: "maxHp" },
        tiers: [{ minItemLevel: 1, min: 4, max: 4 }],
      },
    },
    uniques: {
      emberbrand: {
        name: "Emberbrand",
        rarity: "legendary",
        baseId: "steel_sword",
        itemLevel: 8,
        price: 400,
        procs: [],
        note: "The blade holds yesterday's fire.",
      },
    },
  };
}

export const panelCatalog: GearCatalog = normalizeItems(panelItemsRaw());

/** Potions and bombs referenced by the shop / panel fixtures. */
function panelConsumablesRaw(): Record<string, unknown> {
  return {
    items: {
      minor_healing_potion: {
        name: "Minor Healing Potion",
        kind: "heal",
        price: 15,
        maxStack: 5,
        cooldownMs: 1000,
        healHp: 30,
      },
      fire_bomb: {
        name: "Fire Bomb",
        kind: "bomb",
        price: 18,
        maxStack: 5,
        cooldownMs: 1500,
        bomb: {
          damage: 40,
          radiusWu: 80,
          rangeWu: 300,
          flavor: "fire",
          knockbackWu: 100,
          throwMs: 250,
          projectile: "spellArcBomb",
          blast: "spellFireNova",
          dotDps: 3,
          dotMs: 2000,
        },
      },
      frost_bomb: {
        name: "Frost Bomb",
        kind: "bomb",
        price: 18,
        maxStack: 5,
        cooldownMs: 1500,
        bomb: {
          damage: 30,
          radiusWu: 90,
          rangeWu: 300,
          flavor: "frost",
          knockbackWu: 50,
          throwMs: 250,
          projectile: "spellIceBolt",
          blast: "spellBlizzard",
          slowPct: 40,
          slowMs: 2000,
        },
      },
      healing_potion: {
        name: "Healing Potion",
        kind: "heal",
        price: 30,
        maxStack: 5,
        cooldownMs: 1000,
        healHp: 70,
      },
    },
  };
}

export const panelConsumables: ConsumablesConfig = normalizeConsumables(
  panelConsumablesRaw(),
);

function panelLootRaw(): Record<string, unknown> {
  return {
    inventoryCapacity: 12,
    sellBackPct: 40,
    lostNightGoldPct: 20,
    tables: {},
  };
}

export const panelLoot: LootConfig = normalizeLoot(panelLootRaw());

/** Trader / blacksmith rules: three upgrade levels each, fixture-only numbers. */
function panelShopsRaw(): Record<string, unknown> {
  return {
    trader: {
      title: "Test Market",
      itemCount: 2,
      minItemLevelOffset: 0,
      maxItemLevelOffset: 1,
      priceMulPct: 125,
      rarityWeights: { common: 1, magic: 1 },
      rerollCost: 0,
      requestCount: 2,
      requests: {
        payoutPct: 140,
        kindWeights: { base: 1, type: 1, unique: 1 },
        minRarityWeights: { magic: 1 },
      },
      consumables: [
        { id: "minor_healing_potion", qty: 2, chancePct: 100 },
        { id: "fire_bomb", qty: 1, chancePct: 100 },
      ],
      levels: [
        { itemCount: 3, rerollCost: 20 },
        { itemCount: 4, priceMulPct: 115, rerollCost: 15 },
        {
          itemCount: 5,
          priceMulPct: 105,
          maxItemLevelOffset: 3,
          rerollCost: 10,
          requestCount: 4,
        },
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
        { baseId: "rusty_sword", unlockNight: 1 },
        { baseId: "leather_cap", unlockNight: 1 },
        { baseId: "iron_sword", unlockNight: 3 },
        { baseId: "iron_helm", unlockNight: 3 },
        { baseId: "copper_ring", unlockNight: 4 },
        { baseId: "steel_sword", unlockNight: 5 },
      ],
      consumables: [
        { id: "minor_healing_potion", unlockNight: 1 },
        { id: "fire_bomb", unlockNight: 2 },
      ],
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

export const panelShops: ShopsConfig = normalizeShops(panelShopsRaw());

/** Shop upgrade costs (`buildings.json` shape) for the panel tests. */
export const panelBuildings = {
  wall: {
    maxLevel: 5,
    costByLevel: [40, 70, 110, 160, 220],
    effect: "wallHpMax",
  },
  trader: { maxLevel: 3, costByLevel: [55, 95, 150], effect: "shopLevel" },
  blacksmith: { maxLevel: 3, costByLevel: [65, 115, 175], effect: "shopLevel" },
} satisfies Readonly<Record<string, BuildingDef>>;

export const panelShopCtx: ShopContext = {
  catalog: panelCatalog,
  consumables: panelConsumables,
  shops: panelShops,
  loot: panelLoot,
};

/** Shop panel context; `upgrades` adds fixture building costs and a seeded rng. */
export function shopPanelCtx(id: ShopId, upgrades = false): GearPanelContext {
  return {
    catalog: panelCatalog,
    loot: panelLoot,
    shop: upgrades
      ? {
          id,
          ctx: panelShopCtx,
          buildings: panelBuildings,
          rng: createRng(4),
        }
      : { id, ctx: panelShopCtx },
  };
}

export const inventoryPanelCtx: GearPanelContext = {
  catalog: panelCatalog,
  loot: panelLoot,
};

export function panelSave(
  night = 1,
  gold = 5000,
  items: ItemInstance[] = [],
  equipped = {},
): SaveGame {
  const s = createNewSave();
  s.night = night;
  s.gold = gold;
  s.gear = { items, equipped, nextUid: 500 };
  return s;
}

export const owned = (
  uid: number,
  baseId: string,
  extra: Partial<ItemInstance> = {},
): ItemInstance => ({
  uid,
  baseId,
  rarity: "common",
  itemLevel: 1,
  affixes: [],
  ...extra,
});
