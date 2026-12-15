import { describe, expect, it } from "vitest";
import { gearFixture } from "../test/gearFixture";
import { compareGear } from "./gearCompare";
import { diffGear } from "./gearText";
import {
  baseTypeLabel,
  procCardParts,
  rampLabel,
  traitEffectSummary,
} from "./gearText";
import { equipItem } from "./inventory";
import { affixTierFor } from "./itemGen";
import { resolveItem } from "./itemStats";
import {
  baseAllowsTrait,
  rollTrait,
  traitFitsUnique,
  traitPool,
} from "./traits";
import type {
  AffixDef,
  GearCatalog,
  ItemInstance,
  ItemTraitDef,
  SaveGear,
} from "./gearTypes";

const catalog = gearFixture();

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

const gear = (items: ItemInstance[], equipped = {}): SaveGear => ({
  items,
  equipped,
  nextUid: 100,
});

const trait = (patch: Partial<ItemTraitDef> = {}): ItemTraitDef => ({
  id: "hollow",
  label: "Hollow",
  weight: 1,
  minRarity: "common",
  stackable: true,
  learnable: false,
  pricePoints: 0,
  effects: {},
  ...patch,
});

describe("gear text edges", () => {
  it("reads a one-stack ramp as a single stack", () => {
    expect(
      rampLabel({
        key: "1:of_haste",
        source: "consecutiveHit",
        perStack: 2,
        maxStacks: 1,
        decayMs: 1500,
        modifier: { stat: "attackSpeedPct", value: 2 },
      }),
    ).toContain("up to 1 stack;");
  });

  it("names a non-fire dot by its element", () => {
    expect(
      procCardParts({
        kind: "dot",
        damageType: "frost",
        chancePct: 100,
        dps: 5,
        ms: 1000,
      }).before,
    ).toBe("Frost DoT ");
  });

  it("reads a ring by its type even with a subtype label", () => {
    const r = resolveItem(catalog, item(1, "band"))!;
    expect(baseTypeLabel({ ...r, subtypeLabel: "Band" })).toBe("Ring");
  });

  it("sums a trait's value multiplier and death rule", () => {
    expect(
      traitEffectSummary(
        trait({ effects: { affixValueMulPct: 20, onDeath: "destroy" } }),
      ),
    ).toBe("affix values +20% · shatters on death");
  });
});

describe("trait edges", () => {
  it("fails a tag gate on a base with no subtype or an unknown one", () => {
    const gated = trait({ effects: { requiresSubtypeTags: ["fast"] } });
    const { subtype: _subtype, ...noSubtype } = catalog.bases.cap!;
    expect(baseAllowsTrait(catalog, gated, noSubtype)).toBe(false);
    expect(
      baseAllowsTrait(catalog, gated, {
        ...catalog.bases.cap!,
        subtype: "ghost" as never,
      }),
    ).toBe(false);
  });

  it("drops a zero-weight trait from the pool", () => {
    const cat: GearCatalog = {
      ...catalog,
      traits: {
        ...catalog.traits,
        weightless: trait({ id: "weightless", weight: 0 }),
      },
    };
    expect(
      traitPool(cat, "common", cat.bases.cap!).map((t) => t.id),
    ).not.toContain("weightless");
  });

  it("fits a unique when the trait bans nothing or the base is unknown", () => {
    const unique = catalog.uniques.spark_band!;
    expect(traitFitsUnique(catalog, trait(), unique)).toBe(true);
    expect(
      traitFitsUnique(catalog, trait({ effects: { banStats: ["armour"] } }), {
        ...unique,
        baseId: "ghost",
      }),
    ).toBe(true);
  });

  it("rolls no trait when the rarity has no chance", () => {
    expect(
      rollTrait(catalog, () => 0.5, "common", catalog.bases.cap!),
    ).toBeNull();
  });
});

describe("compare edges", () => {
  it("shows an active unique as a gained effect", () => {
    const cat: GearCatalog = {
      ...catalog,
      uniques: {
        ...catalog.uniques,
        rally_band: {
          ...catalog.uniques.spark_band!,
          id: "rally_band",
          active: {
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
        },
      },
    };
    const before = gear([
      item(1, "band", { rarity: "magic", uniqueId: "rally_band" }),
    ]);
    const rows = compareGear(cat, gear([]), equipItem(cat, before, 1));
    expect(rows.some((r) => r.label.startsWith("Active ·"))).toBe(true);
  });

  it("shows no effect row when both sides grant the same unique", () => {
    const before = gear([
      item(1, "band", { rarity: "magic", uniqueId: "spark_band" }),
    ]);
    const after = equipItem(catalog, before, 1);
    const rows = compareGear(catalog, equipItem(catalog, before, 1), after);
    expect(rows.some((r) => r.label.startsWith("Unique ·"))).toBe(false);
  });

  it("diffs a split that only the before side has", () => {
    const kindling: AffixDef = {
      id: "kindling",
      label: "Kindling",
      position: "prefix",
      types: ["helm"],
      weight: 1,
      pool: "stat",
      trigger: "hit",
      effect: { split: "gain", from: "physical", to: "fire", scope: "weapon" },
      tiers: [{ minItemLevel: 1, min: 10, max: 10 }],
    };
    const cat: GearCatalog = {
      ...catalog,
      affixes: { ...catalog.affixes, kindling },
    };
    const before = gear([
      item(1, "cap", { affixes: [{ id: "kindling", value: 10 }] }),
    ]);
    const rows = diffGear(cat, equipItem(cat, before, 1), gear([]));
    expect(rows.some((r) => r.label === "Fire gain")).toBe(true);
  });

  it("drops a split change under the epsilon", () => {
    const kindling: AffixDef = {
      id: "kindling",
      label: "Kindling",
      position: "prefix",
      types: ["helm"],
      weight: 1,
      pool: "stat",
      trigger: "hit",
      effect: { split: "gain", from: "physical", to: "fire", scope: "weapon" },
      tiers: [{ minItemLevel: 1, min: 10, max: 10 }],
    };
    const cat: GearCatalog = {
      ...catalog,
      affixes: { ...catalog.affixes, kindling },
    };
    const before = gear([
      item(1, "cap", { affixes: [{ id: "kindling", value: 10 }] }),
    ]);
    const after = gear([
      item(2, "cap", { affixes: [{ id: "kindling", value: 10.01 }] }),
    ]);
    const rows = diffGear(
      cat,
      equipItem(cat, before, 1),
      equipItem(cat, after, 2),
    );
    expect(rows.some((r) => r.label === "Fire gain")).toBe(false);
  });

  it("reads a faster swing as a negative time change", () => {
    const after = gear([
      item(1, "cap", { affixes: [{ id: "of_haste", value: 50 }] }),
    ]);
    const rows = diffGear(catalog, gear([]), equipItem(catalog, after, 1));
    const swing = rows.find((r) => r.label === "Swing time");
    expect(swing?.text.startsWith("−")).toBe(true);
  });
});

describe("item generation edges", () => {
  it("keeps the first tier when a later one is lower", () => {
    const def: AffixDef = {
      id: "probe",
      label: "Probe",
      position: "prefix",
      types: ["helm"],
      weight: 1,
      pool: "stat",
      trigger: "hit",
      effect: { stat: "armour" },
      tiers: [
        { minItemLevel: 5, min: 1, max: 2 },
        { minItemLevel: 1, min: 3, max: 4 },
      ],
    };
    expect(affixTierFor(def, 10)?.minItemLevel).toBe(5);
  });
});
