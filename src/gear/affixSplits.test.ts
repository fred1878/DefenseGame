import { afterEach, describe, expect, it, vi } from "vitest";
import {
  applyDamage,
  playerSpellHit,
  playerWeaponHit,
  type Damageable,
} from "../combat/rules/DamageSystem";
import { applyPlayerTuning, basePlayerTuning } from "../config/player";
import { gearFixture } from "../test/gearFixture";
import type {
  AffixDef,
  GearCatalog,
  GearEffectHost,
  SaveGear,
} from "./gearTypes";
import {
  applyGearLoadout,
  resetGearRuntime,
  setGearEffectHost,
} from "./gearRuntime";
import { planAffixSplits } from "./affixSplits";

const catalog = gearFixture();

function affix(id: string, effect: AffixDef["effect"], value = 20): AffixDef {
  return {
    id,
    label: id,
    position: "suffix",
    types: ["meleeWeapon"],
    weight: 1,
    pool: "mechanic",
    trigger: "hit",
    effect,
    tiers: [{ minItemLevel: 1, min: value, max: value }],
  };
}

function withAffixes(...defs: AffixDef[]): GearCatalog {
  return {
    ...catalog,
    affixes: {
      ...catalog.affixes,
      ...Object.fromEntries(defs.map((d) => [d.id, d])),
    },
  };
}

/** One equipped blade carrying every listed affix, so rows stack on one hit. */
function gearWith(...rows: Array<[string, number]>): SaveGear {
  return {
    items: [
      {
        uid: 1,
        baseId: "blade",
        rarity: "common" as const,
        itemLevel: 1,
        affixes: rows.map(([id, value]) => ({ id, value })),
      },
    ],
    equipped: rows.length > 0 ? { meleeWeapon: 1 } : {},
    nextUid: 2,
  };
}

function target(hp = 1000): Damageable & { hits: string[] } {
  const hits: string[] = [];
  return {
    id: "e1",
    hp,
    maxHp: hp,
    alive: true,
    team: "enemy",
    hits,
    onDamaged: (_amount, hit) => hits.push(hit.type),
  };
}

/** Effect host whose only live surface is the splash's damage sink. */
function host(neighbours: string[]): {
  host: GearEffectHost;
  damageEnemy: ReturnType<typeof vi.fn>;
} {
  const damageEnemy = vi.fn();
  return {
    damageEnemy,
    host: {
      playerPosition: () => ({ x: 0, y: 0 }),
      enemiesNear: () => neighbours,
      damageEnemy: (id, amount, type) => damageEnemy(id, amount, type),
      isChilled: () => false,
      isBurning: () => false,
      applyStun: () => {},
      showArc: () => {},
      showAuraPulse: () => {},
      showDetonation: () => {},
    },
  };
}

const GAIN_WEAPON = affix("brand_gain_weapon", {
  split: "gain",
  from: "physical",
  to: "fire",
  scope: "weapon",
});

const GAIN_ANY = affix("brand_gain_any", {
  split: "gain",
  from: "physical",
  to: "fire",
  scope: "any",
});

const CONVERT = affix(
  "brand_convert",
  {
    split: "convert",
    from: "physical",
    to: "fire",
  },
  50,
);

afterEach(() => {
  resetGearRuntime();
  // Crits off: the damage figures below assume no crit roll (see
  // `DamageSystem.test.ts`).
  applyPlayerTuning({ ...basePlayerTuning(), critChancePct: 0 });
  vi.restoreAllMocks();
});

