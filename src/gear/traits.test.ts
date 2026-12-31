import { describe, expect, it } from "vitest";
import { createRng } from "../core/rng";
import { gearFixture } from "../test/gearFixture";
import type { GearCatalog, ItemTraitDef } from "./gearTypes";
import { rollItem } from "./itemGen";
import { resolveItem, sumItemStats } from "./itemStats";
import {
  canAddTrait,
  itemCannotUnequip,
  unequipLockTrait,
  rollTrait,
  traitChance,
  traitGenerationEffects,
  traitPool,
} from "./traits";

const trait = (
  id: string,
  extra: Partial<ItemTraitDef> = {},
): ItemTraitDef => ({
  id,
  label: id,
  weight: 10,
  minRarity: "magic",
  stackable: true,
  learnable: true,
  pricePoints: 5,
  effects: {},
  ...extra,
});

const base = gearFixture();

const withTraits = (traits: Record<string, ItemTraitDef>): GearCatalog => ({
  ...base,
  generation: { ...base.generation, traitChanceByRarity: { magic: 100 } },
  traits,
});

describe("base implicits", () => {
  const withImplicit = (): GearCatalog => {
    const fixture = gearFixture();
    return {
      ...fixture,
      subtypes: {
        ...fixture.subtypes,
        leather: {
          ...fixture.subtypes.leather!,
          implicit: { stat: "maxHp", min: 3, max: 3 },
        },
      },
    };
  };

  it("rolls one value for a subtype that has an implicit", () => {
    const catalog = withImplicit();
    const item = rollItem(catalog, createRng(1), {
      itemLevel: 2,
      rarity: "common",
      types: ["helm"],
    })!;
    expect(item.implicit).toBe(3);
    const r = resolveItem(catalog, { uid: 1, ...item })!;
    expect(r.implicit).toEqual({ stat: "maxHp", value: 3 });
    // It leads the base stats but is not an affix.
    expect(r.modifiers[0]).toEqual({ stat: "maxHp", value: 3 });
    expect(item.affixes).toEqual([]);
  });

  it("leaves the value off when the subtype has no implicit", () => {
    const catalog = gearFixture();
    const item = rollItem(catalog, createRng(1), {
      itemLevel: 2,
      rarity: "common",
      types: ["helm"],
    })!;
    expect(item.implicit).toBeUndefined();
    const r = resolveItem(catalog, { uid: 1, ...item })!;
    expect(r.implicit).toBeUndefined();
  });
});

