import { describe, expect, it } from "vitest";
import { gearFixture } from "../test/gearFixture";
import { AFFIX_ROLL_COLORS } from "./affixQuality";
import { itemInfoView } from "./itemInfo";
import { affixRollRange, affixValueColor, resolveItem } from "./itemStats";
import type { ItemInstance } from "./gearTypes";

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
    expect(field(view, "Value", "sell (30%)").value).toBe("3g");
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
});
