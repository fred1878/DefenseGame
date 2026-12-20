import { afterEach, describe, expect, it, vi } from "vitest";
import type { Damageable } from "../combat/rules/DamageSystem";
import {
  applyDamage,
  playerTalentHit,
  playerThornsHit,
  playerWeaponHit,
  playerSpellHit,
  structureHit,
  enemyHit,
  worldHit,
  setDamageDealtModifier,
  setPlayerHitResolver,
} from "../combat/rules/DamageSystem";
import { gearFixture } from "../test/gearFixture";
import {
  applyThorns,
  GearMechanicsRuntime,
  mergeMechanics,
  withMechanicSource,
} from "./gearMechanics";
import { displayItemLevel } from "./gearText";
import type {
  ActiveAbilityDef,
  GearEffectHost,
  GearMechanic,
} from "./gearTypes";
import { resolveItem } from "./itemStats";

function target(team: "player" | "enemy", hp = 100): Damageable {
  return { id: `${team}-1`, hp, maxHp: hp, alive: true, team };
}

/** Any player-dealt hit: the damage rows only care who dealt it. */
const playerHit = () => playerTalentHit(1, "impact", "instant");

afterEach(() => {
  setDamageDealtModifier(null);
  setPlayerHitResolver(null);
});

/**
 * The documented stacking rule per kind (`docs/ITEMS.md` §9 "Stacks"). Keyed
 * by kind, so a new mechanic fails to compile until its rule and doc row exist.
 */
const MERGE_RULES: Record<
  GearMechanic["kind"],
  { rows: GearMechanic[]; merged: GearMechanic[] }
> = {
  thorns: {
    rows: [
      { kind: "thorns", flat: 3 },
      { kind: "thorns", flat: 4 },
    ],
    merged: [{ kind: "thorns", flat: 7 }],
  },
  aegis: {
    rows: [
      { kind: "aegis", cooldownMs: 8000, charges: 2 },
      { kind: "aegis", cooldownMs: 5000 },
    ],
    merged: [{ kind: "aegis", cooldownMs: 5000, charges: 3 }],
  },
  spellEcho: {
    rows: [
      { kind: "spellEcho", chancePct: 60, powerPct: 40 },
      { kind: "spellEcho", chancePct: 60, powerPct: 30 },
    ],
    merged: [{ kind: "spellEcho", chancePct: 99, powerPct: 70 }],
  },
  execute: {
    rows: [
      { kind: "execute", belowPct: 60, bonusPct: 20 },
      { kind: "execute", belowPct: 60, bonusPct: 35 },
    ],
    merged: [{ kind: "execute", belowPct: 100, bonusPct: 55 }],
  },
  momentum: {
    rows: [
      { kind: "momentum", perStackPct: 4, maxStacks: 5, durationMs: 4000 },
      { kind: "momentum", perStackPct: 5, maxStacks: 6, durationMs: 3000 },
    ],
    merged: [
      { kind: "momentum", perStackPct: 9, maxStacks: 11, durationMs: 4000 },
    ],
  },
  wallbond: {
    rows: [
      { kind: "wallbond", rangeWu: 100, damagePct: 10 },
      { kind: "wallbond", rangeWu: 150, damagePct: 5 },
    ],
    merged: [{ kind: "wallbond", rangeWu: 150, damagePct: 15 }],
  },
  flurry: {
    rows: [
      {
        kind: "flurry",
        weapon: "melee",
        perStackPct: 3,
        maxStacks: 4,
        durationMs: 3000,
      },
      {
        kind: "flurry",
        weapon: "melee",
        perStackPct: 2,
        maxStacks: 2,
        durationMs: 5000,
      },
    ],
    merged: [
      {
        kind: "flurry",
        weapon: "melee",
        perStackPct: 5,
        maxStacks: 6,
        durationMs: 5000,
      },
    ],
  },
  killHeal: {
    rows: [
      { kind: "killHeal", healPct: 2 },
      { kind: "killHeal", healPct: 3 },
    ],
    merged: [{ kind: "killHeal", healPct: 5 }],
  },
  killRefund: {
    rows: [
      { kind: "killRefund", ms: 500 },
      { kind: "killRefund", ms: 250 },
    ],
    merged: [{ kind: "killRefund", ms: 750 }],
  },
  thermalShock: {
    rows: [
      {
        kind: "thermalShock",
        damageType: "fire",
        bonusPct: 20,
        stunMs: 700,
        cooldownMs: 6000,
        buffMs: 1500,
      },
      {
        kind: "thermalShock",
        damageType: "fire",
        bonusPct: 10,
        stunMs: 900,
        cooldownMs: 4000,
        buffMs: 2000,
      },
      {
        kind: "thermalShock",
        damageType: "frost",
        bonusPct: 15,
        stunMs: 500,
        cooldownMs: 8000,
      },
    ],
    merged: [
      {
        kind: "thermalShock",
        damageType: "fire",
        bonusPct: 30,
        stunMs: 900,
        cooldownMs: 4000,
        buffMs: 2000,
      },
      {
        kind: "thermalShock",
        damageType: "frost",
        bonusPct: 15,
        stunMs: 500,
        cooldownMs: 8000,
      },
    ],
  },
  stormchain: {
    rows: [
      {
        kind: "stormchain",
        everyHits: 4,
        damage: 10,
        jumps: 2,
        rangeWu: 120,
        damageType: "lightning",
      },
      {
        kind: "stormchain",
        everyHits: 3,
        damage: 5,
        jumps: 3,
        rangeWu: 150,
        damageType: "lightning",
      },
    ],
    merged: [
      {
        kind: "stormchain",
        damageType: "lightning",
        damage: 15,
        everyHits: 3,
        jumps: 3,
        rangeWu: 150,
      },
    ],
  },
  riposte: {
    rows: [
      { kind: "riposte", charges: 1, bonusPct: 20, durationMs: 2000 },
      { kind: "riposte", charges: 2, bonusPct: 40, durationMs: 4000 },
    ],
    merged: [{ kind: "riposte", charges: 3, bonusPct: 60, durationMs: 4000 }],
  },
  soulflare: {
    rows: [
      {
        kind: "soulflare",
        damagePctMaxHp: 20,
        radiusWu: 100,
        damageType: "fire",
        cooldownMs: 5000,
      },
      {
        kind: "soulflare",
        damagePctMaxHp: 5,
        radiusWu: 130,
        damageType: "fire",
        cooldownMs: 3000,
      },
    ],
    merged: [
      {
        kind: "soulflare",
        damageType: "fire",
        damagePctMaxHp: 25,
        radiusWu: 130,
        cooldownMs: 3000,
      },
    ],
  },
  arcAura: {
    rows: [
      {
        kind: "arcAura",
        intervalMs: 1500,
        damage: 5,
        radiusWu: 90,
        damageType: "lightning",
      },
      {
        kind: "arcAura",
        intervalMs: 900,
        damage: 4,
        radiusWu: 160,
        damageType: "lightning",
      },
    ],
    merged: [
      {
        kind: "arcAura",
        damageType: "lightning",
        damage: 9,
        intervalMs: 900,
        radiusWu: 160,
      },
    ],
  },
  conditionDamage: {
    rows: [
      {
        kind: "conditionDamage",
        condition: { kind: "belowHpPct", pct: 30 },
        damagePct: 20,
      },
      {
        kind: "conditionDamage",
        condition: { kind: "belowHpPct", pct: 30 },
        damagePct: 15,
      },
      {
        kind: "conditionDamage",
        condition: { kind: "nearWall" },
        damagePct: 10,
      },
    ],
    merged: [
      {
        kind: "conditionDamage",
        condition: { kind: "belowHpPct", pct: 30 },
        damagePct: 35,
      },
      {
        kind: "conditionDamage",
        condition: { kind: "nearWall" },
        damagePct: 10,
      },
    ],
  },
};

