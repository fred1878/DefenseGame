import { describe, expect, it } from "vitest";
import { gearFixture } from "../test/gearFixture";
import { useTuning } from "../test/tuningFixture";
import { compareGear, goldAfterRow } from "./gearCompare";
import { equipItem } from "./inventory";
import type {
  AffixDef,
  GearCatalog,
  ItemInstance,
  SaveGear,
} from "./gearTypes";

const catalog = gearFixture();

// Pin the player knobs the crit, reach, arc and knockback rows read.
useTuning("player", {
  critChancePct: 10,
  critDamagePct: 50,
  meleeStrikeRangeWu: 100,
  meleeArcDeg: 120,
  meleeKnockbackWu: 250,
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

function gear(items: ItemInstance[], equipped = {}): SaveGear {
  return { items, equipped, nextUid: 100 };
}

/** The fixture plus a ring unique that grants 20% weapon damage. */
function catalogWithDamagePct(): GearCatalog {
  return {
    ...catalog,
    uniques: {
      ...catalog.uniques,
      heavy_band: {
        ...catalog.uniques.spark_band!,
        modifiers: [{ stat: "damagePct", value: 20 }],
      },
    },
  };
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
    // armour / (armour + 80) with the fixture's half-reduction point.
    expect(byLabel["Damage reduction"]).toMatchObject({
      from: "0%",
      to: "11.11%",
      delta: "▲11.11%",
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

  it("counts percent damage bonuses in the melee damage row", () => {
    const pct = catalogWithDamagePct();
    const band = item(1, "band", { rarity: "magic", uniqueId: "heavy_band" });
    const g = gear([band]);
    const rows = compareGear(pct, g, equipItem(pct, g, 1));
    // 15 base melee damage + 20% weapon damage = 18 per hit.
    expect(rows.find((r) => r.label === "Melee damage")).toMatchObject({
      from: "15",
      to: "18",
      delta: "▲3",
      better: true,
    });
    // DPS reads the same hit damage, so the percent bonus shows there too.
    expect(rows.find((r) => r.label === "Melee DPS")?.delta).toBe("▲6");
  });

  it("counts percent damage bonuses in the ranged hit and DPS rows", () => {
    const pct = catalogWithDamagePct();
    const bow = item(1, "bow");
    const band = item(2, "band", { rarity: "magic", uniqueId: "heavy_band" });
    const before = gear([bow, band], { rangedWeapon: 1 });
    const rows = compareGear(pct, before, {
      ...before,
      equipped: { rangedWeapon: 1, ring1: 2 },
    });
    // 10 bow damage + 20% weapon damage = 12 per shot; 450 ms cycle.
    expect(rows.find((r) => r.label === "Ranged damage")).toMatchObject({
      from: "10",
      to: "12",
      delta: "▲2",
      better: true,
    });
    expect(rows.find((r) => r.label === "Ranged DPS")).toMatchObject({
      from: "22.22",
      to: "26.67",
      delta: "▲4.45",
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

  it("shows crit chance and crit damage rows (a crit unique's own stats)", () => {
    const crit: GearCatalog = {
      ...catalog,
      uniques: {
        ...catalog.uniques,
        hawk_visor: {
          ...catalog.uniques.prism_cap!,
          modifiers: [
            { stat: "critChancePct", value: 6 },
            { stat: "critDamagePct", value: 22 },
          ],
        },
      },
    };
    const visor = item(1, "cap", { rarity: "epic", uniqueId: "hawk_visor" });
    const g = gear([visor]);
    const rows = compareGear(crit, g, equipItem(crit, g, 1));
    const byLabel = Object.fromEntries(rows.map((r) => [r.label, r]));
    // Base tuning (10% crit chance, 50% crit damage) plus the unique's rolls.
    expect(byLabel["Crit chance"]).toMatchObject({
      from: "10%",
      to: "16%",
      delta: "▲6%",
      better: true,
    });
    expect(byLabel["Crit damage"]).toMatchObject({
      from: "50%",
      to: "72%",
      delta: "▲22%",
      better: true,
    });
  });

  it("shows melee arc and flat spell cooldown rows", () => {
    const wide: GearCatalog = {
      ...catalog,
      uniques: {
        ...catalog.uniques,
        wide_blade: {
          ...catalog.uniques.spark_band!,
          baseId: "blade",
          modifiers: [{ stat: "meleeArcPct", value: 100 }],
        },
        quick_band: {
          ...catalog.uniques.spark_band!,
          modifiers: [{ stat: "cooldownPct", value: 9 }],
        },
      },
    };
    const g = gear([
      item(1, "blade", { rarity: "magic", uniqueId: "wide_blade" }),
      item(2, "band", { rarity: "magic", uniqueId: "quick_band" }),
    ]);
    // The fixture blade swings a 90° arc; the unique doubles it to 180°.
    expect(
      compareGear(wide, g, equipItem(wide, g, 1)).find(
        (r) => r.label === "Melee arc",
      ),
    ).toMatchObject({
      from: "120°",
      to: "180°",
      delta: "▲60°",
      better: true,
    });
    // A positive cooldown roll is a shorter cooldown: −9% that helps.
    expect(
      compareGear(wide, g, equipItem(wide, g, 2)).find(
        (r) => r.label === "Spell cooldowns",
      ),
    ).toMatchObject({
      from: "0%",
      to: "−9%",
      delta: "▼9%",
      better: true,
    });
  });

  it("shows a knockback row in world units for knockback gear", () => {
    const impact: GearCatalog = {
      ...catalog,
      uniques: {
        ...catalog.uniques,
        heavy_band: {
          ...catalog.uniques.spark_band!,
          modifiers: [{ stat: "knockbackPct", value: 10 }],
        },
      },
    };
    const g = gear([
      item(1, "band", { rarity: "magic", uniqueId: "heavy_band" }),
    ]);
    expect(
      compareGear(impact, g, equipItem(impact, g, 1)).find(
        (r) => r.label === "Knockback",
      ),
    ).toMatchObject({ from: "250", to: "275", delta: "▲25", better: true });
  });

  it("shows weapon base reach, arc and knockback on a weapon swap", () => {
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
        long_blade: variant("long_blade", 110, 100, 240),
        short_blade: variant("short_blade", 90, 80, 160),
      },
    };
    const worn = gear([item(1, "long_blade"), item(2, "short_blade")], {
      meleeWeapon: 1,
    });
    const rows = compareGear(cat, worn, equipItem(cat, worn, 2));
    expect(rows.find((r) => r.label === "Melee reach")).toMatchObject({
      from: "110",
      to: "90",
      delta: "▼20",
      better: false,
    });
    expect(rows.find((r) => r.label === "Melee arc")).toMatchObject({
      from: "100°",
      to: "80°",
      delta: "▼20°",
      better: false,
    });
    expect(rows.find((r) => r.label === "Knockback")).toMatchObject({
      from: "240",
      to: "160",
      delta: "▼80",
      better: false,
    });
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

  it("shows keyed class damage and spell cooldown rows", () => {
    const cat: GearCatalog = {
      ...catalog,
      uniques: {
        ...catalog.uniques,
        spark_band: {
          ...catalog.uniques.spark_band!,
          modifiers: [
            { stat: "classDamagePct", class: "magic", value: 10 },
            { stat: "spellCooldownPct", spell: "fire_bolt", value: 12 },
          ],
        },
      },
    };
    const band = item(1, "band", { rarity: "magic", uniqueId: "spark_band" });
    const g = gear([band]);
    const rows = compareGear(cat, g, equipItem(cat, g, 1));
    const labels = rows.map((r) => r.label);
    expect(labels).toContain("Magic damage");
    expect(labels).toContain("Fire Bolt cooldown");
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
