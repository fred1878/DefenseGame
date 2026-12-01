import { normalizeConsumables } from "../core/data/normalizeConsumables";
import type { ConsumablesConfig } from "../gear/consumableTypes";

/**
 * Small inline `consumables.json` for unit tests (not the shipped catalogue).
 * The numbers are fixture values chosen to exercise heal/bomb fields; they do
 * not track `public/data/consumables.json`.
 */
export function consumablesFixtureRaw(): Record<string, unknown> {
  return {
    items: {
      minor_healing_potion: {
        name: "Minor Healing Potion",
        kind: "heal",
        price: 20,
        maxStack: 5,
        cooldownMs: 1500,
        healHp: 50,
      },
      healing_potion: {
        name: "Healing Potion",
        kind: "heal",
        price: 40,
        maxStack: 5,
        cooldownMs: 1500,
        healHp: 120,
      },
      fire_bomb: {
        name: "Fire Bomb",
        kind: "bomb",
        price: 25,
        maxStack: 5,
        cooldownMs: 2000,
        bomb: {
          damage: 60,
          radiusWu: 90,
          rangeWu: 320,
          damageType: "fire",
          knockbackWu: 120,
          throwMs: 280,
          projectile: "spellArcBomb",
          blast: "spellFireNova",
          dotDps: 5,
          dotMs: 3000,
        },
      },
      frost_bomb: {
        name: "Frost Bomb",
        kind: "bomb",
        price: 25,
        maxStack: 5,
        cooldownMs: 2000,
        bomb: {
          damage: 42,
          radiusWu: 100,
          rangeWu: 320,
          damageType: "frost",
          knockbackWu: 60,
          throwMs: 280,
          projectile: "spellIceBolt",
          blast: "spellBlizzard",
          slowPct: 45,
          slowMs: 2500,
        },
      },
      thunder_bomb: {
        name: "Thunder Bomb",
        kind: "bomb",
        price: 35,
        maxStack: 5,
        cooldownMs: 2000,
        bomb: {
          damage: 52,
          radiusWu: 80,
          rangeWu: 320,
          damageType: "lightning",
          knockbackWu: 160,
          throwMs: 280,
          projectile: "spellLightningBolt",
          blast: "spellShockwave",
          stunMs: 800,
        },
      },
    },
  };
}

export function consumablesFixture(): ConsumablesConfig {
  return normalizeConsumables(consumablesFixtureRaw());
}