describe("kill effects", () => {
  const rally: ActiveAbilityDef = {
    id: "rally",
    name: "Rally",
    cooldownMs: 5000,
    effect: { kind: "rally", healPct: 0, attackSpeedPct: 0, durationMs: 1000 },
  };

  it("shaves kill-refund milliseconds off every active cooldown", () => {
    const rt = new GearMechanicsRuntime();
    rt.configure([{ kind: "killRefund", ms: 1000 }], [rally]);
    expect(rt.useActive(0, target("player"), "rally")).not.toBeNull();
    expect(rt.activeCooldownRemaining(0, "rally")).toBe(5000);
    rt.enemyKilled(1000);
    expect(rt.activeCooldownRemaining(1000, "rally")).toBe(3000);
    // A kill never pushes a cooldown past ready.
    rt.enemyKilled(3900);
    expect(rt.activeCooldownRemaining(3900, "rally")).toBe(0);
  });

  it("exposes the summed kill-heal percent", () => {
    const rt = new GearMechanicsRuntime();
    rt.configure(
      [
        { kind: "killHeal", healPct: 2 },
        { kind: "killHeal", healPct: 3 },
      ],
      null,
    );
    expect(rt.killHealPct).toBe(5);
  });
});

describe("conditional damage", () => {
  it("applies only while the player-HP condition holds", () => {
    const rt = new GearMechanicsRuntime();
    rt.configure(
      [
        {
          kind: "conditionDamage",
          condition: { kind: "belowHpPct", pct: 30 },
          damagePct: 50,
        },
      ],
      null,
    );
    const enemy = target("enemy");
    expect(
      rt.damageDealtMult(enemy, playerHit(), { playerHpPct: 30 }),
    ).toBeCloseTo(1.5);
    expect(rt.damageDealtMult(enemy, playerHit(), { playerHpPct: 31 })).toBe(1);
    // No resolvable player: a conditional row is not free damage.
    expect(rt.damageDealtMult(enemy, playerHit())).toBe(1);
  });

  it("reads the struck target's own HP for a target-below condition", () => {
    const rt = new GearMechanicsRuntime();
    rt.configure(
      [
        {
          kind: "conditionDamage",
          condition: { kind: "targetBelowHpPct", pct: 40 },
          damagePct: 20,
        },
      ],
      null,
    );
    const low = target("enemy", 100);
    low.hp = 30;
    expect(rt.damageDealtMult(low, playerHit())).toBeCloseTo(1.2);
    expect(rt.damageDealtMult(target("enemy", 100), playerHit())).toBe(1);
  });

  it("uses the scene's wall proximity for the wall conditions", () => {
    const rt = new GearMechanicsRuntime();
    rt.configure(
      [
        {
          kind: "conditionDamage",
          condition: { kind: "nearWall" },
          damagePct: 10,
        },
      ],
      null,
    );
    const enemy = target("enemy");
    expect(rt.damageDealtMult(enemy, playerHit())).toBe(1);
    rt.setNearWall(true);
    expect(rt.damageDealtMult(enemy, playerHit())).toBeCloseTo(1.1);
  });

  it("never touches a hit on anything but an enemy", () => {
    const rt = new GearMechanicsRuntime();
    rt.configure(
      [
        {
          kind: "conditionDamage",
          condition: { kind: "nearWall" },
          damagePct: 50,
        },
      ],
      null,
    );
    rt.setNearWall(true);
    expect(rt.damageDealtMult(target("player"), playerHit())).toBe(1);
    // Thorns is the player's damage too, so it rides the same multipliers.
    expect(
      rt.damageDealtMult(target("enemy"), playerThornsHit(1, "impact")),
    ).toBeCloseTo(1.5);
  });
});

