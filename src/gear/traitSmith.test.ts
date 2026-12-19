import { describe, expect, it } from "vitest";
import { panelCatalog, panelSave } from "../test/gearPanelFixture";
import type { GearCatalog, ItemInstance, ItemTraitDef } from "./gearTypes";
import { resolveItem } from "./itemStats";
import {
  checkImprint,
  imprintCost,
  imprintTrait,
  itemTraits,
  salvageLesson,
  salvageTrait,
  traitHasRuntimeEffect,
  traitSlots,
} from "./traitSmith";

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

const catalog: GearCatalog = {
  ...panelCatalog,
  traits: {
    keen: trait("keen", {
      pricePoints: 12,
      effects: { modifiers: [{ stat: "critChancePct", value: 4 }] },
    }),
    nimble: trait("nimble", {
      exclusiveGroup: "defence",
      effects: { modifiers: [{ stat: "moveSpeedPct", value: 8 }] },
    }),
    overgrown: trait("overgrown", {
      minRarity: "rare",
      exclusiveGroup: "defence",
      effects: { mechanics: [{ kind: "thorns", flat: 2 }] },
    }),
    hollow: trait("hollow", {
      minRarity: "rare",
      exclusiveGroup: "defence",
      learnable: false,
      effects: { affixCountBonus: 2 },
    }),
    ancient: trait("ancient", {
      learnable: false,
      pricePoints: 18,
      effects: { affixValueMulPct: 25 },
    }),
  },
};

const item = (
  uid: number,
  extra: Partial<ItemInstance> = {},
): ItemInstance => ({
  uid,
  baseId: "iron_sword",
  rarity: "rare",
  itemLevel: 10,
  affixes: [],
  ...extra,
});

describe("Traitwright slots, pricing and the runtime gate", () => {
  it("gives up to three imprinted traits by rarity and none on common gear", () => {
    expect(traitSlots("common")).toBe(0);
    expect(traitSlots("magic")).toBe(1);
    expect(traitSlots("rare")).toBe(2);
    expect(traitSlots("epic")).toBe(3);
    expect(traitSlots("legendary")).toBe(0);
  });

  it("charges pricePoints scaled by item level, rounded to 5 gold", () => {
    expect(imprintCost(catalog.traits.keen!, 0)).toBe(50);
    expect(imprintCost(catalog.traits.keen!, 10)).toBe(170);
    expect(imprintCost(catalog.traits.ancient!, 30)).toBe(610);
  });

  it("knows which traits do something after the roll", () => {
    expect(traitHasRuntimeEffect(catalog.traits.keen!)).toBe(true);
    expect(traitHasRuntimeEffect(catalog.traits.ancient!)).toBe(false);
    expect(traitHasRuntimeEffect(catalog.traits.hollow!)).toBe(false);
  });
});

describe("salvage", () => {
  it("teaches a learnable trait that still does something", () => {
    const held = item(1, { traits: ["keen", "hollow"] });
    expect(salvageLesson(catalog, held, [])?.id).toBe("keen");
    expect(salvageLesson(catalog, held, ["keen"])).toBeUndefined();
  });

  it("never teaches a roll-time-only trait, even if it is marked learnable", () => {
    const rollTime = {
      ...catalog,
      traits: {
        bound: trait("bound", { effects: { affixValueMulPct: 30 } }),
      },
    };
    expect(
      salvageLesson(rollTime, item(1, { traits: ["bound"] }), []),
    ).toBeUndefined();
  });

  it("teaches the trait and destroys the bag item", () => {
    const save = panelSave(1, 100, [item(1, { traits: ["keen"] })]);
    const out = salvageTrait(catalog, save, 1);
    expect(out?.learned.id).toBe("keen");
    expect(out?.save.learnedTraits).toEqual(["keen"]);
    expect(out?.save.gear.items).toEqual([]);
  });

  it("never salvages equipped gear or an item with nothing to teach", () => {
    const save = panelSave(1, 100, [item(1, { traits: ["keen"] })], {
      meleeWeapon: 1,
    });
    expect(salvageTrait(catalog, save, 1)).toBeNull();
    expect(salvageTrait(catalog, panelSave(1, 100, [item(2)]), 2)).toBeNull();
  });

  it("never salvages a locked piece, but still imprints one", () => {
    const save = panelSave(1, 999, [item(1, { traits: ["keen"] })]);
    const locked = { ...save, gear: { ...save.gear, lockedUids: [1] } };
    expect(salvageTrait(catalog, locked, 1)).toBeNull();
    // Imprinting keeps the item, so the lock does not block it.
    const imprinted = imprintTrait(
      catalog,
      { ...locked, learnedTraits: ["nimble"] },
      1,
      "nimble",
    );
    expect(
      itemTraits(catalog, imprinted!.gear.items[0]!).map((t) => t.id),
    ).toEqual(["keen", "nimble"]);
  });
});

