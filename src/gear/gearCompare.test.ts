import { describe, expect, it } from "vitest";
import { gearFixture } from "../test/gearFixture";
import { compareGear, goldAfterRow } from "./gearCompare";
import { equipItem } from "./inventory";
import type {
  AffixDef,
  GearCatalog,
  ItemInstance,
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

function gear(items: ItemInstance[], equipped = {}): SaveGear {
  return { items, equipped, nextUid: 100 };
}

describe("compareGear", () => {
  it("lists absolute from → to rows including damage reduction", () => {
    const g = gear([item(1, "cap")]);
    const rows = compareGear(catalog, g, equipItem(catalog, g, 1));
    const byLabel = Object.fromEntries(rows.map((r) => [r.label, r]));
    expect(byLabel.Armour).toMatchObject({
      from: "0",
      to: "10",
      delta: "▲10",
      better: true,
    });
    // armour / (armour + 60) with the fixture's half-reduction point.
    expect(byLabel["Damage reduction"]).toMatchObject({
      from: "0%",
      to: "14.29%",
      delta: "▲14.29%",
    });
    expect(byLabel["Max HP"]?.delta).toBe("▲5");
    expect(compareGear(catalog, g, g)).toEqual([]);
  });

  it("lists conversion and gain rows against the equipped gear", () => {
    const splitAffix: AffixDef = {
      id: "of_kindling",
      label: "of Kindling",
      position: "suffix",
      types: ["meleeWeapon"],
      weight: 1,
      pool: "stat",
      trigger: "hit",
      tiers: [{ minItemLevel: 1, min: 10, max: 20 }],
      effect: { split: "gain", from: "physical", to: "fire", scope: "weapon" },
    };
    const splitCatalog: GearCatalog = {
      ...catalog,
      affixes: { ...catalog.affixes, of_kindling: splitAffix },
    };
    const blade = item(1, "blade", {
      rarity: "magic",
      affixes: [{ id: "of_kindling", value: 20 }],
    });
    const g = gear([blade]);
    const rows = compareGear(splitCatalog, g, equipItem(splitCatalog, g, 1));
    expect(rows.find((r) => r.label === "Fire gain")).toMatchObject({
      from: "0%",
      to: "20%",
      delta: "▲20%",
      better: true,
    });
  });

  it("shows weapon DPS, keyed element / spell rows and worse changes", () => {
    const blade = item(1, "blade", {
      rarity: "magic",
      affixes: [
        { id: "hot", value: 3 },
        { id: "of_haste", value: 10 },
      ],
    });
    const band = item(2, "band", {
      rarity: "magic",
      affixes: [
        { id: "of_mastery", value: 15, spell: "fire_bolt" },
        { id: "of_quick", value: 25, spell: "meteor" },
      ],
    });
    const before = gear([blade, band], { meleeWeapon: 1, ring1: 2 });
    const after = gear([blade, band], {});
    const rows = compareGear(catalog, before, after);
    const labels = rows.map((r) => r.label);
    expect(labels).toContain("Melee DPS");
    expect(labels).toContain("Attack speed");
    expect(labels).toContain("Fire damage");
    expect(rows.find((r) => r.label === "Melee DPS")).toMatchObject({
      better: false,
    });
    expect(rows.find((r) => r.label === "Spell power")?.delta).toBe("▼10%");
    expect(labels.some((l) => /damage$/.test(l) && l !== "Fire damage")).toBe(
      true,
    );
    // Cooldown reads as a reduction: −25% → 0% is a rise, so it is worse.
    const cd = rows.find((r) => r.label.endsWith("cooldown"))!;
    expect(cd).toMatchObject({
      from: "−25%",
      to: "0%",
      delta: "▲25%",
      better: false,
    });
  });

  it("shows a cooldown reduction as a helping drop, not a red rise", () => {
    const band = item(2, "band", {
      rarity: "magic",
      affixes: [{ id: "of_quick", value: 9, spell: "meteor" }],
    });
    const g = gear([band]);
    const rows = compareGear(catalog, g, equipItem(catalog, g, 2));
    expect(rows.find((r) => r.label.endsWith("cooldown"))).toMatchObject({
      from: "0%",
      to: "−9%",
      delta: "▼9%",
      better: true,
    });
  });

  it("counts on-hit effects and lifesteal from uniques", () => {
    const u = item(1, "blade", {
      rarity: "legendary",
      itemLevel: 6,
      uniqueId: "flamebrand",
    });
    const g = gear([u]);
    const rows = compareGear(catalog, g, equipItem(catalog, g, 1));
    expect(rows.find((r) => r.label === "On-hit effects")?.to).toBe("1");
    expect(rows.find((r) => r.label === "Lifesteal")?.to).toMatch(/%$/);
  });

  it("shows projectile speed when equipping a ranged weapon", () => {
    const bow = item(1, "bow", { itemLevel: 2 });
    const g = gear([bow]);
    const rows = compareGear(catalog, g, equipItem(catalog, g, 1));
    expect(rows.find((r) => r.label === "Projectile speed")).toMatchObject({
      to: "500",
      delta: "▲80",
      better: true,
    });
  });

  it("names a gained or lost unique effect instead of a stat delta", () => {
    const aura: GearCatalog = {
      ...catalog,
      uniques: {
        ...catalog.uniques,
        spark_band: {
          ...catalog.uniques.spark_band!,
          mechanics: [{ kind: "thorns", flat: 4 }],
        },
      },
    };
    const band = item(1, "band", { rarity: "magic", uniqueId: "spark_band" });
    const g = gear([band]);
    const on = equipItem(aura, g, 1);
    const gained = compareGear(aura, g, on);
    expect(gained[0]).toMatchObject({
      effect: true,
      better: true,
      keep: true,
      delta: "GAINED",
      label: "Unique · 4 dmg back",
    });
    const lost = compareGear(aura, on, g);
    expect(lost[0]).toMatchObject({
      effect: true,
      better: false,
      delta: "LOST",
      label: "Unique · 4 dmg back",
    });
  });

  it("builds gold-after rows", () => {
    expect(goldAfterRow("Gold after purchase", 105, -100)).toEqual({
      label: "Gold after purchase",
      from: "105g",
      to: "5g",
      delta: "▼100",
      better: false,
      keep: true,
    });
    expect(goldAfterRow("Gold after sale", 5, 30)).toMatchObject({
      to: "35g",
      delta: "▲30",
      better: true,
    });
  });
});