function fakeHost(overrides: Partial<GearEffectHost> = {}): GearEffectHost {
  return {
    playerPosition: () => ({ x: 0, y: 0 }),
    enemiesNear: () => [],
    damageEnemy: () => {},
    isChilled: () => false,
    isBurning: () => false,
    applyStun: () => {},
    showArc: () => {},
    showAuraPulse: () => {},
    showDetonation: () => {},
    ...overrides,
  };
}

describe("reaction mechanics", () => {
  it("reacts fire into a chilled enemy, stuns it, and cools down per enemy", () => {
    const applyStun = vi.fn();
    const rt = new GearMechanicsRuntime();
    rt.configure(
      [
        {
          kind: "thermalShock",
          damageType: "fire",
          bonusPct: 25,
          stunMs: 700,
          cooldownMs: 6000,
        },
      ],
      null,
    );
    rt.setEffectHost(fakeHost({ isChilled: () => true, applyStun }));
    const enemy = target("enemy");
    expect(
      rt.damageDealtMult(enemy, playerWeaponHit(10, "fire", "melee")),
    ).toBeCloseTo(1.25);
    expect(applyStun).toHaveBeenCalledWith("enemy-1", 700);
    // Inside the per-enemy cooldown the reaction cannot fire again.
    expect(
      rt.damageDealtMult(enemy, playerWeaponHit(10, "fire", "melee")),
    ).toBe(1);
    // A different enemy still reacts.
    const other: Damageable = {
      id: "enemy-2",
      hp: 100,
      maxHp: 100,
      alive: true,
      team: "enemy",
    };
    expect(
      rt.damageDealtMult(other, playerWeaponHit(10, "fire", "melee")),
    ).toBeCloseTo(1.25);
  });

  it("only reacts the element it authors and the state it needs", () => {
    const rt = new GearMechanicsRuntime();
    rt.configure(
      [
        {
          kind: "thermalShock",
          damageType: "frost",
          bonusPct: 30,
          stunMs: 500,
          cooldownMs: 1000,
        },
      ],
      null,
    );
    rt.setEffectHost(fakeHost({ isBurning: () => true }));
    const enemy = target("enemy");
    // A fire hit is not this row's element.
    expect(
      rt.damageDealtMult(enemy, playerWeaponHit(10, "fire", "melee")),
    ).toBe(1);
    expect(
      rt.damageDealtMult(enemy, playerWeaponHit(10, "frost", "melee")),
    ).toBeCloseTo(1.3);
  });

  it("holds a fire reaction's bonus on later hits instead of the reacting tick", () => {
    const rt = new GearMechanicsRuntime();
    rt.configure(
      [
        {
          kind: "thermalShock",
          damageType: "fire",
          bonusPct: 40,
          stunMs: 700,
          cooldownMs: 5000,
          buffMs: 2000,
        },
      ],
      null,
    );
    rt.setEffectHost(fakeHost({ isChilled: () => true }));
    const enemy = target("enemy");
    // The trigger is the tiny fire DoT tick and is not itself boosted.
    expect(rt.damageDealtMult(enemy, playerSpellHit(1.5, "fire", "dot"))).toBe(
      1,
    );
    // Every hit inside the window carries the bonus, whatever its element.
    rt.tick(1);
    expect(
      rt.damageDealtMult(enemy, playerWeaponHit(10, "impact", "melee")),
    ).toBeCloseTo(1.4);
    expect(
      rt.damageDealtMult(enemy, playerSpellHit(1.5, "fire", "dot")),
    ).toBeCloseTo(1.4);
    // The window closes on its own.
    rt.tick(2000);
    expect(
      rt.damageDealtMult(enemy, playerWeaponHit(10, "impact", "melee")),
    ).toBe(1);
  });

  it("banks one riposte charge on a hit taken and spends it on a weapon hit", () => {
    const rt = new GearMechanicsRuntime();
    rt.configure(
      [{ kind: "riposte", charges: 1, bonusPct: 50, durationMs: 1000 }],
      null,
    );
    const enemy = target("enemy");
    expect(
      rt.damageDealtMult(enemy, playerWeaponHit(10, "impact", "melee")),
    ).toBe(1);
    rt.playerHit(100);
    expect(
      rt.damageDealtMult(enemy, playerWeaponHit(10, "impact", "melee")),
    ).toBeCloseTo(1.5);
    // The charge is spent.
    expect(
      rt.damageDealtMult(enemy, playerWeaponHit(10, "impact", "melee")),
    ).toBe(1);
    // A banked charge also lapses with its window.
    rt.playerHit(200);
    rt.tick(1500);
    expect(
      rt.damageDealtMult(enemy, playerWeaponHit(10, "impact", "melee")),
    ).toBe(1);
  });

  it("reports aegis charges and their recharge clock", () => {
    const rt = new GearMechanicsRuntime();
    expect(rt.hudWindows(0)).toEqual({
      aegis: null,
      riposte: null,
      thermalShock: null,
    });
    rt.configure([{ kind: "aegis", cooldownMs: 4000, charges: 2 }], null);
    expect(rt.hudWindows(100).aegis).toEqual({
      charges: 2,
      maxCharges: 2,
      cooldownMs: 4000,
      rechargeMs: 0,
    });
    // A spent charge starts its timer and keeps the tile on countdown.
    rt.playerHit(100);
    expect(rt.hudWindows(1100).aegis).toEqual({
      charges: 1,
      maxCharges: 2,
      cooldownMs: 4000,
      rechargeMs: 3000,
    });
    // At the recharge instant the charge returns and the clock clears.
    expect(rt.hudWindows(4100).aegis).toEqual({
      charges: 2,
      maxCharges: 2,
      cooldownMs: 4000,
      rechargeMs: 0,
    });
  });

  it("reports riposte charges only while their counter window is open", () => {
    const rt = new GearMechanicsRuntime();
    rt.configure(
      [{ kind: "riposte", charges: 2, bonusPct: 30, durationMs: 2000 }],
      null,
    );
    expect(rt.hudWindows(0).riposte).toBeNull();
    rt.playerHit(100);
    expect(rt.hudWindows(100).riposte).toEqual({
      charges: 1,
      maxCharges: 2,
      bonusPct: 30,
      remainingMs: 2000,
      durationMs: 2000,
    });
    rt.playerHit(300);
    expect(rt.hudWindows(600).riposte).toMatchObject({
      charges: 2,
      remainingMs: 1700,
    });
    expect(rt.hudWindows(2301).riposte).toBeNull();
  });

  it("reports a timed thermal-shock window while it is open", () => {
    const rt = new GearMechanicsRuntime();
    rt.configure(
      [
        {
          kind: "thermalShock",
          damageType: "fire",
          bonusPct: 40,
          stunMs: 700,
          cooldownMs: 5000,
          buffMs: 2000,
        },
        {
          kind: "thermalShock",
          damageType: "frost",
          bonusPct: 0,
          stunMs: 0,
          cooldownMs: 5000,
          buffMs: 1000,
        },
      ],
      null,
    );
    rt.setEffectHost(
      fakeHost({ isChilled: () => true, isBurning: () => true }),
    );
    const enemy = target("enemy");
    expect(rt.hudWindows(0).thermalShock).toBeNull();
    rt.damageDealtMult(enemy, playerSpellHit(1.5, "fire", "dot"));
    expect(rt.hudWindows(0).thermalShock).toEqual({
      bonusPct: 40,
      remainingMs: 2000,
      durationMs: 2000,
    });
    expect(rt.hudWindows(1999).thermalShock).not.toBeNull();
    expect(rt.hudWindows(2000).thermalShock).toBeNull();
    // A zero-bonus window has nothing to show.
    const other: Damageable = {
      id: "enemy-3",
      hp: 100,
      maxHp: 100,
      alive: true,
      team: "enemy",
    };
    rt.damageDealtMult(other, playerSpellHit(1.5, "frost", "dot"));
    expect(rt.hudWindows(0).thermalShock).toBeNull();
  });

  it("fills and resets the stormchain meter", () => {
    const rt = new GearMechanicsRuntime();
    rt.configure(
      [
        {
          kind: "stormchain",
          everyHits: 2,
          damage: 12,
          jumps: 3,
          rangeWu: 100,
          damageType: "lightning",
        },
      ],
      null,
    );
    expect(rt.consumeStormchain(0)).toBeNull();
    expect(rt.consumeStormchain(100)).toEqual({
      damage: 12,
      jumps: 3,
      rangeWu: 100,
      damageType: "lightning",
    });
    expect(rt.consumeStormchain(200)).toBeNull();
  });

  it("opens one soulflare window per cooldown", () => {
    const rt = new GearMechanicsRuntime();
    rt.configure(
      [
        {
          kind: "soulflare",
          damagePctMaxHp: 25,
          radiusWu: 120,
          damageType: "fire",
          cooldownMs: 4000,
        },
      ],
      null,
    );
    expect(rt.consumeSoulflare(0)).toEqual({
      damagePctMaxHp: 25,
      radiusWu: 120,
      damageType: "fire",
    });
    expect(rt.consumeSoulflare(3999)).toBeNull();
    expect(rt.consumeSoulflare(4000)).toEqual({
      damagePctMaxHp: 25,
      radiusWu: 120,
      damageType: "fire",
    });
  });

  it("pulses an arc aura on its interval at nearby enemies", () => {
    const damageEnemy = vi.fn();
    const showAuraPulse = vi.fn();
    const rt = new GearMechanicsRuntime();
    rt.configure(
      [
        {
          kind: "arcAura",
          intervalMs: 1000,
          damage: 7,
          radiusWu: 120,
          damageType: "lightning",
        },
      ],
      null,
    );
    rt.setEffectHost(
      fakeHost({ enemiesNear: () => ["a", "b"], damageEnemy, showAuraPulse }),
    );
    rt.tick(0);
    expect(damageEnemy).not.toHaveBeenCalled();
    rt.tick(1000);
    expect(damageEnemy).toHaveBeenCalledTimes(2);
    expect(damageEnemy).toHaveBeenCalledWith("a", 7, "lightning");
    // The pulse draws its real reach, even with no enemy in it.
    expect(showAuraPulse).toHaveBeenCalledWith(0, 0, 120, "lightning");
    rt.tick(1500);
    expect(damageEnemy).toHaveBeenCalledTimes(2);
    expect(showAuraPulse).toHaveBeenCalledTimes(1);
    rt.tick(2000);
    expect(damageEnemy).toHaveBeenCalledTimes(4);
  });
});