describe("imprint", () => {
  const learned = (gold: number, ...ids: string[]) => ({
    ...panelSave(1, gold),
    learnedTraits: ids,
  });
  const reason = (
    save: ReturnType<typeof learned>,
    it: ItemInstance,
    id: string,
  ) => {
    const c = checkImprint(catalog, save, it, id);
    return c.ok ? "ok" : c.reason;
  };

  it("prices a learned trait for the selected item", () => {
    const check = checkImprint(catalog, learned(999, "keen"), item(1), "keen");
    expect(check).toEqual({ ok: true, cost: 170 });
  });

  it("refuses a trait the player has not learned", () => {
    expect(reason(learned(999), item(1), "keen")).toBe("not-learned");
  });

  it("refuses a roll-time-only trait instead of taking gold for nothing", () => {
    expect(reason(learned(999, "ancient"), item(1), "ancient")).toBe(
      "roll-time",
    );
    const rooted = {
      ...catalog,
      traits: { bound: trait("bound", { effects: { affixValueMulPct: 30 } }) },
    };
    const check = checkImprint(rooted, learned(999, "bound"), item(1), "bound");
    expect(check.ok ? "ok" : check.reason).toBe("roll-time");
  });

  it("explains the other refusals", () => {
    expect(reason(learned(999, "keen"), item(1), "nope")).toBe("unknown-trait");
    expect(reason(learned(10, "keen"), item(1), "keen")).toBe("gold");
    expect(
      reason(learned(999, "keen"), item(1, { traits: ["keen"] }), "keen"),
    ).toBe("carried");
    expect(
      reason(
        learned(999, "keen", "nimble"),
        item(1, { rarity: "magic", traits: ["keen"] }),
        "nimble",
      ),
    ).toBe("no-slots");
    expect(
      reason(
        learned(999, "overgrown"),
        item(1, { rarity: "magic" }),
        "overgrown",
      ),
    ).toBe("rarity");
    expect(
      reason(
        learned(999, "nimble", "overgrown"),
        item(1, { traits: ["nimble"] }),
        "overgrown",
      ),
    ).toBe("conflict");
  });

  it("refuses a trait its base's subtype tags do not allow", () => {
    const tagged: GearCatalog = {
      ...catalog,
      subtypes: {
        ...catalog.subtypes,
        sword: { ...catalog.subtypes.sword!, tags: ["blade"] },
      },
      traits: {
        ...catalog.traits,
        bladed: trait("bladed", {
          effects: {
            requiresSubtypeTags: ["blade"],
            modifiers: [{ stat: "attackSpeedPct", value: 5 }],
          },
        }),
      },
    };
    const save = learned(999, "bladed");
    // The same gate the roll uses: a sword base carries the tag, a cap does not.
    expect(checkImprint(tagged, save, item(1), "bladed").ok).toBe(true);
    expect(
      checkImprint(tagged, save, item(2, { baseId: "leather_cap" }), "bladed"),
    ).toEqual({ ok: false, reason: "subtype" });
  });

  it("refuses a trait that would strip a unique's own rows", () => {
    const sapping = trait("sapping", {
      effects: {
        modifiers: [{ stat: "maxHp", value: 2 }],
        banStats: ["armour"],
      },
    });
    const armored: GearCatalog = {
      ...catalog,
      traits: { ...catalog.traits, sapping },
      uniques: {
        ...catalog.uniques,
        sapping_cap: {
          id: "sapping_cap",
          name: "Sapping Cap",
          rarity: "magic",
          baseId: "leather_cap",
          itemLevel: 1,
          maxItemLevel: 9,
          price: 50,
          modifiers: [{ stat: "armour", value: 3 }],
          procs: [],
          mechanics: [],
          active: null,
          note: "",
        },
      },
    };
    const save = learned(999, "sapping");
    const unique = item(1, {
      baseId: "leather_cap",
      rarity: "magic",
      uniqueId: "sapping_cap",
    });
    expect(checkImprint(armored, save, unique, "sapping")).toEqual({
      ok: false,
      reason: "incompatible",
    });
    // A plain base keeps the trade: the banned armour is the trait's price.
    const plain = item(2, { baseId: "leather_cap", rarity: "magic" });
    expect(checkImprint(armored, save, plain, "sapping").ok).toBe(true);
  });

  it("takes the gold, stores the trait and resolves its bonus", () => {
    const save = learned(999, "keen");
    const withItem = { ...save, gear: { ...save.gear, items: [item(1)] } };
    const next = imprintTrait(catalog, withItem, 1, "keen")!;
    expect(next.gold).toBe(999 - 170);
    expect(itemTraits(catalog, next.gear.items[0]!).map((t) => t.id)).toEqual([
      "keen",
    ]);
    const resolved = resolveItem(catalog, next.gear.items[0]!)!;
    expect(resolved.traits.map((t) => t.label)).toEqual(["keen"]);
    expect(
      resolved.modifiers.some(
        (m) => m.stat === "critChancePct" && m.value === 4,
      ),
    ).toBe(true);
    expect(resolved.traitModifierSources).toEqual(["keen"]);
  });

  it("does nothing when the check refuses or the item is equipped", () => {
    const save = learned(999);
    const withItem = { ...save, gear: { ...save.gear, items: [item(1)] } };
    expect(imprintTrait(catalog, withItem, 1, "keen")).toBeNull();
    const equipped = {
      ...learned(999, "keen"),
      gear: { ...save.gear, items: [item(1)], equipped: { meleeWeapon: 1 } },
    };
    expect(imprintTrait(catalog, equipped, 1, "keen")).toBeNull();
  });
});
