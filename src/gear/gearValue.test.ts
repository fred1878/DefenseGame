import { describe, expect, it } from "vitest";
import { normalizeItems } from "../core/data/normalizeItems";
import { gearFixture, gearFixtureRaw } from "../test/gearFixture";
import { useTuning } from "../test/tuningFixture";
import type { GearCatalog, ItemInstance } from "./gearTypes";
import { gearValue, swapValue } from "./gearValue";
import { equipItem } from "./inventory";
import { armourReduction } from "./itemStats";

const catalog = gearFixture();

// Pin the knobs the score reads, so a shipped balance edit cannot move it.
useTuning("player", {
  maxHp: 100,
  meleeDamage: 10,
  rangedDamage: 6,
  critChancePct: 10,
  critDamagePct: 50,
  meleeStrikeRangeWu: 100,
  meleeArcDeg: 90,
  meleeKnockbackWu: 200,
});

const item = (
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

function gear(items: ItemInstance[], equipped = {}) {
  return { items, equipped, nextUid: 100 };
}

/** The fixture catalog plus extra affix definitions. */
function catalogWith(extra: Record<string, unknown>): GearCatalog {
  const raw = gearFixtureRaw();
  const affixes = raw.affixes as Record<string, unknown>;
  return normalizeItems({ ...raw, affixes: { ...affixes, ...extra } });
}

/** A one-tier affix definition for the custom catalogs below. */
function affixDef(
  label: string,
  types: string[],
  effect: Record<string, unknown>,
  value: number,
): Record<string, unknown> {
  return {
    label,
    position: "suffix",
    types,
    weight: 5,
    effect,
    tiers: [{ minItemLevel: 1, min: value, max: value }],
  };
}

describe("gearValue", () => {
  it("reads offence and defence from the game's own formulas", () => {
    const bare = gearValue(catalog, gear([]));
    const armed = gearValue(
      catalog,
      gear([item(1, "blade")], { meleeWeapon: 1 }),
    );
    const capped = gearValue(catalog, gear([item(1, "cap")], { helm: 1 }));
    // A blade replaces the bare-handed profile: it hits harder.
    expect(armed.offence).toBeGreaterThan(bare.offence);
    // A cap leaves the weapon alone and adds armour: only defence moves.
    expect(capped.offence).toBe(bare.offence);
    expect(capped.defence).toBeGreaterThan(bare.defence);
    expect(capped.score).toBeGreaterThan(bare.score);
  });

  it("counts both weapon modes, so a bow is not worth nothing", () => {
    // The blade wins on single-target DPS; the bow still adds its own mode.
    const worn = gear([item(1, "blade"), item(2, "bow")], { meleeWeapon: 1 });
    const naked = gearValue(catalog, worn);
    const armed = gearValue(catalog, equipItem(catalog, worn, 2));
    expect(armed.offence).toBeGreaterThan(naked.offence);
    // The weaker mode counts at half, so it cannot outvote the better one.
    const bladeOnly = gearValue(
      catalog,
      gear([item(1, "blade")], { meleeWeapon: 1 }),
    );
    expect(armed.offence).toBeLessThan(bladeOnly.offence * 2);
  });

  it("weights each off-axis stat by what it does", () => {
    const cat = catalogWith({
      swift: affixDef("Swift", ["ring"], { stat: "moveSpeedPct" }, 10),
      loosed: affixDef("Loosed", ["ring"], { stat: "projectileSpeedPct" }, 10),
    });
    // The blade carries no off-axis stat of its own, so only the affix counts.
    const ring = (affix: string) =>
      gearValue(
        cat,
        gear([item(1, "blade", { affixes: [{ id: affix, value: 10 }] })], {
          meleeWeapon: 1,
        }),
      );
    // +10% move speed slips hits; +10% projectile speed only lands sooner.
    expect(ring("swift").utility).toBeGreaterThan(ring("loosed").utility);
    expect(ring("swift").utility).toBeCloseTo(1.05, 5);
    expect(ring("loosed").utility).toBeCloseTo(1.005, 5);
  });

  it("prices lifesteal above move speed, because it pays back on every hit", () => {
    const cat = catalogWith({
      swift: affixDef("Swift", ["ring"], { stat: "moveSpeedPct" }, 10),
      leech: affixDef("Leech", ["ring"], { stat: "lifestealPct" }, 10),
    });
    const worn = (affix: string) =>
      gearValue(
        cat,
        gear([item(1, "blade", { affixes: [{ id: affix, value: 10 }] })], {
          meleeWeapon: 1,
        }),
      );
    expect(worn("leech").utility).toBeCloseTo(1.08, 5);
    expect(worn("leech").utility).toBeGreaterThan(worn("swift").utility);
  });

  it("counts a max HP gain at less than its percent", () => {
    const cat: GearCatalog = {
      ...catalog,
      bases: {
        ...catalog.bases,
        padded: {
          ...catalog.bases.cap!,
          id: "padded",
          name: "Padded Cap",
          modifiers: [{ stat: "maxHp", value: 25 }],
        },
      },
    };
    const bare = gearValue(cat, gear([]));
    const padded = gearValue(cat, gear([item(1, "padded")], { helm: 1 }));
    // +25% max HP is worth 1.25 ** 0.8 = +19.5% of defence, not +25%.
    expect(padded.defence / bare.defence).toBeCloseTo(1.25 ** 0.8, 5);
  });

  it("counts a weapon's own base reach and arc, not base knockback", () => {
    const base = catalog.bases.blade!;
    const variant = (
      id: string,
      rangeWu: number,
      arcDeg: number,
      knockbackWu: number,
    ) => ({
      ...base,
      id,
      name: id,
      melee: { ...base.melee!, rangeWu, arcDeg, knockbackWu },
    });
    const cat: GearCatalog = {
      ...catalog,
      bases: {
        ...catalog.bases,
        plain_blade: variant("plain_blade", 100, 90, 200),
        knock_blade: variant("knock_blade", 100, 90, 400),
        short_blade: variant("short_blade", 90, 80, 160),
        long_blade: variant("long_blade", 110, 100, 240),
      },
    };
    const worn = (baseId: string) =>
      gear([item(1, baseId)], { meleeWeapon: 1 });
    // A weapon equal to the bare-handed base adds nothing.
    expect(gearValue(cat, worn("plain_blade")).utility).toBeCloseTo(1, 5);
    // Base weapon knockback is not counted: only the flat percent affix is.
    expect(gearValue(cat, worn("knock_blade")).utility).toBeCloseTo(1, 5);
    // Reach −10% and arc −11.1% on the flat affix scale.
    const short = gearValue(cat, worn("short_blade"));
    const long = gearValue(cat, worn("long_blade"));
    expect(short.utility).toBeCloseTo(1 - 0.02 - (10 / 90) * 0.1, 5);
    expect(long.utility).toBeCloseTo(1 + 0.02 + (10 / 90) * 0.1, 5);
    // The swap to the long blade pays that utility difference into the score.
    const both = gear([item(1, "short_blade"), item(2, "long_blade")], {
      meleeWeapon: 1,
    });
    const swap = swapValue(cat, both, equipItem(cat, both, 2));
    expect(swap.after.score / swap.before.score).toBeCloseTo(
      long.utility / short.utility,
      5,
    );
    expect(swap.verdict).toBe("better");
  });

  it("prices flat knockback percent but leaves base weapon knockback out", () => {
    const base = catalog.bases.blade!;
    const variant = (id: string, knockbackWu: number) => ({
      ...base,
      id,
      name: id,
      melee: { ...base.melee!, knockbackWu },
    });
    const withHeavy = catalogWith({
      heavy: affixDef("Heavy", ["meleeWeapon"], { stat: "knockbackPct" }, 10),
    });
    const cat: GearCatalog = {
      ...withHeavy,
      bases: {
        ...withHeavy.bases,
        soft_blade: variant("soft_blade", 200),
        hard_blade: variant("hard_blade", 400),
      },
    };
    // A +10% knockback affix still counts at 0.1% per point.
    const affixed = gearValue(
      cat,
      gear([item(1, "soft_blade", { affixes: [{ id: "heavy", value: 10 }] })], {
        meleeWeapon: 1,
      }),
    );
    expect(affixed.utility).toBeCloseTo(1.01, 5);
    // A swap that changes only base weapon knockback leaves the score level.
    const worn = gear([item(1, "soft_blade"), item(2, "hard_blade")], {
      meleeWeapon: 1,
    });
    const swap = swapValue(cat, worn, equipItem(cat, worn, 2));
    expect(swap.changePct).toBe(0);
    expect(swap.verdict).toBe("same");
  });

  it("prices the stats the two axes cannot read", () => {
    const band = gearValue(catalog, gear([item(1, "band")], { ring1: 1 }));
    // +10% spell power: no DPS or HP change, but not worth nothing either.
    expect(band.utility).toBeGreaterThan(1);
    expect(band.utility).toBeCloseTo(1.05, 5);
  });

  it("weights general spell power above element damage above one spell", () => {
    const cat = catalogWith({
      runed: affixDef("of Power", ["ring"], { stat: "spellPowerPct" }, 20),
      blazing: affixDef(
        "Fire",
        ["ring"],
        { stat: "elementDamagePct", element: "fire" },
        20,
      ),
      study: affixDef(
        "of Study",
        ["ring"],
        { stat: "spellDamagePct", spells: ["meteor"] },
        20,
      ),
    });
    const ring = (affix: string) =>
      gearValue(
        cat,
        gear([item(1, "band", { affixes: [{ id: affix, value: 20 }] })], {
          ring1: 1,
        }),
      );
    // Band +10 general spell power. Each affix adds +20 at its tier weight:
    // 0.5% for general spell power, 0.3% for an element, 0.15% for one spell.
    const power = ring("runed").utility;
    const element = ring("blazing").utility;
    const spell = ring("study").utility;
    expect(power).toBeCloseTo(1.15, 5);
    expect(element).toBeCloseTo(1.11, 5);
    expect(spell).toBeCloseTo(1.08, 5);
    expect(power).toBeGreaterThan(element);
    expect(element).toBeGreaterThan(spell);
  });

  it("prices a gain split on the weapon hit and scales it by its element bonus", () => {
    const cat = catalogWith({
      blazing: affixDef(
        "Blazing",
        ["meleeWeapon"],
        { split: "gain", from: "physical", to: "fire", scope: "weapon" },
        20,
      ),
      fire_pct: affixDef(
        "Fire",
        ["meleeWeapon"],
        { stat: "elementDamagePct", element: "fire" },
        20,
      ),
      magic_pct: affixDef(
        "Magic",
        ["meleeWeapon"],
        { stat: "classDamagePct", class: "magic" },
        50,
      ),
      phys_pct: affixDef(
        "Physical",
        ["meleeWeapon"],
        { stat: "damagePct" },
        25,
      ),
    });
    const blade = (affixes: ItemInstance["affixes"]) =>
      gearValue(cat, gear([item(1, "blade", { affixes })], { meleeWeapon: 1 }));
    const plain = blade([]);
    // +20% fire alone does nothing to a physical swing, as in the game.
    expect(blade([{ id: "fire_pct", value: 20 }]).offence).toBeCloseTo(
      plain.offence,
      5,
    );
    // A 20% fire copy adds 20% of the base hit: 24 on a 20-damage blade.
    expect(
      blade([{ id: "blazing", value: 20 }]).offence / plain.offence,
    ).toBeCloseTo(1.2, 5);
    // +20% fire lifts the copy to 24% (26 damage).
    expect(
      blade([
        { id: "blazing", value: 20 },
        { id: "fire_pct", value: 20 },
      ]).offence / plain.offence,
    ).toBeCloseTo(1.24, 5);
    // The copy also takes the magic class bonus (28 damage); the physical
    // hit takes the general physical bonus instead (29 damage).
    expect(
      blade([
        { id: "blazing", value: 20 },
        { id: "magic_pct", value: 50 },
      ]).offence / plain.offence,
    ).toBeCloseTo(1.3, 5);
    expect(
      blade([
        { id: "blazing", value: 20 },
        { id: "phys_pct", value: 25 },
      ]).offence / plain.offence,
    ).toBeCloseTo(1.45, 5);
  });

  it("prices an elemental weapon hit with its element and class bonus, not physical", () => {
    const cat = catalogWith({
      fire_pct: affixDef(
        "Fire",
        ["meleeWeapon"],
        { stat: "elementDamagePct", element: "fire" },
        20,
      ),
      magic_pct: affixDef(
        "Magic",
        ["meleeWeapon"],
        { stat: "classDamagePct", class: "magic" },
        50,
      ),
      phys_pct: affixDef(
        "Physical",
        ["meleeWeapon"],
        { stat: "damagePct" },
        25,
      ),
    });
    const fireCat: GearCatalog = {
      ...cat,
      bases: {
        ...cat.bases,
        blade: {
          ...cat.bases.blade!,
          melee: { ...cat.bases.blade!.melee!, damageType: "fire" },
        },
        bow: {
          ...cat.bases.bow!,
          ranged: { ...cat.bases.bow!.ranged!, damageType: "fire" },
        },
      },
    };
    // Both weapons are fire so the whole offence moves with the fire bonus;
    // the blade carries the affixes under test.
    const blade = (affixes: ItemInstance["affixes"]) =>
      gearValue(
        fireCat,
        gear([item(1, "blade", { affixes }), item(2, "bow")], {
          meleeWeapon: 1,
          rangedWeapon: 2,
        }),
      );
    const plain = blade([]);
    expect(
      blade([{ id: "fire_pct", value: 20 }]).offence / plain.offence,
    ).toBeCloseTo(1.2, 5);
    expect(
      blade([{ id: "magic_pct", value: 50 }]).offence / plain.offence,
    ).toBeCloseTo(1.5, 5);
    // The general physical bonus does not lift a fire hit.
    expect(blade([{ id: "phys_pct", value: 25 }]).offence).toBeCloseTo(
      plain.offence,
      5,
    );
  });

  it("leaves a gen-3 gain splash out, since it lands on another enemy", () => {
    const cat = catalogWith({
      splashing: affixDef(
        "Splashing",
        ["meleeWeapon"],
        {
          split: "gain",
          from: "physical",
          to: "fire",
          scope: "any",
          splashPct: 50,
          radiusWu: 150,
        },
        20,
      ),
    });
    const blade = (affixes: ItemInstance["affixes"]) =>
      gearValue(cat, gear([item(1, "blade", { affixes })], { meleeWeapon: 1 }));
    const plain = blade([]);
    // 20% copy on the target; the 50% splash lands on another enemy.
    expect(
      blade([{ id: "splashing", value: 20 }]).offence / plain.offence,
    ).toBeCloseTo(1.2, 5);
  });

  it("leaves a convert split neutral, as the game does", () => {
    const cat = catalogWith({
      fiery: affixDef(
        "Fiery",
        ["meleeWeapon"],
        { split: "convert", from: "physical", to: "fire" },
        50,
      ),
      fire_pct: affixDef(
        "Fire",
        ["meleeWeapon"],
        { stat: "elementDamagePct", element: "fire" },
        50,
      ),
    });
    const blade = (affixes: ItemInstance["affixes"]) =>
      gearValue(cat, gear([item(1, "blade", { affixes })], { meleeWeapon: 1 }));
    const plain = blade([]);
    // The moved slice takes no element bonus in the game: the total is the same.
    expect(
      blade([
        { id: "fiery", value: 50 },
        { id: "fire_pct", value: 50 },
      ]).offence,
    ).toBeCloseTo(plain.offence, 5);
  });

  it("ignores a rider whose stat the game never reads from a rider", () => {
    const rider = {
      condition: "whileAboveHpPct",
      args: { pct: { min: 50, max: 50 } },
      value: { min: 10, max: 10 },
    };
    const cat = catalogWith({
      swift_rider: affixDef(
        "Swift Rider",
        ["meleeWeapon"],
        { stat: "attackSpeedPct", rider },
        10,
      ),
      arcane_rider: affixDef(
        "Arcane Rider",
        ["ring"],
        { stat: "spellPowerPct", rider },
        10,
      ),
    });
    const blade = (affixes: ItemInstance["affixes"]) =>
      gearValue(cat, gear([item(1, "blade", { affixes })], { meleeWeapon: 1 }));
    // The base 10% attack speed counts; the rider on attack speed is ignored.
    expect(
      blade([{ id: "swift_rider", value: 10 }]).offence / blade([]).offence,
    ).toBeCloseTo(1.1, 5);
    // Band 10 + affix 10 spell power, at the fixed half-percent weight; the
    // rider on spell power is ignored.
    const ring = gearValue(
      cat,
      gear(
        [item(1, "band", { affixes: [{ id: "arcane_rider", value: 10 }] })],
        {
          ring1: 1,
        },
      ),
    );
    expect(ring.utility).toBeCloseTo(1.1, 5);
  });

  it("prices a rider at its condition uptime", () => {
    const cat = catalogWith({
      warded: affixDef(
        "Warded",
        ["helm"],
        {
          stat: "armour",
          rider: {
            condition: "whileAboveHpPct",
            args: { pct: { min: 50, max: 50 } },
            value: { min: 10, max: 10 },
          },
        },
        5,
      ),
    });
    const cap = (affixes: ItemInstance["affixes"]) =>
      gearValue(cat, gear([item(1, "cap", { affixes })], { helm: 1 }));
    const plain = cap([]);
    const warded = cap([{ id: "warded", value: 5 }]);
    // Cap armour 10 + 5 base, plus the 10 rider at 55%: 20.5 armour.
    expect(warded.defence).toBeCloseTo(
      105 ** 0.8 / (1 - armourReduction(cat, 20.5)),
      5,
    );
    expect(warded.defence).toBeGreaterThan(plain.defence);
  });

  it("ignores a rider on a condition the live hooks never feed", () => {
    const cat = catalogWith({
      death_ward: affixDef(
        "Death Ward",
        ["helm"],
        {
          stat: "armour",
          rider: {
            condition: "afterKillMs",
            args: { ms: { min: 2000, max: 2000 } },
            value: { min: 10, max: 10 },
          },
        },
        5,
      ),
    });
    const cap = gearValue(
      cat,
      gear([item(1, "cap", { affixes: [{ id: "death_ward", value: 5 }] })], {
        helm: 1,
      }),
    );
    // Cap 10 + 5 base armour, with no rider share: the condition cannot hold.
    expect(cap.defence).toBeCloseTo(
      105 ** 0.8 / (1 - armourReduction(cat, 15)),
      5,
    );
  });

  it("counts a rider only in the pass that can see its condition", () => {
    const rider = (
      condition: string,
      args: Record<string, { min: number; max: number }>,
    ) => ({ condition, args, value: { min: 10, max: 10 } });
    const pct = { pct: { min: 50, max: 50 } };
    const cat = catalogWith({
      // Defence rider on target HP: the defence pass never sees the target.
      blind_ward: affixDef(
        "Blind Ward",
        ["helm"],
        { stat: "armour", rider: rider("vsBelowHpPct", pct) },
        5,
      ),
      // Defence rider on movement: the defence pass sees it, at the half share.
      moving_ward: affixDef(
        "Moving Ward",
        ["helm"],
        { stat: "armourPct", rider: rider("whileMoving", {}) },
        5,
      ),
      // Damage rider on movement: the damage pass never sees movement.
      moving_edge: affixDef(
        "Moving Edge",
        ["meleeWeapon"],
        { stat: "damagePct", rider: rider("whileMoving", {}) },
        10,
      ),
      // Damage rider on target HP: the damage pass sees it, at the 20% band.
      hunting_edge: affixDef(
        "Hunting Edge",
        ["meleeWeapon"],
        { stat: "damagePct", rider: rider("vsBelowHpPct", pct) },
        10,
      ),
    });
    const cap = (affixes: ItemInstance["affixes"]) =>
      gearValue(cat, gear([item(1, "cap", { affixes })], { helm: 1 }));
    // Cap 10 + 5 base armour; the 10-armour rider is ignored, as in the game.
    expect(cap([{ id: "blind_ward", value: 5 }]).defence).toBeCloseTo(
      105 ** 0.8 / (1 - armourReduction(cat, 15)),
      5,
    );
    // Cap 10 × base +5% = 10.5, times the rider's 10% × 0.5 = 11.025.
    expect(cap([{ id: "moving_ward", value: 5 }]).defence).toBeCloseTo(
      105 ** 0.8 / (1 - armourReduction(cat, 11.025)),
      5,
    );
    const blade = (affixes: ItemInstance["affixes"]) =>
      gearValue(cat, gear([item(1, "blade", { affixes })], { meleeWeapon: 1 }));
    const plain = blade([]);
    // Base 10% physical damage only: the while-moving rider never lands.
    expect(
      blade([{ id: "moving_edge", value: 10 }]).offence / plain.offence,
    ).toBeCloseTo(1.1, 5);
    // Base 10% + 10% × 0.2 target-below-HP share = 12%.
    expect(
      blade([{ id: "hunting_edge", value: 10 }]).offence / plain.offence,
    ).toBeCloseTo(1.12, 5);
  });

  it("applies element and class damage riders to their stats", () => {
    const rider = {
      condition: "whileAboveHpPct",
      args: { pct: { min: 50, max: 50 } },
      value: { min: 20, max: 20 },
    };
    const cat = catalogWith({
      fire_rider: affixDef(
        "Fire Rider",
        ["meleeWeapon"],
        { stat: "elementDamagePct", element: "fire", rider },
        10,
      ),
      phys_rider: affixDef(
        "Physical Rider",
        ["meleeWeapon"],
        { stat: "classDamagePct", class: "physical", rider },
        10,
      ),
    });
    const blade = (affix?: string) =>
      gearValue(
        cat,
        gear(
          [
            item(
              1,
              "blade",
              affix ? { affixes: [{ id: affix, value: 10 }] } : {},
            ),
          ],
          { meleeWeapon: 1 },
        ),
      );
    const plain = blade();
    // Base 10% physical class + 20% × 0.55 rider = 21% on the physical hit.
    expect(blade("phys_rider").offence / plain.offence).toBeCloseTo(1.21, 5);
    // Base 10% + 11% rider = 21% fire at the 0.3% element weight.
    expect(blade("fire_rider").utility).toBeCloseTo(1.063, 5);
  });

  it("prices flat and weapon ramps at half the stack cap", () => {
    const cat = catalogWith({
      haste_ramp: affixDef(
        "of Building Speed",
        ["meleeWeapon"],
        {
          stat: "attackSpeedPct",
          ramp: {
            source: "consecutiveHit",
            perStack: { min: 5, max: 5 },
            maxStacks: { min: 4, max: 4 },
            decayMs: { min: 1500, max: 1500 },
          },
        },
        10,
      ),
      rage_ramp: affixDef(
        "of Building Rage",
        ["meleeWeapon"],
        {
          stat: "damagePct",
          ramp: {
            source: "hitTaken",
            perStack: { min: 5, max: 5 },
            maxStacks: { min: 4, max: 4 },
            decayMs: { min: 4000, max: 4000 },
          },
        },
        10,
      ),
    });
    const blade = (affixes: ItemInstance["affixes"]) =>
      gearValue(cat, gear([item(1, "blade", { affixes })], { meleeWeapon: 1 }));
    const plain = blade([]);
    // 10% base + 5 per stack × 4 stacks × 0.5 = 20% attack speed, and the
    // same 20% damage on the physical hit.
    expect(
      blade([{ id: "haste_ramp", value: 10 }]).offence / plain.offence,
    ).toBeCloseTo(1.2, 5);
    expect(
      blade([{ id: "rage_ramp", value: 10 }]).offence / plain.offence,
    ).toBeCloseTo(1.2, 5);
  });

  it("ignores a ramp whose stat the game never reads from a ramp", () => {
    const cat = catalogWith({
      arcane_ramp: affixDef(
        "Arcane Ramp",
        ["ring"],
        {
          stat: "spellPowerPct",
          ramp: {
            source: "skillUsed",
            perStack: { min: 5, max: 5 },
            maxStacks: { min: 4, max: 4 },
            decayMs: { min: 6000, max: 6000 },
          },
        },
        10,
      ),
    });
    const ring = gearValue(
      cat,
      gear([item(1, "band", { affixes: [{ id: "arcane_ramp", value: 10 }] })], {
        ring1: 1,
      }),
    );
    // Band 10 + affix 10 spell power = 20; the ramp on spell power is ignored.
    expect(ring.utility).toBeCloseTo(1.1, 5);
  });

  it("prices a named-spell ramp at half its stack cap", () => {
    const cat = catalogWith({
      study: affixDef(
        "of Study",
        ["ring"],
        { stat: "spellDamagePct", spells: ["fire_bolt"] },
        15,
      ),
      study_ramp: affixDef(
        "of Growing Study",
        ["ring"],
        {
          stat: "spellDamagePct",
          spells: ["fire_bolt"],
          ramp: {
            source: "skillUsed",
            perStack: { min: 5, max: 5 },
            maxStacks: { min: 4, max: 4 },
            decayMs: { min: 6000, max: 6000 },
          },
        },
        15,
      ),
    });
    const ring = (affixes: ItemInstance["affixes"]) =>
      gearValue(cat, gear([item(1, "band", { affixes })], { ring1: 1 }));
    // Band spell power 10 at 0.5%; named 15 + 5 × 4 × 0.5 ramp = 25 at 0.15%.
    expect(ring([{ id: "study_ramp", value: 15 }]).utility).toBeCloseTo(
      1.0875,
      5,
    );
    expect(ring([{ id: "study", value: 15 }]).utility).toBeCloseTo(1.0725, 5);
  });

  it("prices a school cooldown ramp at half its stack cap", () => {
    const cat = catalogWith({
      quickening: affixDef(
        "of Quickening",
        ["ring"],
        {
          stat: "spellCooldownPct",
          schools: ["fire"],
          ramp: {
            source: "skillUsed",
            perStack: { min: 5, max: 5 },
            maxStacks: { min: 4, max: 4 },
            decayMs: { min: 4000, max: 4000 },
          },
        },
        10,
      ),
    });
    const ring = gearValue(
      cat,
      gear([item(1, "band", { affixes: [{ id: "quickening", value: 10 }] })], {
        ring1: 1,
      }),
    );
    // Band spell power 10 at 0.5%; school cooldown 10 + 5 × 4 × 0.5 ramp = 20
    // at 0.3%.
    expect(ring.utility).toBeCloseTo(1.11, 5);
  });
});

describe("swapValue", () => {
  const vital = { affixes: [{ id: "vital", value: 4 }] };
  const tough = (value: number) => ({ affixes: [{ id: "tough", value }] });

  it("calls a piece Better when it wins overall even with one lower stat", () => {
    // Armour 10 / 9 max HP against armour 75 / 5 max HP: max HP falls, the
    // pair still gains far more.
    const worn = gear([item(1, "cap", vital), item(2, "cap", tough(65))], {
      helm: 1,
    });
    const swap = swapValue(catalog, worn, equipItem(catalog, worn, 2));
    expect(swap.after.defence).toBeGreaterThan(swap.before.defence);
    expect(swap.verdict).toBe("better");
    expect(swap.changePct).toBeGreaterThan(2);
  });

  it("calls the same trade Worse the other way round", () => {
    const worn = gear([item(1, "cap", tough(65)), item(2, "cap", vital)], {
      helm: 1,
    });
    const swap = swapValue(catalog, worn, equipItem(catalog, worn, 2));
    expect(swap.verdict).toBe("worse");
    expect(swap.changePct).toBeLessThan(-2);
  });

  it("calls a near tie Mixed only when a stat gives way", () => {
    // One armour down for +3% fire damage: inside the sidegrade band, a trade.
    const worn = gear(
      [
        item(1, "cap", tough(1)),
        item(2, "cap", { affixes: [{ id: "hot", value: 3 }] }),
      ],
      { helm: 1 },
    );
    const swap = swapValue(catalog, worn, equipItem(catalog, worn, 2));
    expect(Math.abs(swap.changePct)).toBeLessThan(2);
    expect(swap.verdict).toBe("mixed");
    expect(swap.strict).toBe(false);
  });

  it("calls a clean gain Better even inside the band", () => {
    // +1 armour is worth under 2% of the score, but no stat falls.
    const worn = gear([item(1, "cap"), item(2, "cap", tough(1))], {
      helm: 1,
    });
    const swap = swapValue(catalog, worn, equipItem(catalog, worn, 2));
    expect(Math.abs(swap.changePct)).toBeLessThan(2);
    expect(swap.strict).toBe(true);
    expect(swap.verdict).toBe("better");
  });

  it("calls a clean loss Worse even inside the band", () => {
    const worn = gear([item(1, "cap", tough(1)), item(2, "cap")], {
      helm: 1,
    });
    const swap = swapValue(catalog, worn, equipItem(catalog, worn, 2));
    expect(Math.abs(swap.changePct)).toBeLessThan(2);
    expect(swap.strict).toBe(true);
    expect(swap.verdict).toBe("worse");
  });

  it("calls a clean element gain Better inside the band", () => {
    const worn = gear(
      [item(1, "cap"), item(2, "cap", { affixes: [{ id: "hot", value: 3 }] })],
      { helm: 1 },
    );
    const swap = swapValue(catalog, worn, equipItem(catalog, worn, 2));
    // +3% fire is 0.9% of the score: inside the band, and no stat falls.
    expect(swap.changePct).toBeCloseTo(0.9, 5);
    expect(swap.strict).toBe(true);
    expect(swap.verdict).toBe("better");
  });

  it("calls identical gear Same", () => {
    const worn = gear([item(1, "cap")], { helm: 1 });
    worn.items.push(item(2, "cap"));
    const swap = swapValue(catalog, worn, equipItem(catalog, worn, 2));
    expect(swap.changePct).toBe(0);
    expect(swap.verdict).toBe("same");
  });

  it("prices a set completion bonus into the swap", () => {
    const cat: GearCatalog = {
      ...catalog,
      affixes: {
        ...catalog.affixes,
        vital: { ...catalog.affixes.vital!, family: "light" },
      },
      families: {
        light: {
          id: "light",
          label: "Light",
          bonuses: [
            {
              pieces: 2,
              label: "+10 max HP",
              modifiers: [{ stat: "maxHp", value: 10 }],
            },
          ],
        },
      },
    };
    const worn = gear([item(1, "cap", vital)], { helm: 1 });
    worn.items.push(item(2, "band", vital));
    const swap = swapValue(cat, worn, equipItem(cat, worn, 2));
    // Cap 5 + Vital 4 max HP before; after adds the Band's Vital 4 and the
    // 2-piece bonus 10, so max HP is 109 → 123 with the same 10 armour.
    expect(swap.after.defence / swap.before.defence).toBeCloseTo(
      (123 / 109) ** 0.8,
      5,
    );
    expect(swap.verdict).toBe("better");
  });
});