describe("documented merge rule per mechanic kind", () => {
  it.each(Object.entries(MERGE_RULES))(
    "merges %s by its documented rule",
    (_kind, rule) => {
      expect(mergeMechanics(rule.rows)).toEqual(rule.merged);
    },
  );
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
        durationMs: 4000,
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

  it("sums authored aegis charges and shares the fastest cooldown", () => {
    const merged = mergeMechanics([
      { kind: "aegis", cooldownMs: 8000, charges: 2 },
      { kind: "aegis", cooldownMs: 5000 },
    ]);
    expect(merged).toEqual([{ kind: "aegis", cooldownMs: 5000, charges: 3 }]);
  });

  it("caps a summed spell-echo chance at 99%", () => {
    const merged = mergeMechanics([
      { kind: "spellEcho", chancePct: 60, powerPct: 40 },
      { kind: "spellEcho", chancePct: 60, powerPct: 30 },
    ]);
    expect(merged[0]).toEqual({
      kind: "spellEcho",
      chancePct: 99,
      powerPct: 70,
    });
  });

  it("keeps each source's flurry and momentum as its own row", () => {
    const merged = mergeMechanics([
      {
        kind: "flurry",
        weapon: "melee",
        perStackPct: 3,
        maxStacks: 4,
        durationMs: 3000,
        source: "7",
      },
      {
        kind: "flurry",
        weapon: "melee",
        perStackPct: 2,
        maxStacks: 2,
        durationMs: 5000,
        source: "9",
      },
      {
        kind: "momentum",
        perStackPct: 4,
        maxStacks: 5,
        durationMs: 4000,
        source: "7",
      },
      {
        kind: "momentum",
        perStackPct: 1,
        maxStacks: 3,
        durationMs: 2000,
        source: "9",
      },
    ]);
    expect(merged).toEqual([
      {
        kind: "momentum",
        perStackPct: 4,
        maxStacks: 5,
        durationMs: 4000,
        source: "7",
      },
      {
        kind: "momentum",
        perStackPct: 1,
        maxStacks: 3,
        durationMs: 2000,
        source: "9",
      },
      {
        kind: "flurry",
        weapon: "melee",
        perStackPct: 3,
        maxStacks: 4,
        durationMs: 3000,
        source: "7",
      },
      {
        kind: "flurry",
        weapon: "melee",
        perStackPct: 2,
        maxStacks: 2,
        durationMs: 5000,
        source: "9",
      },
    ]);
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

  it("stacks an item's flurry and a talent's flurry on separate timers", () => {
    const rt = new GearMechanicsRuntime();
    rt.configure([flurry], null, [
      {
        id: "flurryMelee@talent",
        perStackPct: 2,
        maxStacks: 5,
        durationMs: 4000,
        trigger: "meleeHit",
      },
    ]);
    rt.weaponHit(0, "melee");
    rt.weaponHit(100, "melee");
    expect(rt.buffStacks("flurryMelee", 100)).toBe(2);
    expect(rt.buffStacks("flurryMelee@talent", 100)).toBe(2);
    // 2 stacks of 5% from the item, 2 of 2% from the talent.
    expect(rt.attackSpeedBonus).toBe(14);
    // The item's 1 s window lapses first; the talent's 4 s stacks stay.
    expect(rt.tick(1200)).toBe(true);
    expect(rt.buffStacks("flurryMelee", 1200)).toBe(0);
    expect(rt.attackSpeedBonus).toBe(4);
  });

  it("keeps two items' flurry on their own stacks and timers", () => {
    const rt = new GearMechanicsRuntime();
    rt.configure(
      [
        { ...flurry, source: "7" },
        {
          ...flurry,
          perStackPct: 2,
          maxStacks: 2,
          durationMs: 5000,
          source: "9",
        },
      ],
      null,
    );
    rt.weaponHit(0, "melee");
    expect(rt.buffStacks("flurryMelee@7", 0)).toBe(1);
    expect(rt.buffStacks("flurryMelee@9", 0)).toBe(1);
    expect(rt.attackSpeedBonus).toBe(7);
    rt.tick(1000);
    expect(rt.buffStacks("flurryMelee@7", 1000)).toBe(0);
    expect(rt.buffStacks("flurryMelee@9", 1000)).toBe(1);
    expect(rt.attackSpeedBonus).toBe(2);
  });

  it("keeps two momentum sources on their own stacks and timers", () => {
    const rt = new GearMechanicsRuntime();
    rt.configure(
      [
        {
          kind: "momentum",
          perStackPct: 3,
          maxStacks: 5,
          durationMs: 2000,
          source: "7",
        },
        {
          kind: "momentum",
          perStackPct: 1,
          maxStacks: 2,
          durationMs: 6000,
          source: "9",
        },
      ],
      null,
    );
    rt.enemyKilled(0);
    rt.enemyKilled(1000);
    expect(rt.attackSpeedBonus).toBe(8);
    // Only the short source's stacks lapse; the long one keeps its own two.
    rt.tick(3100);
    expect(rt.attackSpeedBonus).toBe(2);
  });

  it("banks a talent-only momentum buff on kills", () => {
    const rt = new GearMechanicsRuntime();
    rt.configure([], null, [
      {
        id: "momentum@talent",
        perStackPct: 3,
        maxStacks: 5,
        durationMs: 6000,
        trigger: "kill",
      },
    ]);
    rt.enemyKilled(0);
    rt.enemyKilled(100);
    expect(rt.attackSpeedBonus).toBe(6);
    expect(rt.tick(6101)).toBe(true);
    expect(rt.attackSpeedBonus).toBe(0);
  });

  it("runs two active abilities on independent cooldowns", () => {
    const rt = new GearMechanicsRuntime();
    rt.configure(
      [],
      [
        {
          id: "rally",
          name: "Rally",
          cooldownMs: 25000,
          effect: {
            kind: "rally",
            healPct: 12,
            attackSpeedPct: 25,
            durationMs: 6000,
          },
        },
        {
          id: "second_wind",
          name: "Second Wind",
          cooldownMs: 10000,
          effect: {
            kind: "rally",
            healPct: 10,
            attackSpeedPct: 10,
            durationMs: 2000,
          },
        },
      ],
    );
    expect(rt.activeAbilities.map((a) => a.id)).toEqual([
      "rally",
      "second_wind",
    ]);
    const player = target("player");
    player.hp = 50;
    expect(rt.useActive(0, player, "rally")?.healed).toBe(12);
    expect(rt.useActive(0, player, "second_wind")?.healed).toBe(10);
    expect(rt.activeCooldownRemaining(0, "rally")).toBe(25000);
    expect(rt.activeCooldownRemaining(0, "second_wind")).toBe(10000);
    expect(rt.useActive(0, player, "rally")).toBeNull();
    expect(rt.useActive(0, player, "second_wind")).toBeNull();
    expect(rt.attackSpeedBonus).toBe(35);
  });

  it("gives the spent charge back after one cooldown", () => {
    const rt = new GearMechanicsRuntime();
    rt.configure([{ kind: "aegis", cooldownMs: 5000 }], null);
    // A run starts full: the first hit is free and starts the recharge.
    expect(rt.playerHit(0).blocked).toBe(true);
    expect(rt.playerHit(1000).blocked).toBe(false);
    expect(rt.playerHit(4999).blocked).toBe(false);
    expect(rt.playerHit(5000).blocked).toBe(true);
    // Spent again at 5000, so the next one lands at 10000.
    expect(rt.playerHit(6000).blocked).toBe(false);
    expect(rt.playerHit(10000).blocked).toBe(true);
  });

  it("regenerates stacked charges back to back", () => {
    const rt = new GearMechanicsRuntime();
    rt.configure(
      [
        { kind: "aegis", cooldownMs: 5000 },
        { kind: "aegis", cooldownMs: 5000 },
      ],
      null,
    );
    expect(rt.playerHit(0).blocked).toBe(true);
    // The second charge is spent while the first is already regenerating.
    expect(rt.playerHit(100).blocked).toBe(true);
    expect(rt.playerHit(200).blocked).toBe(false);
    // 5000 brings one back and the next recharge starts at once (lands at 10000).
    expect(rt.playerHit(5000).blocked).toBe(true);
    expect(rt.playerHit(5100).blocked).toBe(false);
    expect(rt.playerHit(9999).blocked).toBe(false);
    expect(rt.playerHit(10000).blocked).toBe(true);
  });

  it("regenerates while idle, without waiting for a hit", () => {
    const rt = new GearMechanicsRuntime();
    rt.configure(
      [
        { kind: "aegis", cooldownMs: 5000 },
        { kind: "aegis", cooldownMs: 5000 },
      ],
      null,
    );
    rt.playerHit(0);
    rt.playerHit(100);
    rt.tick(5000);
    expect(rt.playerHit(5000).blocked).toBe(true);
    rt.tick(10000);
    expect(rt.playerHit(10001).blocked).toBe(true);
  });

  it("returns flat thorns damage for the caller to reflect", () => {
    const rt = new GearMechanicsRuntime();
    rt.configure([{ kind: "thorns", flat: 4 }], null);
    expect(rt.playerHit(0)).toEqual({ blocked: false, thorns: 4 });
  });

  it("still reflects thorns when aegis blocks the hit", () => {
    const rt = new GearMechanicsRuntime();
    rt.configure(
      [
        { kind: "aegis", cooldownMs: 5000 },
        { kind: "thorns", flat: 4 },
      ],
      null,
    );
    expect(rt.playerHit(0)).toEqual({ blocked: true, thorns: 4 });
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
    expect(rt.damageDealtMult(full, playerHit())).toBe(1);
    expect(rt.damageDealtMult(low, playerHit())).toBeCloseTo(1.4);
    rt.setNearWall(true);
    expect(rt.damageDealtMult(full, playerHit())).toBeCloseTo(1.2);
    expect(rt.damageDealtMult(low, playerHit())).toBeCloseTo(1.68);
    expect(rt.damageDealtMult(target("player"), playerHit())).toBe(1);
    expect(rt.damageDealtMult(low, playerThornsHit(1, "impact"))).toBeCloseTo(
      1.68,
    );
    // Fortify structures never get gear bonuses.
    expect(rt.damageDealtMult(low, structureHit(1, "impact", "instant"))).toBe(
      1,
    );
  });

  it("rally heals, buffs attack speed, then waits for its cooldown", () => {
    const rt = new GearMechanicsRuntime();
    rt.configure(
      [],
      [
        {
          id: "rally",
          name: "Rally",
          cooldownMs: 25000,
          effect: {
            kind: "rally",
            healPct: 12,
            attackSpeedPct: 25,
            durationMs: 6000,
          },
        },
      ],
    );
    const player = target("player");
    player.hp = 50;
    expect(rt.useActive(0, player)?.healed).toBe(12);
    expect(player.hp).toBe(62);
    expect(rt.attackSpeedBonus).toBe(25);
    expect(rt.useActive(1000, player)).toBeNull();
    expect(rt.activeCooldownRemaining(1000)).toBe(24000);
    // Stutter clears the active ability's cooldown too.
    rt.resetActiveCooldown();
    expect(rt.activeCooldownRemaining(1000)).toBe(0);
    rt.tick(7000);
    expect(rt.attackSpeedBonus).toBe(0);
  });
});

describe("damage hooks", () => {
  it("scales player damage and can block a hit on the player", () => {
    const enemy = target("enemy");
    const player = target("player");
    setDamageDealtModifier((t, hit) =>
      t.team === "enemy" ? hit.amount * 2 : hit.amount,
    );
    setPlayerHitResolver(() => ({ damage: 0 }));
    applyDamage(enemy, worldHit(10, "impact", "instant"));
    expect(enemy.hp).toBe(80);
    applyDamage(
      player,
      enemyHit(10, "impact", "weapon", "melee", { attackerId: "grunt" }),
    );
    expect(player.hp).toBe(100);
  });
});

describe("mutation gaps after the V8 audit", () => {
  it("tags only stacking mechanics with their source", () => {
    const flurry = {
      kind: "flurry" as const,
      weapon: "melee" as const,
      perStackPct: 4,
      maxStacks: 3,
      durationMs: 4000,
    };
    const momentum = {
      kind: "momentum" as const,
      perStackPct: 4,
      maxStacks: 3,
      durationMs: 4000,
    };
    const thorns = { kind: "thorns" as const, flat: 2 };
    expect(withMechanicSource(flurry, "uid")).toEqual({
      ...flurry,
      source: "uid",
    });
    expect(withMechanicSource(momentum, "uid")).toEqual({
      ...momentum,
      source: "uid",
    });
    expect(withMechanicSource(thorns, "uid")).toBe(thorns);
  });

  it("reports no change on a kill with no kill buffs", () => {
    const rt = new GearMechanicsRuntime();
    rt.configure([], null);
    expect(rt.enemyKilled(0)).toBe(false);
  });

  it("applies execute at exactly its HP threshold", () => {
    const rt = new GearMechanicsRuntime();
    rt.configure([{ kind: "execute", belowPct: 25, bonusPct: 40 }], null);
    const enemy = target("enemy", 100);
    enemy.hp = 25;
    expect(rt.damageDealtMult(enemy, playerHit())).toBeCloseTo(1.4);
  });

  it("falls back to the context HP share when target max HP is zero", () => {
    const rt = new GearMechanicsRuntime();
    rt.configure(
      [
        {
          kind: "conditionDamage",
          condition: { kind: "targetBelowHpPct", pct: 50 },
          damagePct: 10,
        },
      ],
      null,
    );
    const enemy: Damageable = {
      id: "enemy-1",
      hp: 0,
      maxHp: 0,
      alive: true,
      team: "enemy",
    };
    expect(
      rt.damageDealtMult(enemy, playerHit(), { targetHpPct: 10 }),
    ).toBeCloseTo(1.1);
  });

  it("does not trigger thermal shock from a thorns hit", () => {
    const applyStun = vi.fn();
    const rt = new GearMechanicsRuntime();
    rt.configure(
      [
        {
          kind: "thermalShock",
          damageType: "fire",
          bonusPct: 25,
          stunMs: 700,
          cooldownMs: 6000,
        },
      ],
      null,
    );
    rt.setEffectHost(fakeHost({ isChilled: () => true, applyStun }));
    expect(
      rt.damageDealtMult(target("enemy"), playerThornsHit(1, "fire")),
    ).toBe(1);
    expect(applyStun).not.toHaveBeenCalled();
  });

  it("keeps a riposte live through its final millisecond", () => {
    const rt = new GearMechanicsRuntime();
    rt.configure(
      [{ kind: "riposte", charges: 1, bonusPct: 50, durationMs: 1000 }],
      null,
    );
    rt.playerHit(100);
    rt.tick(1100);
    expect(
      rt.damageDealtMult(
        target("enemy"),
        playerWeaponHit(10, "impact", "melee"),
      ),
    ).toBeCloseTo(1.5);
  });

  it("does not fire onHealed when the player is already full", () => {
    const rt = new GearMechanicsRuntime();
    rt.configure(
      [],
      [
        {
          id: "rally",
          name: "Rally",
          cooldownMs: 8000,
          effect: {
            kind: "rally",
            healPct: 25,
            attackSpeedPct: 20,
            durationMs: 4000,
          },
        },
      ],
    );
    const onHealed = vi.fn();
    const player = { ...target("player", 100), onHealed };
    expect(rt.useActive(0, player)?.healed).toBe(0);
    expect(onHealed).not.toHaveBeenCalled();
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
    expect(displayItemLevel(resolved!)).toBe(6);
  });
});