describe("trait rolls", () => {
  it("needs a per-rarity chance before it rolls", () => {
    const catalog: GearCatalog = {
      ...base,
      generation: { ...base.generation, traitChanceByRarity: {} },
      traits: { keen: trait("keen") },
    };
    const item = rollItem(catalog, createRng(3), {
      itemLevel: 2,
      rarity: "magic",
    })!;
    expect(traitChance(catalog, "magic")).toBe(0);
    expect(item.traits).toBeUndefined();
  });

  it("rolls the one available trait at 100%", () => {
    const catalog = withTraits({
      keen: trait("keen", {
        effects: { modifiers: [{ stat: "critChancePct", value: 4 }] },
      }),
    });
    const item = rollItem(catalog, createRng(3), {
      itemLevel: 2,
      rarity: "magic",
    })!;
    expect(item.traits).toEqual(["keen"]);
    const r = resolveItem(catalog, { uid: 1, ...item })!;
    expect(r.traits.map((t) => t.id)).toEqual(["keen"]);
    expect(r.modifiers).toContainEqual({ stat: "critChancePct", value: 4 });
  });

  it("detects cannotUnequip on carried traits", () => {
    const catalog = withTraits({
      cursed: trait("cursed", { effects: { cannotUnequip: true } }),
      keen: trait("keen", {
        effects: { modifiers: [{ stat: "critChancePct", value: 4 }] },
      }),
    });
    const bound = {
      uid: 1,
      baseId: "cap",
      rarity: "common" as const,
      itemLevel: 1,
      affixes: [],
      traits: ["cursed", "unknown"],
    };
    expect(unequipLockTrait(catalog, bound)?.id).toBe("cursed");
    expect(itemCannotUnequip(catalog, bound)).toBe(true);
    expect(itemCannotUnequip(catalog, { ...bound, traits: ["keen"] })).toBe(
      false,
    );
    const { traits: _traits, ...noTraitList } = bound;
    expect(itemCannotUnequip(catalog, noTraitList)).toBe(false);
  });

  it("filters by minRarity and subtype tags", () => {
    const catalog = withTraits({
      epic_only: trait("epic_only", { minRarity: "epic" }),
      bow_only: trait("bow_only", {
        effects: { requiresSubtypeTags: ["bow"] },
      }),
    });
    const blade = catalog.bases.blade!;
    expect(traitPool(catalog, "magic", blade)).toEqual([]);
  });

  it("rolls a subtype-tag trait only on a matching base", () => {
    const fixture = withTraits({
      bow_only: trait("bow_only", {
        effects: { requiresSubtypeTags: ["bow"] },
      }),
    });
    const catalog: GearCatalog = {
      ...fixture,
      subtypes: {
        ...fixture.subtypes,
        bow: { ...fixture.subtypes.bow!, tags: ["bow"] },
      },
    };
    const bow = rollTrait(catalog, createRng(1), "magic", catalog.bases.bow!);
    const blade = rollTrait(
      catalog,
      createRng(1),
      "magic",
      catalog.bases.blade!,
    );
    expect(bow?.id).toBe("bow_only");
    expect(blade).toBeNull();
  });

  it("adds bonus affixes and bans stats through generation effects", () => {
    const catalog = withTraits({
      hollow: trait("hollow", {
        effects: { affixCountBonus: 2, banStats: ["armour"] },
      }),
    });
    const plain: GearCatalog = {
      ...withTraits({}),
      generation: { ...base.generation, traitChanceByRarity: {} },
    };
    let banned = 0;
    for (let i = 0; i < 12; i++) {
      const item = rollItem(catalog, createRng(i + 1), {
        itemLevel: 5,
        rarity: "magic",
      })!;
      expect(item.traits).toEqual(["hollow"]);
      banned += item.affixes.filter((a) => a.id === "tough").length;
    }
    expect(banned).toBe(0);
    const withHollow = rollItem(catalog, createRng(7), {
      itemLevel: 5,
      rarity: "magic",
    })!;
    const without = rollItem(plain, createRng(7), {
      itemLevel: 5,
      rarity: "magic",
    })!;
    expect(withHollow.affixes.length).toBeGreaterThanOrEqual(
      without.affixes.length,
    );
  });

  it("treats a same-group trait as exclusive and the same trait as unstackable only when told", () => {
    const hollow = trait("hollow", { exclusiveGroup: "defence" });
    const overgrown = trait("overgrown", { exclusiveGroup: "defence" });
    const nimble = trait("nimble");
    expect(canAddTrait(hollow, [overgrown])).toBe(false);
    expect(canAddTrait(nimble, [hollow])).toBe(true);
    const bound = trait("bound", { stackable: false });
    expect(canAddTrait(bound, [bound])).toBe(false);
    expect(canAddTrait(hollow, [hollow])).toBe(true);
  });

  it("folds generation effects across traits", () => {
    const e = traitGenerationEffects([
      trait("a", { effects: { affixCountBonus: 1, affixValueMulPct: 25 } }),
      trait("b", {
        effects: {
          affixCountBonus: 2,
          affixValueMulPct: 20,
          banStats: ["armour"],
        },
      }),
    ]);
    expect(e.affixCountBonus).toBe(3);
    expect(e.affixValueMul).toBeCloseTo(1.5, 5);
    expect(e.banStats.has("armour")).toBe(true);
  });

  it("applies trait mechanics while equipped, sourced per trait", () => {
    const catalog = withTraits({
      wallforged: trait("wallforged", {
        effects: {
          mechanics: [{ kind: "wallbond", rangeWu: 200, damagePct: 12 }],
        },
      }),
    });
    const item = rollItem(catalog, createRng(2), {
      itemLevel: 4,
      rarity: "magic",
    })!;
    const r = resolveItem(catalog, { uid: 1, ...item })!;
    expect(r.mechanics).toContainEqual({
      kind: "wallbond",
      rangeWu: 200,
      damagePct: 12,
    });
    const stats = sumItemStats(catalog, [r]);
    expect(stats.mechanics.some((m) => m.kind === "wallbond")).toBe(true);
  });
});
