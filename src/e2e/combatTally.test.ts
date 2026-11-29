import { beforeEach, describe, expect, it } from "vitest";
import {
  castTally,
  combatTally,
  recordCombatDamage,
  recordPlayerHealed,
  recordPlayerHit,
  recordSpellCast,
  resetCombatTally,
} from "./combatTally";

describe("combatTally", () => {
  beforeEach(() => resetCombatTally());

  it("sums damage and hits by flavor, physical by default", () => {
    recordCombatDamage("fire", 10);
    recordCombatDamage("fire", 5);
    recordCombatDamage(undefined, 3);
    recordCombatDamage("frost", 0);
    recordCombatDamage("frost", Number.NaN);
    const t = combatTally();
    expect(t).toEqual({
      fire: { damage: 15, hits: 2 },
      physical: { damage: 3, hits: 1 },
    });
    t.fire!.damage = 0;
    expect(combatTally().fire!.damage).toBe(15);
    resetCombatTally();
    expect(combatTally()).toEqual({});
  });

  it("counts casts per spell and HP healed", () => {
    recordSpellCast("heal");
    recordSpellCast("heal");
    recordSpellCast("fire_bolt");
    recordPlayerHealed(12);
    recordPlayerHealed(-4);
    const t = castTally();
    expect(t).toEqual({
      casts: { heal: 2, fire_bolt: 1 },
      healed: 12,
      bySource: {},
      taken: { damage: 0, hits: 0, blocked: 0 },
    });
    t.casts.heal = 0;
    expect(castTally().casts.heal).toBe(2);
    resetCombatTally();
    expect(castTally()).toEqual({
      casts: {},
      healed: 0,
      bySource: {},
      taken: { damage: 0, hits: 0, blocked: 0 },
    });
  });

  it("sums damage by source, other by default", () => {
    recordCombatDamage("fire", 10, "fire_bolt");
    recordCombatDamage("fire", 4, "fire_bolt");
    recordCombatDamage("physical", 7, "melee");
    recordCombatDamage("frost", 2);
    expect(castTally().bySource).toEqual({
      fire_bolt: { damage: 14, hits: 2 },
      melee: { damage: 7, hits: 1 },
      other: { damage: 2, hits: 1 },
    });
    resetCombatTally();
    expect(castTally().bySource).toEqual({});
  });

  it("counts hits on the player and aegis blocks", () => {
    recordPlayerHit(7);
    recordPlayerHit(3);
    recordPlayerHit(0);
    recordPlayerHit(0, true);
    const t = castTally();
    expect(t.taken).toEqual({ damage: 10, hits: 2, blocked: 1 });
    t.taken.hits = 0;
    expect(castTally().taken.hits).toBe(2);
    resetCombatTally();
    expect(castTally().taken).toEqual({ damage: 0, hits: 0, blocked: 0 });
  });
});
