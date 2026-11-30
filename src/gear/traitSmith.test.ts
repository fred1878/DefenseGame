import { describe, expect, it } from "vitest";
import { panelCatalog, panelSave } from "../test/gearPanelFixture";
import type { GearCatalog, ItemInstance, ItemTraitDef } from "./gearTypes";
import { resolveItem } from "./itemStats";
import {
  checkImprint,
  imprintCost,
  imprintTrait,
  itemTraits,
  salvageLessons,
  salvageTrait,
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
    nimble: trait("nimble", { exclusiveGroup: "defence" }),
    hollow: trait("hollow", {
      minRarity: "rare",
      exclusiveGroup: "defence",
      learnable: false,
    }),
    overgrown: trait("overgrown", {
      minRarity: "rare",
      exclusiveGroup: "defence",
    }),
    ancient: trait("ancient", { minRarity: "epic", pricePoints: 18 }),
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

describe("Traitwright slots and pricing", () => {
  it("gives up to three imprinted traits by rarity and none on common gear", () => {
    expect(traitSlots("common")).toBe(0);
    expect(traitSlots("magic")).toBe(1);
    expect(traitSlots("rare")).toBe(2);
    expect(traitSlots("epic")).toBe(3);
  });

  it("charges pricePoints scaled by item level, rounded to 5 gold", () => {
    expect(imprintCost(catalog.traits.keen!, 0)).toBe(50);
    expect(imprintCost(catalog.traits.keen!, 10)).toBe(170);
    expect(imprintCost(catalog.traits.ancient!, 30)).toBe(610);
  });
});

describe("salvage", () => {
  it("teaches every learnable trait the item carries that is still unknown", () => {
    const held = item(1, { traits: ["keen", "hollow"] });
    expect(salvageLessons(catalog, held, []).map((t) => t.id)).toEqual([
      "keen",
    ]);
    expect(salvageLessons(catalog, held, ["keen"])).toEqual([]);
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
    const plain = panelSave(1, 100, [item(2)]);
    expect(salvageTrait(catalog, plain, 2)).toBeNull();
  });
});

describe("imprint", () => {
  it("refuses traits the player has not learned", () => {
    const check = checkImprint(catalog, panelSave(1, 999), item(1), "keen");
    expect(check.ok).toBe(false);
    expect(!check.ok && check.reason).toBe("not-learned");
  });

  it("passes and prices the imprint once the trait is learned", () => {
    const save = { ...panelSave(1, 999), learnedTraits: ["keen"] };
    const check = checkImprint(catalog, save, item(1), "keen");
    expect(check).toEqual({
      ok: true,
      trait: catalog.traits.keen,
      cost: 170,
    });
  });

  it("explains each refusal", () => {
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
    expect(reason(learned(999, "ancient"), item(1), "ancient")).toBe("rarity");
    expect(
      reason(
        learned(999, "nimble", "overgrown"),
        item(1, { traits: ["nimble"] }),
        "overgrown",
      ),
    ).toBe("conflict");
    expect(reason(learned(999, "hollow"), item(1), "hollow")).toBe(
      "not-learned",
    );
  });

  it("takes the gold, stores the trait and resolves its bonus", () => {
    const save = {
      ...panelSave(1, 999, [item(1)]),
      learnedTraits: ["keen"],
    };
    const next = imprintTrait(catalog, save, 1, "keen")!;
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
  });

  it("does nothing when the check refuses", () => {
    expect(
      imprintTrait(catalog, panelSave(1, 999), item(1).uid, "keen"),
    ).toBeNull();
  });
});
