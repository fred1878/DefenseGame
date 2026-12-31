import { describe, expect, it } from "vitest";
import { gearFixture } from "../test/gearFixture";
import type { GearCatalog, RarityId } from "./gearTypes";
import {
  affixRollableAt,
  affixTierFor,
  affixTierName,
  basePickWeight,
  createBaseItem,
  createUniqueItem,
  equipSlotsForType,
  fittingEquipSlots,
  resolveAffixParams,
  rollItem,
  rollRarity,
  uniqueChanceFor,
} from "./itemGen";
import { createRng } from "../core/rng";
import type { AffixDef } from "./gearTypes";

const catalog = gearFixture();

describe("itemGen", () => {
  it("maps item types to equipment slots", () => {
    expect(equipSlotsForType("ring")).toEqual(["ring1", "ring2"]);
    expect(equipSlotsForType("trinket")).toEqual(["trinket1", "trinket2"]);
    expect(equipSlotsForType("helm")).toEqual(["helm"]);
    expect(fittingEquipSlots("trinket")).toEqual(["trinket1", "trinket2"]);
    expect(fittingEquipSlots("trinket", true)).toEqual([
      "trinket1",
      "trinket2",
      "relic",
    ]);
    expect(fittingEquipSlots("ring", true)).toEqual(["ring1", "ring2"]);
  });

  it("picks the highest unlocked affix tier", () => {
    const tough = catalog.affixes.tough!;
    expect(affixTierFor(tough, 1)?.max).toBe(2);
    expect(affixTierFor(tough, 9)?.max).toBe(5);
    expect(affixTierFor(catalog.affixes.late!, 3)).toBeUndefined();
  });

  it("resolves the highest tier whatever order the tiers are stored in", () => {
    const tough = catalog.affixes.tough!;
    // The fixture lists its tiers out of order; sorting them ascending must not
    // change the answer either.
    const ascending = {
      ...tough,
      tiers: [...tough.tiers].sort((a, b) => a.minItemLevel - b.minItemLevel),
    };
    for (const affix of [tough, ascending]) {
      expect(affixTierFor(affix, 1)?.minItemLevel).toBe(1);
      expect(affixTierFor(affix, 3)?.minItemLevel).toBe(1);
      expect(affixTierFor(affix, 4)?.minItemLevel).toBe(4);
      expect(affixTierFor(affix, 9)?.minItemLevel).toBe(4);
    }
  });

  it("stops rolling an affix once its window closes, and still resolves its tier", () => {
    const tough = catalog.affixes.tough!;
    const windowed = { ...tough, maxItemLevel: 10 };
    expect(affixRollableAt(tough, 23)).toBe(true); // no window authored
    expect(affixRollableAt(windowed, 9)).toBe(true);
    expect(affixRollableAt(windowed, 10)).toBe(false);
    // Generation only: an item that already carries it keeps its tier.
    expect(affixTierFor(windowed, 10)?.minItemLevel).toBe(4);
  });

  it("names a rolled tier from its band", () => {
    const tough = catalog.affixes.tough!; // tiers at ilvl 1 and 4
    const banded = {
      ...tough,
      tierBands: [
        { from: 1, name: "Snug" },
        { from: 2, name: "Ironclad" },
      ],
    };
    expect(affixTierName(banded, 1)).toBe("Snug");
    expect(affixTierName(banded, 4)).toBe("Ironclad");
    expect(affixTierName(banded, 7)).toBeUndefined(); // not one of its tiers
    expect(affixTierName(banded, undefined)).toBeUndefined(); // no saved roll
    expect(affixTierName(tough, 1)).toBeUndefined(); // no bands authored
  });

  it("drops uniques that have aged out of their band", () => {
    const rng = createRng(11);
    // Flamebrand's bands run 6..10 (its `maxItemLevel` is 11).
    expect(
      rollItem(catalog, rng, { itemLevel: 10, rarity: "legendary" })?.uniqueId,
    ).toBe("flamebrand");
    const agedOut = rollItem(catalog, rng, {
      itemLevel: 11,
      rarity: "legendary",
    })!;
    expect(agedOut.uniqueId).toBeUndefined();
    expect(agedOut.rarity).toBe("legendary");
  });

  it("leaves claimed uniques out of the pool and keeps the rarity", () => {
    // Legendary is 100% unique here and Flamebrand is its only unique, so a
    // save that already owns one still rolls a legendary — just a plain one.
    const item = rollItem(catalog, createRng(11), {
      itemLevel: 6,
      rarity: "legendary",
      claimedUniques: new Set(["flamebrand"]),
    })!;
    expect(item.uniqueId).toBeUndefined();
    expect(item.rarity).toBe("legendary");
    expect(
      rollItem(catalog, createRng(11), { itemLevel: 6, rarity: "legendary" })
        ?.uniqueId,
    ).toBe("flamebrand");
  });

  it("gates rarities by item level and weight", () => {
    const seen = new Set<string>();
    const rng = createRng(7);
    for (let i = 0; i < 300; i++) seen.add(rollRarity(catalog, rng, 1));
    expect([...seen].sort()).toEqual(["common", "magic"]);
    // A guaranteed-unique rarity keeps its weight even when no unique fits;
    // the roll then stays a plain item of that rarity (rollItem tests).
    expect(rollRarity(catalog, () => 0.999, 9, { legendary: 1000 })).toBe(
      "legendary",
    );
    expect(
      rollRarity(catalog, () => 0, 1, {
        common: 0,
        magic: 0,
      }),
    ).toBe("common");
  });

  it("creates fixed base and unique items", () => {
    expect(createBaseItem(catalog, "bow", 1)).toEqual({
      baseId: "bow",
      rarity: "common",
      itemLevel: 2,
      affixes: [],
    });
    expect(createUniqueItem(catalog, "flamebrand")).toMatchObject({
      rarity: "legendary",
      uniqueId: "flamebrand",
      itemLevel: 6,
    });
    // The rolled level carries over, never below the unique's own level.
    expect(createUniqueItem(catalog, "flamebrand", 11).itemLevel).toBe(11);
    expect(createUniqueItem(catalog, "flamebrand", 2).itemLevel).toBe(6);
    expect(() => createBaseItem(catalog, "ghost", 1)).toThrow();
    expect(() => createUniqueItem(catalog, "ghost")).toThrow();
  });

  it("rolls affixes within position limits, without repeats", () => {
    const rng = createRng(3);
    for (let i = 0; i < 100; i++) {
      const item = rollItem(catalog, rng, {
        itemLevel: 5,
        rarity: "epic",
        types: ["helm"],
      })!;
      expect(item.baseId).toBe("cap");
      expect(item.rarity).toBe("epic");
      const ids = item.affixes.map((a) => a.id);
      expect(new Set(ids).size).toBe(ids.length);
      const prefixes = ids.filter(
        (id) => catalog.affixes[id]!.position === "prefix",
      );
      expect(prefixes.length).toBeLessThanOrEqual(2);
      for (const a of item.affixes) {
        if (a.id === "of_mastery") expect(a.spell).toBe("fire_bolt");
        if (a.id === "of_quick") expect(a.school).toBe("fire");
      }
    }
  });

  it("rolls legendary uniques and keeps a plain legendary when none fit", () => {
    const rng = createRng(11);
    expect(
      rollItem(catalog, rng, { itemLevel: 8, rarity: "legendary" })?.uniqueId,
    ).toBe("flamebrand");
    const ring = rollItem(catalog, rng, {
      itemLevel: 8,
      rarity: "legendary",
      types: ["ring"],
    })!;
    expect(ring.rarity).toBe("legendary");
    expect(ring.baseId).toBe("band");
  });

  it("only rolls uniques of the requested rarity", () => {
    const all: GearCatalog = {
      ...catalog,
      uniqueChanceByRarity: {
        magic: 100,
        rare: 100,
        epic: 100,
        legendary: 100,
      },
    };
    // Every fixture unique is inside a six-wide band, so each rarity needs a
    // level inside its own unique's band to reach it.
    const rolled = (rarity: RarityId, itemLevel: number) =>
      rollItem(all, createRng(8), { itemLevel, rarity })!;
    expect(rolled("magic", 3)).toMatchObject({
      uniqueId: "spark_band",
      rarity: "magic",
    });
    expect(rolled("rare", 5)).toMatchObject({
      uniqueId: "warden_idol",
      rarity: "rare",
    });
    expect(rolled("epic", 7)).toMatchObject({
      uniqueId: "prism_cap",
      rarity: "epic",
    });
    expect(rolled("legendary", 8)).toMatchObject({
      uniqueId: "flamebrand",
      rarity: "legendary",
    });
  });

  it("scales the unique chance by where the roll came from", () => {
    const c: GearCatalog = {
      ...catalog,
      uniqueChanceByRarity: { magic: 20, rare: 25, epic: 35, legendary: 100 },
      uniqueChanceBySource: { trader: 30, blacksmith: -50 },
    };
    expect(uniqueChanceFor(c, "magic")).toBe(20);
    expect(uniqueChanceFor(c, "magic", "loot")).toBe(20);
    expect(uniqueChanceFor(c, "magic", "trader")).toBeCloseTo(26);
    expect(uniqueChanceFor(c, "magic", "blacksmith")).toBe(10);
    // Multiplicative, not percentage points: the blacksmith halves every tier.
    expect(uniqueChanceFor(c, "rare", "blacksmith")).toBeCloseTo(12.5);
    expect(uniqueChanceFor(c, "epic", "blacksmith")).toBeCloseTo(17.5);
    expect(uniqueChanceFor(c, "legendary", "blacksmith")).toBe(50);
    expect(uniqueChanceFor(c, "common", "trader")).toBe(0);
    // A boosted chance never passes 100%.
    const hot: GearCatalog = {
      ...c,
      uniqueChanceByRarity: { ...c.uniqueChanceByRarity, magic: 90 },
    };
    expect(uniqueChanceFor(hot, "magic", "trader")).toBe(100);
  });

  it("honours a per-rarity unique chance and keeps the rolled level", () => {
    const half: GearCatalog = {
      ...catalog,
      uniqueChanceByRarity: { ...catalog.uniqueChanceByRarity, magic: 50 },
    };
    const rng = createRng(21);
    let uniques = 0;
    for (let i = 0; i < 200; i++) {
      const item = rollItem(half, rng, {
        itemLevel: 3,
        rarity: "magic",
        types: ["ring"],
      })!;
      if (item.uniqueId) {
        uniques += 1;
        expect(item.uniqueId).toBe("spark_band");
        expect(item.itemLevel).toBe(3);
      } else {
        expect(item.baseId).toBe("band");
      }
    }
    expect(uniques).toBeGreaterThan(60);
    expect(uniques).toBeLessThan(140);
  });

  it("keeps a subtype-gated affix off the wrong base", () => {
    const gated: GearCatalog = {
      ...catalog,
      bases: {
        ...catalog.bases,
        sling: {
          ...catalog.bases.bow!,
          id: "sling",
          name: "Sling",
          subtype: "sling",
          minItemLevel: 1,
        },
      },
      rarities: {
        ...catalog.rarities,
        magic: { ...catalog.rarities.magic!, minAffixes: 1, maxAffixes: 1 },
      },
      affixes: {
        deadeye: {
          id: "deadeye",
          label: "Deadeye",
          position: "prefix",
          types: ["rangedWeapon"],
          requires: { subtypes: ["bow", "crossbow"] },
          weight: 1000,
          pool: "stat",
          trigger: "hit",
          effect: { stat: "critChancePct" },
          tiers: [{ minItemLevel: 1, min: 1, max: 1 }],
        },
      },
    };
    const rng = createRng(11);
    let bows = 0;
    let slings = 0;
    for (let i = 0; i < 40; i++) {
      const item = rollItem(gated, rng, {
        itemLevel: 2,
        rarity: "magic",
        types: ["rangedWeapon"],
      })!;
      if (item.baseId === "bow") {
        bows += 1;
        expect(item.affixes.map((a) => a.id)).toEqual(["deadeye"]);
      } else {
        slings += 1;
        expect(item.affixes).toEqual([]);
      }
    }
    expect(bows).toBeGreaterThan(0);
    expect(slings).toBeGreaterThan(0);
  });

  it("caps a roll pool per item at the rarity's limit", () => {
    const pooled: GearCatalog = {
      ...catalog,
      generation: {
        ...catalog.generation,
        pools: { mechanic: { maxPerItemByRarity: { magic: 1 } } },
      },
      rarities: {
        ...catalog.rarities,
        magic: { ...catalog.rarities.magic!, minAffixes: 2, maxAffixes: 3 },
      },
      affixes: {
        thorny: {
          id: "thorny",
          label: "Thorny",
          position: "prefix",
          types: ["helm"],
          weight: 100,
          pool: "mechanic",
          trigger: "hit",
          effect: { mechanic: { kind: "thorns" } },
          tiers: [{ minItemLevel: 1, min: 2, max: 2 }],
        },
        of_frenzy: {
          id: "of_frenzy",
          label: "of Frenzy",
          position: "suffix",
          types: ["helm"],
          weight: 100,
          pool: "mechanic",
          trigger: "hit",
          effect: {
            mechanic: {
              kind: "flurry",
              weapon: "melee",
              maxStacks: 2,
              durationMs: 1000,
            },
          },
          tiers: [{ minItemLevel: 1, min: 1, max: 1 }],
        },
      },
    };
    const rng = createRng(7);
    let mechanicsSeen = 0;
    for (let i = 0; i < 100; i++) {
      const item = rollItem(pooled, rng, {
        itemLevel: 1,
        rarity: "magic",
        types: ["helm"],
      })!;
      const fromPool = item.affixes.filter(
        (a) => a.id === "thorny" || a.id === "of_frenzy",
      ).length;
      expect(fromPool).toBeLessThanOrEqual(1);
      mechanicsSeen += fromPool;
    }
    // The cap does not quietly empty the pool.
    expect(mechanicsSeen).toBeGreaterThan(0);
  });

  it("keeps a pool out at a rarity whose weight multiplier is 0", () => {
    const noMechanics: GearCatalog = {
      ...catalog,
      generation: {
        ...catalog.generation,
        pools: { mechanic: { weightMulByRarity: { magic: 0 } } },
      },
      rarities: {
        ...catalog.rarities,
        magic: { ...catalog.rarities.magic!, minAffixes: 1, maxAffixes: 1 },
      },
      affixes: {
        thorny: {
          id: "thorny",
          label: "Thorny",
          position: "prefix",
          types: ["helm"],
          weight: 1000,
          pool: "mechanic",
          trigger: "hit",
          effect: { mechanic: { kind: "thorns" } },
          tiers: [{ minItemLevel: 1, min: 2, max: 2 }],
        },
      },
    };
    const rng = createRng(3);
    for (let i = 0; i < 50; i++) {
      const item = rollItem(noMechanics, rng, {
        itemLevel: 1,
        rarity: "magic",
        types: ["helm"],
      })!;
      expect(item.affixes).toEqual([]);
    }
  });

  it("rounds a generated top-5% roll up to the tier maximum", () => {
    const wide: GearCatalog = {
      ...catalog,
      rarities: {
        ...catalog.rarities,
        magic: { ...catalog.rarities.magic!, minAffixes: 1, maxAffixes: 1 },
      },
      affixes: {
        wide: {
          id: "wide",
          label: "Wide",
          position: "prefix",
          types: ["helm"],
          weight: 1,
          pool: "stat",
          trigger: "hit",
          effect: { stat: "armour" },
          tiers: [{ minItemLevel: 1, min: 0, max: 100 }],
        },
      },
    };
    const roll = (r: number) =>
      rollItem(wide, () => r, {
        itemLevel: 1,
        rarity: "magic",
        types: ["helm"],
      })!;
    // 99 is the top 5% of 0..100, so generation stores the maximum, but the
    // roll it came from is kept under the hood.
    expect(roll(0.99).affixes).toMatchObject([
      { id: "wide", value: 100, roll: { raw: 99, min: 0, max: 100, tier: 1 } },
    ]);
    // 50 is mid-band and stays exactly as rolled.
    expect(roll(0.5).affixes).toMatchObject([
      { id: "wide", value: 50, roll: { raw: 50, min: 0, max: 100, tier: 1 } },
    ]);
    // A fractional draw keeps its 2 decimal places in gameplay.
    expect(roll(0.1234).affixes).toMatchObject([
      {
        id: "wide",
        value: 12.34,
        roll: { raw: 12.34, min: 0, max: 100, tier: 1 },
      },
    ]);
  });

  it("keeps the rolled rarity when a source makes the unique roll miss", () => {
    // Rare is 100 % unique here and the blacksmith's −50 % halves that to 50:
    // a hit rolls the rare unique, and a miss stays a plain rare. The rarity
    // is never traded down to keep it unique-only.
    const cold: GearCatalog = {
      ...catalog,
      uniqueChanceByRarity: { ...catalog.uniqueChanceByRarity, rare: 100 },
      uniqueChanceBySource: { blacksmith: -50 },
    };
    expect(uniqueChanceFor(cold, "rare", "blacksmith")).toBe(50);
    expect(
      rollItem(cold, () => 0, {
        itemLevel: 5,
        rarity: "rare",
        types: ["trinket"],
        source: "blacksmith",
      })?.uniqueId,
    ).toBe("warden_idol");
    const ring = rollItem(cold, () => 0.9, {
      itemLevel: 5,
      rarity: "rare",
      types: ["ring"],
      source: "blacksmith",
    })!;
    expect(ring.uniqueId).toBeUndefined();
    expect(ring.rarity).toBe("rare");
    expect(ring.baseId).toBe("band");
  });

  it("rolls a plain item of a guaranteed-unique rarity when no unique fits", () => {
    const rares: GearCatalog = {
      ...catalog,
      uniqueChanceByRarity: { ...catalog.uniqueChanceByRarity, rare: 100 },
    };
    // A rare unique fits a trinket at this level.
    expect(
      rollItem(rares, createRng(6), {
        itemLevel: 5,
        rarity: "rare",
        types: ["trinket"],
      })?.uniqueId,
    ).toBe("warden_idol");
    // None fits a ring, so the ring stays a plain rare.
    const ring = rollItem(rares, createRng(6), {
      itemLevel: 5,
      rarity: "rare",
      types: ["ring"],
    })!;
    expect(ring.uniqueId).toBeUndefined();
    expect(ring.rarity).toBe("rare");
    expect(ring.baseId).toBe("band");
  });

  it("tapers outdated bases from 0.5 at 4 levels stale to 0 at 8", () => {
    const gen = catalog.generation;
    expect(basePickWeight(gen, 0)).toBe(1);
    expect(basePickWeight(gen, 3)).toBe(1);
    expect(basePickWeight(gen, 4)).toBe(0.5);
    expect(basePickWeight(gen, 6)).toBeCloseTo(0.25);
    expect(basePickWeight(gen, 8)).toBe(0);
    expect(basePickWeight(gen, 20)).toBe(0);
  });

  it("returns null when no base fits and demotes affix-less magic items", () => {
    expect(
      rollItem(catalog, createRng(1), { itemLevel: 1, types: ["boots"] }),
    ).toBeNull();
    // Bows have no affix pool in the fixture, so a magic roll ends up common.
    const bow = rollItem(catalog, createRng(2), {
      itemLevel: 3,
      rarity: "magic",
      types: ["rangedWeapon"],
    })!;
    expect(bow.rarity).toBe("common");
    expect(bow.affixes).toEqual([]);
  });

  it("prefers current bases over outdated ones", () => {
    const rng = createRng(5);
    let caps = 0;
    for (let i = 0; i < 400; i++) {
      const item = rollItem(catalog, rng, {
        itemLevel: 8.7,
        rarity: "common",
        types: ["helm", "trinket"],
      })!;
      expect(item.itemLevel).toBe(8);
      if (item.baseId === "cap") caps += 1;
    }
    // cap (ilvl 1) is 7 levels stale → weight 0.125 vs idol's 0.5 at 4 stale.
    expect(caps).toBeLessThan(160);
    expect(caps).toBeGreaterThan(40);
  });

  it("never rolls bases 8 or more levels stale", () => {
    const rng = createRng(13);
    for (let i = 0; i < 200; i++) {
      const item = rollItem(catalog, rng, {
        itemLevel: 9,
        rarity: "common",
        types: ["helm", "trinket"],
      })!;
      // cap (ilvl 1) is 8 stale and gone; idol (ilvl 4) is the only base left.
      expect(item.baseId).toBe("idol");
    }
  });

  it("resolves band params from the seeded RNG, and leaves plain params draw-free", () => {
    const plain = catalog.affixes.of_burning!;
    const banded: AffixDef = {
      ...plain,
      effect: {
        proc: "dot",
        damageType: "fire",
        chancePct: { min: 18, max: 22 },
        ms: { min: 2000, max: 3000 },
      },
    };
    const first = resolveAffixParams(banded, createRng(5))!;
    const second = resolveAffixParams(banded, createRng(5))!;
    expect(first).toEqual(second);
    expect(first.chancePct).toBeGreaterThanOrEqual(18);
    expect(first.chancePct).toBeLessThanOrEqual(22);
    expect(first.ms).toBeGreaterThanOrEqual(2000);
    expect(first.ms).toBeLessThanOrEqual(3000);
    // A value band rolls to 2 decimals; a millisecond window stays whole.
    expect(Math.round(first.chancePct! * 100) / 100).toBe(first.chancePct);
    expect(Number.isInteger(first.ms)).toBe(true);
    expect(resolveAffixParams(plain, createRng(5))).toBeUndefined();
  });

  it("persists the rolled band params on the rolled affix", () => {
    const banded: AffixDef = {
      ...catalog.affixes.of_burning!,
      effect: {
        proc: "dot",
        damageType: "fire",
        chancePct: { min: 18, max: 22 },
        ms: { min: 2000, max: 3000 },
      },
    };
    const withBand: GearCatalog = { ...catalog, affixes: { banded } };
    const item = rollItem(withBand, createRng(3), {
      itemLevel: 1,
      rarity: "magic",
      types: ["meleeWeapon"],
    })!;
    expect(item.affixes).toHaveLength(1);
    const params = item.affixes[0]!.params!;
    expect(params.chancePct).toBeGreaterThanOrEqual(18);
    expect(params.chancePct).toBeLessThanOrEqual(22);
    expect(params.ms).toBeGreaterThanOrEqual(2000);
    expect(params.ms).toBeLessThanOrEqual(3000);
  });

  it("rolls a base implicit to 2 decimals like an affix value", () => {
    const withImplicit: GearCatalog = {
      ...catalog,
      subtypes: {
        ...catalog.subtypes,
        leather: {
          ...catalog.subtypes.leather!,
          implicit: { stat: "maxHp", min: 3, max: 6 },
        },
      },
    };
    const drawn = new Set<number>();
    for (let seed = 1; seed <= 12; seed++) {
      const item = rollItem(withImplicit, createRng(seed), {
        itemLevel: 1,
        rarity: "common",
        types: ["helm"],
      })!;
      expect(item.implicit).toBeGreaterThanOrEqual(3);
      expect(item.implicit).toBeLessThanOrEqual(6);
      expect(Math.round(item.implicit! * 100) / 100).toBe(item.implicit);
      drawn.add(item.implicit!);
    }
    // An implicit is a value, so it keeps fractions instead of whole numbers
    // only.
    expect([...drawn].some((value) => !Number.isInteger(value))).toBe(true);
  });
});
