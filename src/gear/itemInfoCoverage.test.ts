import { describe, expect, it } from "vitest";
import { SPELL_POOL_SCHOOL_LABEL } from "../content/spellPoolSchools";
import { gearFixture } from "../test/gearFixture";
import { itemInfoView } from "./itemInfo";
import { resolveItem } from "./itemStats";
import type {
  AffixDef,
  AffixEffect,
  GearCatalog,
  ItemInstance,
  ItemTraitDef,
} from "./gearTypes";
import type { ResolvedItem } from "./itemStats";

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

/** The fixture catalog with one extra affix, so its template can be read. */
function withAffix(
  id: string,
  label: string,
  effect: AffixEffect,
): GearCatalog {
  const def: AffixDef = {
    id,
    label,
    position: "prefix",
    types: ["helm"],
    weight: 1,
    pool: "stat",
    trigger: "hit",
    effect,
    tiers: [{ minItemLevel: 1, min: 5, max: 5 }],
  };
  return { ...catalog, affixes: { ...catalog.affixes, [id]: def } };
}

/** The effect row of the first rolled affix on a one-affix item. */
function effectOf(effect: AffixEffect, id = "probe"): string {
  const withProbe = withAffix(id, "Probe", effect);
  const r = resolveItem(
    withProbe,
    inst(1, "cap", { affixes: [{ id, value: 5 }] }),
  )!;
  const view = itemInfoView(withProbe, r);
  return view.sections
    .flatMap((s) => s.fields)
    .find((f) => f.label === "effect")!.value;
}

const byTitle = (view: ReturnType<typeof itemInfoView>, title: string) =>
  view.sections.find((s) => s.title === title)!;

const field = (
  view: ReturnType<typeof itemInfoView>,
  title: string,
  label: string,
) => byTitle(view, title).fields.find((f) => f.label === label)!;

describe("itemInfoView edge rows", () => {
  it("reads a class damage modifier in the gameplay and base rows", () => {
    const cat: GearCatalog = {
      ...catalog,
      bases: {
        ...catalog.bases,
        cap: {
          ...catalog.bases.cap!,
          modifiers: [{ stat: "classDamagePct", class: "physical", value: 5 }],
        },
      },
    };
    const r = resolveItem(cat, inst(1, "cap"))!;
    const view = itemInfoView(cat, r);
    expect(
      field(view, "Gameplay numbers", "classDamagePct:physical").value,
    ).toBe("5% (base) · +5% Physical damage");
    expect(field(view, "Base data", "base.modifiers[0]").value).toBe(
      "classDamagePct:physical = 5%",
    );
  });

  it("prints a string mechanic param and a rolled band", () => {
    expect(
      effectOf({
        mechanic: {
          kind: "flurry",
          weapon: "melee",
          maxStacks: 5,
          durationMs: 4000,
        },
      }),
    ).toBe(
      "mechanic: flurry · weapon: melee · maxStacks: 5 · durationMs: 4000",
    );
    expect(
      effectOf({
        mechanic: { kind: "execute", belowPct: { min: 10, max: 20 } },
      }),
    ).toBe("mechanic: execute · belowPct: 10–20");
  });

  it("prints a gain split with and without a splash radius", () => {
    expect(
      effectOf({
        split: "gain",
        from: "physical",
        to: "fire",
        scope: "weapon",
      }),
    ).toBe("split: gain · physical → fire · weapon");
    expect(
      effectOf({
        split: "gain",
        from: "physical",
        to: "fire",
        scope: "any",
        splashPct: 50,
      }),
    ).toBe("split: gain · physical → fire · any · splash 50%");
  });

  it("names the element of a dot proc and the key of a keyed stat", () => {
    expect(
      effectOf({
        proc: "dot",
        damageType: "fire",
        chancePct: 100,
        ms: 1000,
      }),
    ).toBe("proc: dot · 100% chance · Fire · 1000 ms");
    expect(effectOf({ stat: "classDamagePct", class: "physical" })).toBe(
      "stat: classDamagePct:physical",
    );
    expect(effectOf({ stat: "spellCooldownPct", schools: ["fire"] })).toBe(
      "stat: spellCooldownPct · fire",
    );
  });

  it("keeps a saved affix the catalog no longer knows", () => {
    const r = resolveItem(catalog, inst(1, "cap"))!;
    const view = itemInfoView(catalog, {
      ...r,
      affixes: [{ id: "ghost", value: 3 }],
    });
    const section = byTitle(view, "Roll #1 · ghost");
    expect(section.fields.find((f) => f.label === "label")!.value).toBe("—");
    expect(
      section.fields.find((f) => f.label === "position / weight")!.value,
    ).toBe("—");
    expect(
      section.fields.find((f) => f.label === "pool / trigger")!.value,
    ).toBe("—");
    expect(section.fields.find((f) => f.label === "types")!.value).toBe("—");
    expect(section.fields.find((f) => f.label === "tier")!.value).toBe("—");
    expect(section.fields.some((f) => f.label === "effect")).toBe(false);
    expect(field(view, "Groups, tags & elements", "tags").value).toContain(
      "legacy-roll",
    );
  });

  it("shows the school a cooldown roll was keyed to", () => {
    const r = resolveItem(catalog, inst(1, "cap"))!;
    const view = itemInfoView(catalog, {
      ...r,
      affixes: [{ id: "of_quick", value: 25, school: "fire" }],
    });
    const section = view.sections.find((s) => s.title.startsWith("Roll #1"))!;
    expect(section.fields.find((f) => f.label === "school")!.value).toBe(
      SPELL_POOL_SCHOOL_LABEL.fire,
    );
  });

  it("shows a trait with no group and no effects", () => {
    const trait: ItemTraitDef = {
      id: "hollow",
      label: "Hollow",
      weight: 1,
      minRarity: "common",
      stackable: true,
      learnable: false,
      pricePoints: 0,
      effects: {},
    };
    const r = resolveItem(catalog, inst(1, "cap"))!;
    const view = itemInfoView(catalog, { ...r, traits: [trait] });
    expect(field(view, "Trait · Hollow", "stackable / group").value).toBe(
      "yes · —",
    );
    expect(field(view, "Trait · Hollow", "effects").value).toBe("—");
  });

  it("falls back to the raw subtype id when the label is missing", () => {
    const r = resolveItem(catalog, inst(1, "blade"))!;
    const view = itemInfoView(catalog, {
      ...r,
      subtypeLabel: undefined,
    } as ResolvedItem);
    expect(field(view, "Identity", "subtype").value).toBe("sword (sword)");
  });
});
