import { afterEach, describe, expect, it } from "vitest";
import type { Damageable } from "../combat/rules/DamageSystem";
import {
  applyDamage,
  setDamageDealtModifier,
  setPlayerHitResolver,
} from "../combat/rules/DamageSystem";
import { gearFixture } from "../test/gearFixture";
import {
  applyThorns,
  GearMechanicsRuntime,
  mergeMechanics,
} from "./gearMechanics";
import { itemDetailLines } from "./gearText";
import type { GearMechanic } from "./gearTypes";
import { resolveItem } from "./itemStats";

function target(team: "player" | "enemy", hp = 100): Damageable {
  return { id: `${team}-1`, hp, maxHp: hp, alive: true, team };
}

afterEach(() => {
  setDamageDealtModifier(null);
  setPlayerHitResolver(null);
});

describe("mergeMechanics", () => {
  it("adds every stacked value together", () => {
    const merged = mergeMechanics([
      { kind: "thorns", flat: 3 },
      { kind: "thorns", flat: 4 },
      { kind: "spellEcho", chancePct: 10, powerPct: 40 },
      { kind: "spellEcho", chancePct: 15, powerPct: 50 },
      { kind: "execute", belowPct: 20, bonusPct: 20 },
      { kind: "execute", belowPct: 30, bonusPct: 35 },
    ]);
    expect(merged).toEqual([
      { kind: "thorns", flat: 7 },
      { kind: "spellEcho", chancePct: 25, powerPct: 90 },
      { kind: "execute", belowPct: 50, bonusPct: 55 },
    ]);
  });

  it("adds one weapon's flurry field by field, not the other's", () => {
    const merged = mergeMechanics([
      {
        kind: "flurry",
        weapon: "melee",
        perStackPct: 4,
        maxStacks: 5,
        durationMs: 4000,
      },
      {
        kind: "flurry",
        weapon: "melee",
        perStackPct: 5,
        maxStacks: 6,
        durationMs: 3000,
      },
      {
        kind: "flurry",
        weapon: "ranged",
        perStackPct: 2,
        maxStacks: 2,
        durationMs: 2000,
      },
    ]);
    expect(merged).toEqual([
      {
        kind: "flurry",
        weapon: "melee",
        perStackPct: 9,
        maxStacks: 11,
        durationMs: 7000,
      },
      {
        kind: "flurry",
        weapon: "ranged",
        perStackPct: 2,
        maxStacks: 2,
        durationMs: 2000,
      },
    ]);
  });

  it("gives one aegis charge per stacked item", () => {
    const merged = mergeMechanics([
      { kind: "aegis", cooldownMs: 5000 },
      { kind: "aegis", cooldownMs: 4000 },
    ]);
    expect(merged).toEqual([{ kind: "aegis", cooldownMs: 4000, charges: 2 }]);
  });

  it("caps a summed spell-echo chance at 100%", () => {
    const merged = mergeMechanics([
      { kind: "spellEcho", chancePct: 60, powerPct: 40 },
      { kind: "spellEcho", chancePct: 60, powerPct: 30 },
    ]);
    expect(merged[0]).toEqual({
      kind: "spellEcho",
      chancePct: 100,
      powerPct: 70,
    });
  });
});

