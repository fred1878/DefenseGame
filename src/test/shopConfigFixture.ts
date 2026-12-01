/**
 * Inline `consumables.json` / `loot.json` shared by the gear shop and gear
 * panel fixtures. Each suite normalizes its own copy, and no test pins these
 * numbers, so the two suites stay independent. Nothing here reads
 * `public/data`; every value belongs to the tests.
 */

/** Potions and bombs the shop / panel fixtures reference. */
export function shopConsumablesRaw(): Record<string, unknown> {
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
          damageType: "fire",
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
          damageType: "frost",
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

/** Bag size, sell-back rate and lost-night penalty for the fixtures. */
export function shopLootRaw(): Record<string, unknown> {
  return {
    inventoryCapacity: 12,
    sellBackPct: 40,
    lostNightGoldPct: 20,
    tables: {},
  };
}
