import { describe, expect, it } from "vitest";
import { gearFixture } from "../test/gearFixture";
import { AFFIX_ROLL_COLORS } from "./affixQuality";
import { itemInfoView } from "./itemInfo";
import { affixRollRange, affixValueColor, resolveItem } from "./itemStats";
import type { AffixDef, ItemInstance } from "./gearTypes";

const catalog = gearFixture();

const inst = (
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

const rolled = (): ItemInstance =>
  inst(1, "cap", {
    affixes: [
      {
        id: "tough",
        value: 1.25,
        roll: { raw: 1.25, min: 1, max: 2, tier: 1 },
      },
    ],
  });

const byTitle = (view: ReturnType<typeof itemInfoView>, title: string) =>
  view.sections.find((s) => s.title === title)!;

const field = (
  view: ReturnType<typeof itemInfoView>,
  title: string,
  label: string,
) => byTitle(view, title).fields.find((f) => f.label === label)!;

describe("itemInfoView", () => {
  it("shows the identity, rarity and base rows from the data files", () => {
    const r = resolveItem(catalog, rolled())!;
    const view = itemInfoView(catalog, r, { sellBackPct: 30 });
    expect(view.color).toBe(catalog.rarities.common!.color);
    expect(view.subtitle).toBe("Common · Leather Helm · ilvl 1 · cap");
    expect(field(view, "Identity", "base").value).toBe("Cap (cap)");
    expect(field(view, "Identity", "type").value).toBe("Helm (helm)");
    expect(field(view, "Identity", "subtype").value).toBe("Leather (leather)");
    expect(field(view, "Identity", "uid").value).toBe("1");
    expect(field(view, "Rarity data", "min / max affixes").value).toBe("0 / 0");
    expect(field(view, "Rarity data", "unique chance").value).toBe("0%");
    expect(field(view, "Base data", "base.price").value).toBe("10g");
    expect(field(view, "Base data", "base.minItemLevel").value).toBe("1");
    // One 25% roll prices the item at 9g (10 × 0.92 quality), sell 30% = 2g.
    expect(field(view, "Value", "sell (30%)").value).toBe("2g");
  });

  it("shows a resolved split in the gameplay numbers", () => {
    const gain: AffixDef = {
      id: "of_kindling",
      label: "of Kindling",
      position: "suffix",
      types: ["meleeWeapon"],
      weight: 1,
      pool: "mechanic",
      trigger: "hit",
      effect: {
        split: "gain",
        from: "physical",
        to: "fire",
        scope: "weapon",
        splashPct: 50,
        radiusWu: 150,
      },
      tiers: [{ minItemLevel: 1, min: 10, max: 20 }],
    };
    const splitCatalog = {
      ...catalog,
      affixes: { ...catalog.affixes, of_kindling: gain },
    };
    const r = resolveItem(
      splitCatalog,
      inst(1, "blade", {
        rarity: "magic",
        affixes: [{ id: "of_kindling", value: 20 }],
      }),
    )!;
    const fieldRow = field(
      itemInfoView(splitCatalog, r),
      "Gameplay numbers",
      "gain:fire",
    );
    expect(fieldRow.value).toBe(
      "20% · 20% of physical damage added as fire on weapon hits · splash 50% within 150 wu",
    );
  });

  it("lists a ramp in the gameplay numbers", () => {
    const ramp: AffixDef = {
      id: "ramp_haste",
      label: "Ramp Haste",
      position: "suffix",
      types: ["helm"],
      weight: 1,
      pool: "stat",
      trigger: "hit",
      effect: {
        stat: "attackSpeedPct",
        ramp: {
          source: "consecutiveHit",
          perStack: { min: 2, max: 2 },
          maxStacks: { min: 3, max: 3 },
          decayMs: { min: 1500, max: 1500 },
        },
      },
      tiers: [{ minItemLevel: 1, min: 5, max: 5 }],
    };
    const cat = {
      ...catalog,
      affixes: { ...catalog.affixes, ramp_haste: ramp },
    };
    const r = resolveItem(
      cat,
      inst(1, "cap", { affixes: [{ id: "ramp_haste", value: 5 }] }),
    )!;
    const view = itemInfoView(cat, r);
    expect(
      field(view, "Gameplay numbers", "ramp:consecutiveHit").value,
    ).toContain("Attack speed");
  });

  it("derives groups, tags and elements at runtime", () => {
    const r = resolveItem(catalog, rolled())!;
    const view = itemInfoView(catalog, r);
    expect(field(view, "Groups, tags & elements", "groups").value).toBe(
      "Armour, Head, helm",
    );
    expect(field(view, "Groups, tags & elements", "equip slots").value).toBe(
      "helm",
    );
    expect(field(view, "Groups, tags & elements", "tags").value).toContain(
      "prefix",
    );
    expect(field(view, "Groups, tags & elements", "elements").value).toBe("—");

    const blade = resolveItem(catalog, inst(2, "blade"))!;
    expect(
      field(itemInfoView(catalog, blade), "Groups, tags & elements", "groups")
        .value,
    ).toBe("Weapon, Melee, meleeWeapon");
    expect(
      field(itemInfoView(catalog, blade), "Groups, tags & elements", "tags")
        .value,
    ).toBe("melee, sword");
  });

  it("lists the saved roll range, raw draw and band for each affix", () => {
    const r = resolveItem(catalog, rolled())!;
    const view = itemInfoView(catalog, r);
    expect(field(view, "Roll #1 · Tough", "id").value).toBe("tough");
    expect(field(view, "Roll #1 · Tough", "tier").value).toBe(
      "min ilvl 1 · range 1–2",
    );
    expect(field(view, "Roll #1 · Tough", "rolled (raw → stored)").value).toBe(
      "1.25 → 1.25",
    );
    expect(field(view, "Roll #1 · Tough", "quality").value).toBe("25% · magic");
    expect(field(view, "Roll #1 · Tough", "effect").value).toBe("stat: armour");
  });

  it("shows the unrounded gameplay number for each stat source", () => {
    const r = resolveItem(catalog, rolled())!;
    const view = itemInfoView(catalog, r);
    const armour = byTitle(view, "Gameplay numbers").fields.filter(
      (f) => f.label === "armour",
    );
    // Base armour first, then the rolled line at its raw 2-decimal value.
    expect(armour.map((f) => f.value)).toEqual([
      "10 (base) · +10 Armour",
      "1.25 (rolled) · +1.25 Armour",
    ]);
    expect(field(view, "Gameplay numbers", "maxHp").value).toBe(
      "5 (base) · +5 Max HP",
    );
  });

  it("describes mechanic affixes and their gameplay line", () => {
    const barbed = {
      ...catalog.affixes.tough!,
      id: "barbed",
      label: "Barbed",
      effect: { mechanic: { kind: "thorns" as const, flat: 6 } },
      tiers: [{ minItemLevel: 1, min: 6, max: 6 }],
    };
    const withBarbed = {
      ...catalog,
      affixes: { ...catalog.affixes, barbed },
    };
    const r = resolveItem(
      withBarbed,
      inst(1, "cap", { affixes: [{ id: "barbed", value: 6 }] }),
    )!;
    const view = itemInfoView(withBarbed, r);
    expect(field(view, "Roll #1 · Barbed", "effect").value).toBe(
      "mechanic: thorns · flat: 6",
    );
    expect(byTitle(view, "Gameplay numbers").fields).toContainEqual({
      label: "mechanic:thorns",
      value: "flat: 6 · 6 damage back to melee attackers",
    });
    expect(field(view, "Groups, tags & elements", "tags").value).toContain(
      "mechanic:thorns",
    );
  });

  it("reads ranged profiles, element affixes and every proc kind", () => {
    const bow = resolveItem(
      catalog,
      inst(2, "bow", {
        rarity: "rare",
        itemLevel: 2,
        affixes: [
          { id: "hot", value: 3 },
          { id: "of_mastery", value: 15 },
          { id: "of_chill", value: 30 },
          { id: "of_jolt", value: 300 },
        ],
      }),
    )!;
    const view = itemInfoView(catalog, bow);
    expect(field(view, "Base data", "projectileTint").value).toBe("0x112233");
    expect(field(view, "Base data", "ranged.rangeWu").value).toBe("400");
    expect(field(view, "Groups, tags & elements", "tags").value).toContain(
      "ranged",
    );
    expect(field(view, "Groups, tags & elements", "elements").value).toBe(
      "fire, frost",
    );
    expect(field(view, "Roll #1 · Hot", "effect").value).toBe(
      "stat: elementDamagePct:fire",
    );
    expect(
      view.sections
        .find((s) => s.title.includes("of Mastery"))!
        .fields.find((f) => f.label === "effect")!.value,
    ).toBe("stat: spellDamagePct · fire_bolt");
    const gameplay = byTitle(view, "Gameplay numbers").fields;
    expect(gameplay.find((f) => f.label === "proc:slow")?.value).toContain(
      "% slow",
    );
    expect(gameplay.find((f) => f.label === "proc:stun")?.value).toContain(
      "ms stun",
    );
  });

  it("shows uniques, their procs and an active ability", () => {
    const brand = resolveItem(
      catalog,
      inst(3, "blade", {
        rarity: "legendary",
        itemLevel: 6,
        uniqueId: "flamebrand",
      }),
    )!;
    const brandView = itemInfoView(catalog, brand);
    expect(field(brandView, "Identity", "unique").value).toBe(
      "Flamebrand (flamebrand)",
    );
    expect(field(brandView, "Identity", "note").value).toBe("Hot.");
    expect(
      byTitle(brandView, "Gameplay numbers").fields.find(
        (f) => f.label === "proc:dot:fire",
      )?.value,
    ).toBe("50% · 5 dps · 2000 ms · 50% on hit: Burn 5/s for 2s");

    const rallyCatalog = {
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
              kind: "rally" as const,
              healPct: 25,
              attackSpeedPct: 20,
              durationMs: 4000,
            },
          },
        },
      },
    };
    const rally = resolveItem(
      rallyCatalog,
      inst(4, "band", { rarity: "magic", uniqueId: "rally_band" }),
    )!;
    const rallyView = itemInfoView(rallyCatalog, rally);
    expect(field(rallyView, "Groups, tags & elements", "tags").value).toContain(
      "active:rally",
    );
    expect(
      byTitle(rallyView, "Gameplay numbers").fields.find(
        (f) => f.label === "active:rally",
      )?.value,
    ).toContain("Rally (tap)");
  });

  it("keeps a saved roll when the live tier changes, and falls back without one", () => {
    const edited = {
      ...catalog,
      affixes: {
        ...catalog.affixes,
        tough: {
          ...catalog.affixes.tough!,
          tiers: [{ minItemLevel: 1, min: 100, max: 200 }],
        },
      },
    };
    const item = rolled();
    expect(affixRollRange(edited, 1, item.affixes[0]!)).toEqual({
      min: 1,
      max: 2,
      tier: 1,
    });
    expect(affixValueColor(edited, 1, item.affixes[0]!)).toBe(
      AFFIX_ROLL_COLORS.magic,
    );

    // A save from before the record existed uses the tier unlocked now.
    const legacy = { id: "tough", value: 1 };
    expect(affixRollRange(edited, 1, legacy)).toEqual({
      min: 100,
      max: 200,
      tier: 1,
    });
    expect(
      field(
        itemInfoView(
          edited,
          resolveItem(edited, inst(2, "cap", { affixes: [legacy] }))!,
        ),
        "Roll #1 · Tough",
        "rolled (raw → stored)",
      ).value,
    ).toBe("1 (no saved roll)");
  });

  it("lists each unique mechanic with its numbers", () => {
    const r = resolveItem(catalog, rolled())!;
    const view = itemInfoView(catalog, {
      ...r,
      mechanics: [
        {
          kind: "flurry",
          weapon: "melee",
          perStackPct: 4.5,
          maxStacks: 5,
          durationMs: 4000,
        },
      ],
    });
    const row = view.sections
      .flatMap((s) => s.fields)
      .find((f) => f.label === "mechanic:flurry")!;
    expect(row.value).toContain("weapon: melee");
    expect(row.value).toContain("perStackPct: 4.5");
    expect(row.value).not.toContain("kind:");
  });

  it("describes a mechanic affix template with its fields", () => {
    const cat = gearFixture();
    cat.affixes.walled = {
      label: "Walled",
      position: "suffix",
      types: ["helm"],
      weight: 1,
      effect: {
        mechanic: {
          kind: "conditionDamage",
          condition: { kind: "nearWall" },
        },
      },
      tiers: [{ minItemLevel: 1, min: 5, max: 5 }],
    } as (typeof cat.affixes)[string];
    const r = resolveItem(
      cat,
      inst(2, "cap", { affixes: [{ id: "walled", value: 5 }] }),
    )!;
    const effect = itemInfoView(cat, r)
      .sections.flatMap((s) => s.fields)
      .find((f) => f.label === "effect" && f.value.includes("mechanic"));
    expect(effect?.value).toMatch(/^mechanic: conditionDamage · condition: /);
  });

  it("reads a subtype-less base and a legacy affix without inventing values", () => {
    // Rings carry no subtype; the row says so rather than guessing one.
    const ring = resolveItem(catalog, inst(2, "band"))!;
    expect(
      field(itemInfoView(catalog, ring), "Identity", "subtype").value,
    ).toBe("—");
    // An affix saved before roll ranges existed keeps its stored value.
    const legacy = resolveItem(
      catalog,
      inst(3, "cap", { affixes: [{ id: "tough", value: 1 }] }),
    )!;
    const view = itemInfoView(catalog, legacy);
    expect(field(view, "Roll #1 · Tough", "rolled (raw → stored)").value).toBe(
      "1 (no saved roll)",
    );
    expect(field(view, "Groups, tags & elements", "tags").value).toContain(
      "legacy-roll",
    );
  });
});