describe("GearMechanicsRuntime", () => {
  const flurry: GearMechanic = {
    kind: "flurry",
    weapon: "melee",
    perStackPct: 5,
    maxStacks: 3,
    durationMs: 1000,
  };

  it("stacks flurry attack speed on hits, up to the cap, then expires", () => {
    const rt = new GearMechanicsRuntime();
    rt.configure([flurry], null);
    expect(rt.attackSpeedBonus).toBe(0);
    rt.weaponHit(0, "melee");
    expect(rt.attackSpeedBonus).toBe(5);
    rt.weaponHit(100, "melee");
    rt.weaponHit(200, "melee");
    expect(rt.attackSpeedBonus).toBe(15);
    rt.weaponHit(300, "melee");
    expect(rt.attackSpeedBonus).toBe(15);
    expect(rt.tick(1500)).toBe(true);
    expect(rt.attackSpeedBonus).toBe(0);
  });

  it("keeps melee and ranged flurry on separate stacks", () => {
    const rt = new GearMechanicsRuntime();
    rt.configure([flurry, { ...flurry, weapon: "ranged" }], null);
    rt.weaponHit(0, "melee");
    expect(rt.buffStacks("flurryMelee", 0)).toBe(1);
    expect(rt.buffStacks("flurryRanged", 0)).toBe(0);
    expect(rt.attackSpeedBonus).toBe(5);
  });

  it("gains momentum stacks on kills", () => {
    const rt = new GearMechanicsRuntime();
    rt.configure(
      [{ kind: "momentum", perStackPct: 3, maxStacks: 5, durationMs: 6000 }],
      null,
    );
    rt.enemyKilled(0);
    rt.enemyKilled(100);
    expect(rt.attackSpeedBonus).toBe(6);
    expect(rt.tick(6100)).toBe(true);
    expect(rt.attackSpeedBonus).toBe(0);
  });

  it("merges talent stack defs into the same buffs as the items", () => {
    const rt = new GearMechanicsRuntime();
    rt.configure([flurry], null, [
      { id: "flurryMelee", perStackPct: 2, maxStacks: 5, durationMs: 4000 },
    ]);
    rt.weaponHit(0, "melee");
    expect(rt.buffStacks("flurryMelee", 0)).toBe(1);
    // 5% from the item, 2% from the talent, on one shared stack.
    expect(rt.attackSpeedBonus).toBe(7);
  });

  it("banks a talent-only momentum buff on kills", () => {
    const rt = new GearMechanicsRuntime();
    rt.configure([], null, [
      { id: "momentum", perStackPct: 3, maxStacks: 5, durationMs: 6000 },
    ]);
    rt.enemyKilled(0);
    rt.enemyKilled(100);
    expect(rt.attackSpeedBonus).toBe(6);
    expect(rt.tick(6101)).toBe(true);
    expect(rt.attackSpeedBonus).toBe(0);
  });

  it("ignores the first hit taken and re-arms after its cooldown", () => {
    const rt = new GearMechanicsRuntime();
    rt.configure([{ kind: "aegis", cooldownMs: 5000 }], null);
    expect(rt.playerHit(0).blocked).toBe(true);
    expect(rt.playerHit(1000).blocked).toBe(false);
    expect(rt.playerHit(2000).blocked).toBe(false);
    expect(rt.playerHit(6000).blocked).toBe(false);
    expect(rt.playerHit(11001).blocked).toBe(true);
  });

  it("spends aegis charges one hit at a time, then refills them", () => {
    const rt = new GearMechanicsRuntime();
    rt.configure(
      [
        { kind: "aegis", cooldownMs: 5000 },
        { kind: "aegis", cooldownMs: 5000 },
      ],
      null,
    );
    expect(rt.playerHit(0).blocked).toBe(true);
    expect(rt.playerHit(100).blocked).toBe(true);
    expect(rt.playerHit(200).blocked).toBe(false);
    expect(rt.playerHit(6000).blocked).toBe(true);
    expect(rt.playerHit(6100).blocked).toBe(true);
    expect(rt.playerHit(6200).blocked).toBe(false);
  });

  it("returns flat thorns damage for the caller to reflect", () => {
    const rt = new GearMechanicsRuntime();
    rt.configure([{ kind: "thorns", flat: 4 }], null);
    expect(rt.playerHit(0)).toEqual({ blocked: false, thorns: 4 });
  });

  it("thorns only retaliates against a melee attacker", () => {
    const rt = new GearMechanicsRuntime();
    rt.configure([{ kind: "thorns", flat: 4 }], null);
    const enemy = target("enemy");
    // Shots and lobbed blasts pass no attacker id, so nothing is reflected.
    applyThorns(undefined, rt.playerHit(0).thorns);
    expect(enemy.hp).toBe(100);
    applyThorns(enemy, rt.playerHit(100).thorns);
    expect(enemy.hp).toBe(96);
  });

  it("adds wallbond and execute damage on enemy targets only", () => {
    const rt = new GearMechanicsRuntime();
    rt.configure(
      [
        { kind: "wallbond", rangeWu: 200, damagePct: 20 },
        { kind: "execute", belowPct: 25, bonusPct: 40 },
      ],
      null,
    );
    const full = target("enemy", 100);
    const low = target("enemy", 100);
    low.hp = 20;
    expect(rt.damageDealtMult(full)).toBe(1);
    expect(rt.damageDealtMult(low)).toBeCloseTo(1.4);
    rt.setNearWall(true);
    expect(rt.damageDealtMult(full)).toBeCloseTo(1.2);
    expect(rt.damageDealtMult(low)).toBeCloseTo(1.68);
    expect(rt.damageDealtMult(target("player"))).toBe(1);
    expect(rt.damageDealtMult(low, "thorns")).toBe(1);
  });

  it("rally heals, buffs attack speed, then waits for its cooldown", () => {
    const rt = new GearMechanicsRuntime();
    rt.configure([], {
      id: "rally",
      name: "Rally",
      cooldownMs: 25000,
      effect: {
        kind: "rally",
        healPct: 12,
        attackSpeedPct: 25,
        durationMs: 6000,
      },
    });
    const player = target("player");
    player.hp = 50;
    expect(rt.useActive(0, player)?.healed).toBe(12);
    expect(player.hp).toBe(62);
    expect(rt.attackSpeedBonus).toBe(25);
    expect(rt.useActive(1000, player)).toBeNull();
    expect(rt.activeCooldownRemaining(1000)).toBe(24000);
    rt.tick(7000);
    expect(rt.attackSpeedBonus).toBe(0);
  });
});

describe("damage hooks", () => {
  it("scales player damage and can block a hit on the player", () => {
    const enemy = target("enemy");
    const player = target("player");
    setDamageDealtModifier((t, amount) =>
      t.team === "enemy" ? amount * 2 : amount,
    );
    setPlayerHitResolver(() => ({ damage: 0 }));
    applyDamage(enemy, 10, "physical");
    expect(enemy.hp).toBe(80);
    applyDamage(player, 10, "physical", undefined, "grunt");
    expect(player.hp).toBe(100);
  });
});

describe("unique item level", () => {
  it("shows the unique's own gate, not the level it rolled at", () => {
    const resolved = resolveItem(gearFixture(), {
      uid: 1,
      baseId: "blade",
      rarity: "legendary",
      itemLevel: 11,
      uniqueId: "flamebrand",
      affixes: [],
    });
    expect(resolved).not.toBeNull();
    expect(itemDetailLines(resolved!)[0]).toContain("item level 6");
  });
});