describe("gain affix", () => {
  it("adds the element on top of physical damage, weapon hits only in gen 1", () => {
    applyGearLoadout(
      gearWith(["brand_gain_weapon", 20]),
      withAffixes(GAIN_WEAPON),
    );
    const enemy = target();
    applyDamage(enemy, playerWeaponHit(100, "slashing", "melee"));
    // 100 physical kept whole + 20 % of it copied as fire.
    expect(enemy.hp).toBe(880);
    expect(enemy.hits).toEqual(["slashing", "fire"]);

    const spellTarget = target();
    applyDamage(spellTarget, playerSpellHit(100, "impact", "instant"));
    // Generation 1's scope is weapon hits: a spell gains nothing.
    expect(spellTarget.hp).toBe(900);
    expect(spellTarget.hits).toEqual(["impact"]);
  });

  it("counts every physical hit in gen 2", () => {
    applyGearLoadout(gearWith(["brand_gain_any", 20]), withAffixes(GAIN_ANY));
    const enemy = target();
    applyDamage(enemy, playerSpellHit(100, "piercing", "instant"));
    expect(enemy.hp).toBe(880);
    expect(enemy.hits).toEqual(["piercing", "fire"]);
  });

  it("reads the gain base before conversion, so the two compose", () => {
    applyGearLoadout(
      gearWith(["brand_convert", 50], ["brand_gain_any", 20]),
      withAffixes(CONVERT, GAIN_ANY),
    );
    const enemy = target();
    applyDamage(enemy, playerWeaponHit(100, "slashing", "melee"));
    // 50 moves to fire and 50 stays physical (conversion is total-neutral);
    // the gain is 20 % of the pre-conversion 100, so 20 fire on top.
    expect(enemy.hp).toBe(880);
    expect(enemy.hits).toEqual(["slashing", "fire", "fire"]);
  });

  it("splashes half of a gen-3 gain onto the nearest other enemy", () => {
    const splashing = affix("brand_gain_splash", {
      split: "gain",
      from: "physical",
      to: "fire",
      scope: "any",
      splashPct: 50,
      radiusWu: 150,
    });
    const { host: fakeHost, damageEnemy } = host(["e2"]);
    setGearEffectHost(fakeHost);
    applyGearLoadout(
      gearWith(["brand_gain_splash", 20]),
      withAffixes(splashing),
    );
    applyDamage(target(), playerWeaponHit(100, "slashing", "melee"));
    // 20 gained → 10 splashed, never onto the original victim.
    expect(damageEnemy).toHaveBeenCalledTimes(1);
    expect(damageEnemy).toHaveBeenCalledWith("e2", 10, "fire");
  });

  it("inherits the parent's crit instead of rolling its own", () => {
    applyGearLoadout(gearWith(["brand_gain_any", 20]), withAffixes(GAIN_ANY));
    applyPlayerTuning({
      ...basePlayerTuning(),
      critChancePct: 100,
      critDamagePct: 50,
    });
    const rng = vi.spyOn(Math, "random").mockReturnValue(0);
    const enemy = target();
    applyDamage(enemy, playerWeaponHit(100, "slashing", "melee"));
    // 100 crits to 150 physical; the 20 gain inherits the same 1.5×, not a
    // second roll (one RNG draw for the whole swing).
    expect(enemy.hp).toBe(1000 - 180);
    expect(enemy.hits).toEqual(["slashing", "fire"]);
    expect(rng).toHaveBeenCalledTimes(1);
  });

  it("does not chain: a converted hit never gains again", () => {
    applyGearLoadout(
      gearWith(["brand_convert", 50], ["brand_gain_any", 20]),
      withAffixes(CONVERT, GAIN_ANY),
    );
    const enemy = target();
    applyDamage(enemy, playerWeaponHit(100, "slashing", "melee"));
    // One gain only: a chained gain would take another 20 off.
    expect(enemy.hp).toBe(880);
  });
});

describe("planAffixSplits", () => {
  const fireGain = {
    kind: "gain" as const,
    to: "fire" as const,
    pct: 20,
    scope: "any" as const,
  };
  const twoConversions = [
    { kind: "convert" as const, to: "fire" as const, pct: 60 },
    { kind: "convert" as const, to: "frost" as const, pct: 60 },
  ];

  it("caps the converted share at 100 % in row order", () => {
    const plan = planAffixSplits(twoConversions, "weapon", 100, () => 1)!;
    expect(plan.converts).toEqual([
      { type: "fire", pct: 60 },
      { type: "frost", pct: 40 },
    ]);
  });

  it("scales a gain by the element multiplier and ignores weapon-only rows off-weapon", () => {
    const scaled = planAffixSplits([fireGain], "weapon", 100, () => 1.5)!;
    expect(scaled.gains).toEqual([{ type: "fire", amount: 30 }]);
    expect(
      planAffixSplits(
        [{ ...fireGain, scope: "weapon" }],
        "spell",
        100,
        () => 1,
      ),
    ).toBeNull();
  });
});
