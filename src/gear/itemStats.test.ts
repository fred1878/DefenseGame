import { describe, expect, it } from "vitest";
import type { PlayerTuning } from "../config/player";
import { gearFixture } from "../test/gearFixture";
import { itemStatText } from "../ui/gearPanel/gearStatParts";
import { itemInfoView } from "./itemInfo";
import { setTotals } from "./setBonuses";
import { AFFIX_ROLL_COLORS } from "./affixQuality";
import type {
  AffixDef,
  GearCatalog,
  ItemInstance,
  SaveGear,
} from "./gearTypes";
import {
  affixValueColor,
  armourMaxReductionPct,
  armourReduction,
  effectivePlayerTuning,
  resolveArmourNight,
  emptyGearStats,
  equippedItems,
  gearStatsFor,
  itemPrice,
  resolveItem,
  sellValue,
  sumItemStats,
} from "./itemStats";

const catalog = gearFixture();

function item(p: Partial<ItemInstance> & { uid: number; baseId: string }) {
  return { rarity: "common", itemLevel: 1, affixes: [], ...p } as ItemInstance;
}

const BASE: PlayerTuning = {
  moveSpeedWu: 100,
  meleeWindupMs: 120,
  meleeActiveMs: 120,
  meleeRecoveryMs: 240,
  meleeFxStartMs: 60,
  meleeFxDurationMs: 120,
  meleeStrikeRangeWu: 90,
  meleeEngageTargetRadiusWu: 14,
  meleeActivationSlackWu: 6,
  meleeArcDeg: 120,
  meleeDamage: 15,
  critChancePct: 0,
  critDamagePct: 50,
  rangedWindupMs: 100,
  rangedActiveMs: 50,
  rangedRecoveryMs: 400,
  rangedDamage: 12,
  rangedMaxRangeWu: 300,
  projectileSpeedWu: 400,
  meleeKnockbackWu: 250,
  rangedKnockbackWu: 100,
  maxHp: 100,
  autoAttackMeleeRange: 98,
  autoAttackRangedRange: 270,
  targetTapRadiusWu: 50,
  playerHitInvulnMs: 0,
  nightSpawnInvulnMs: 1000,
  bodyRadiusWu: 20,
};

describe("resolveItem", () => {
  it("counts top-5% affix rolls for the glow", () => {
    const perfect = (value: number, id: string) => ({ id, value });
    const two = resolveItem(
      catalog,
      item({
        uid: 7,
        baseId: "cap",
        rarity: "magic",
        affixes: [perfect(4, "vital"), perfect(3, "hot")],
      }),
    )!;
    expect(two.perfectAffixRolls).toBe(2);
    const one = resolveItem(
      catalog,
      item({
        uid: 8,
        baseId: "cap",
        rarity: "magic",
        affixes: [perfect(4, "vital"), perfect(1, "tough")],
      }),
    )!;
    expect(one.perfectAffixRolls).toBe(1);
    expect(
      resolveItem(catalog, item({ uid: 9, baseId: "cap" }))!.perfectAffixRolls,
    ).toBe(0);
  });

  it("grades a roll from the raw draw, not the trait-multiplied value", () => {
    // Tier 1–2: the draw of 1.5 sits mid-band (rare). The stored value a trait
    // multiplier leaves behind (Ancient +25% here) reads epic, and a bigger one
    // would read as a perfect roll. Both must be graded on the raw draw.
    const rolledAffix = (value: number) => ({
      id: "tough",
      value,
      roll: { raw: 1.5, min: 1, max: 2, tier: 1 },
    });
    expect(affixValueColor(catalog, 1, rolledAffix(1.6))).toBe(
      AFFIX_ROLL_COLORS.rare,
    );
    const boosted = resolveItem(
      catalog,
      item({
        uid: 11,
        baseId: "cap",
        rarity: "magic",
        affixes: [rolledAffix(1.96)],
      }),
    )!;
    expect(boosted.perfectAffixRolls).toBe(0);
  });

  it("names an item from the band of the tier it rolled", () => {
    const banded: GearCatalog = {
      ...catalog,
      affixes: {
        ...catalog.affixes,
        tough: {
          ...catalog.affixes.tough!,
          tierBands: [
            { from: 1, name: "Snug" },
            { from: 2, name: "Ironclad" },
          ],
        },
      },
    };
    const rolled = item({
      uid: 12,
      baseId: "cap",
      rarity: "magic",
      affixes: [
        { id: "tough", value: 5, roll: { raw: 5, min: 5, max: 5, tier: 4 } },
      ],
    });
    expect(resolveItem(banded, rolled)!.name).toBe("Ironclad Cap");
    // A save from before the roll record keeps the affix's own label.
    const legacy = item({
      uid: 13,
      baseId: "cap",
      rarity: "magic",
      affixes: [{ id: "tough", value: 1 }],
    });
    expect(resolveItem(banded, legacy)!.name).toBe("Tough Cap");
  });

  it("names magic items from their first prefix and suffix", () => {
    const r = resolveItem(
      catalog,
      item({
        uid: 1,
        baseId: "cap",
        rarity: "rare",
        itemLevel: 3,
        affixes: [
          { id: "tough", value: 2 },
          { id: "vital", value: 4 },
          { id: "of_mastery", value: 15, spell: "fire_bolt" },
          { id: "gone", value: 1 },
        ],
      }),
    )!;
    expect(r.name).toBe("Tough Cap of Mastery");
    expect(r.modifiers).toContainEqual({ stat: "armour", value: 2 });
    expect(r.modifiers).toContainEqual({
      stat: "spellDamagePct",
      spell: "fire_bolt",
      value: 15,
    });
    // base 10 × rare 3 × (1 + 2 levels × 10%)
    expect(r.price).toBe(36);
  });

  it("turns proc affixes into procs and uses unique names and prices", () => {
    const blade = resolveItem(
      catalog,
      item({
        uid: 2,
        baseId: "blade",
        affixes: [
          { id: "of_burning", value: 4 },
          { id: "of_chill", value: 30 },
          { id: "of_jolt", value: 300 },
          { id: "hot", value: 3 },
          { id: "of_quick", value: 25 },
        ],
      }),
    )!;
    expect(blade.procs).toEqual([
      {
        kind: "dot",
        damageType: "fire",
        chancePct: 100,
        dps: 4,
        ms: 1000,
        // One channel per item roll, so two blades' burns stack.
        source: "2:of_burning",
      },
      { kind: "slow", chancePct: 100, slowPct: 30, ms: 900 },
      { kind: "stun", chancePct: 100, ms: 300 },
    ]);
    expect(blade.modifiers).toContainEqual({
      stat: "spellCooldownPct",
      school: "fire",
      value: 25,
    });
    const unique = resolveItem(
      catalog,
      item({
        uid: 3,
        baseId: "blade",
        rarity: "legendary",
        uniqueId: "flamebrand",
      }),
    )!;
    expect(unique.name).toBe("Flamebrand");
    expect(unique.price).toBe(300);
    expect(unique.procs).toHaveLength(1);
    expect(unique.procs[0]).toMatchObject({ source: "unique:3:0" });
  });

  it("maps an older per-spell cooldown roll onto that spell's school", () => {
    const r = resolveItem(
      catalog,
      item({
        uid: 9,
        baseId: "band",
        affixes: [{ id: "of_quick", value: 12, spell: "meteor" }],
      }),
    )!;
    expect(r.modifiers).toContainEqual({
      stat: "spellCooldownPct",
      school: "fire",
      value: 12,
    });
  });

  it("falls back to the first listed school when a cooldown affix has none", () => {
    const r = resolveItem(
      catalog,
      item({ uid: 4, baseId: "band", affixes: [{ id: "of_quick", value: 5 }] }),
    )!;
    expect(r.modifiers).toContainEqual({
      stat: "spellCooldownPct",
      school: "fire",
      value: 5,
    });
  });

  it("returns null for removed bases, uniques or rarities", () => {
    expect(resolveItem(catalog, item({ uid: 1, baseId: "ghost" }))).toBeNull();
    expect(
      resolveItem(
        catalog,
        item({ uid: 1, baseId: "blade", uniqueId: "ghost" }),
      ),
    ).toBeNull();
    expect(
      resolveItem(
        catalog,
        item({ uid: 1, baseId: "blade", rarity: "mythic" as never }),
      ),
    ).toBeNull();
  });
});

describe("prices", () => {
  it("never goes below 1 and sells for the given percent", () => {
    const cap = catalog.bases.cap!;
    expect(
      itemPrice(catalog, { ...cap, price: 0 }, catalog.rarities.common, 1),
    ).toBe(1);
    expect(sellValue(55, 50)).toBe(27);
    expect(sellValue(-5, 50)).toBe(0);
  });
});

describe("gear stats", () => {
  const gear: SaveGear = {
    items: [
      item({
        uid: 1,
        baseId: "blade",
        affixes: [
          { id: "of_haste", value: 10 },
          { id: "hot", value: 3 },
        ],
      }),
      item({ uid: 2, baseId: "bow", itemLevel: 2 }),
      item({ uid: 3, baseId: "cap" }),
      item({
        uid: 4,
        baseId: "band",
        affixes: [{ id: "of_haste", value: 60 }],
      }),
      item({
        uid: 5,
        baseId: "blade",
        rarity: "legendary",
        uniqueId: "flamebrand",
      }),
      item({
        uid: 6,
        baseId: "band",
        affixes: [{ id: "of_quick", value: 25 }],
      }),
    ],
    equipped: {
      meleeWeapon: 1,
      rangedWeapon: 2,
      helm: 3,
      ring1: 4,
      ring2: 6,
      trinket1: 99,
    },
    nextUid: 7,
  };

  it("sums equipped items, applies caps and records weapons", () => {
    expect(equippedItems(catalog, gear)).toHaveLength(5);
    const s = gearStatsFor(catalog, gear);
    expect(s.flat.armour).toBe(10);
    expect(s.flat.maxHp).toBe(5);
    expect(s.flat.spellPowerPct).toBe(20);
    expect(s.flat.attackSpeedPct).toBe(70); // no attack-speed cap ships
    expect(s.elementDamagePct.fire).toBe(3);
    expect(s.spellSchoolCooldownPct.fire).toBe(25);
    expect(s.melee?.damage).toBe(20);
    expect(s.ranged?.projectile).toBe("fx_fire_bolt");
  });

  it("caps per-spell cooldown reduction at 99 and leaves lifesteal uncapped", () => {
    const flame = resolveItem(
      catalog,
      item({
        uid: 5,
        baseId: "blade",
        rarity: "legendary",
        uniqueId: "flamebrand",
      }),
    )!;
    const bands = [6, 7, 8].map(
      (uid) =>
        resolveItem(
          catalog,
          item({
            uid,
            baseId: "band",
            affixes: [{ id: "of_quick", value: 25 }],
          }),
        )!,
    );
    const s = sumItemStats(catalog, [flame, ...bands]);
    expect(s.spellSchoolCooldownPct.fire).toBe(99); // 30 + 75 = 105, capped
    expect(s.flat.lifestealPct).toBe(50); // no lifesteal cap ships
    expect(s.procs).toHaveLength(1);
  });

  it("caps summed crit chance at 100 and leaves crit damage uncapped", () => {
    const s = sumItemStats(catalog, [], {
      modifiers: [
        { stat: "critChancePct", value: 150 },
        { stat: "critDamagePct", value: 90 },
      ],
      procs: [],
    });
    expect(s.flat.critChancePct).toBe(100); // capped
    expect(s.flat.critDamagePct).toBe(90); // uncapped
  });

  it("works without spell cooldown caps", () => {
    const c = { ...catalog, statCaps: {} };
    const band = resolveItem(
      c,
      item({
        uid: 6,
        baseId: "band",
        affixes: [{ id: "of_quick", value: 90 }],
      }),
    )!;
    expect(sumItemStats(c, [band]).spellSchoolCooldownPct.fire).toBe(90);
  });

  it("computes armour reduction with a cap", () => {
    expect(armourReduction(catalog, 0)).toBe(0);
    expect(armourReduction(catalog, 80)).toBeCloseTo(0.5);
    expect(armourReduction(catalog, 10_000)).toBeCloseTo(0.65);
  });

  it("raises halfReductionAt with campaign night when siege fatigue is set", () => {
    const fatigued: GearCatalog = {
      ...catalog,
      armourSiegeFatiguePerNight: 3,
      armourSiegeCapShrinkPerNight: 0,
      armourSiegeCapFloorPct: 0,
    };
    expect(armourReduction(fatigued, 90, 1)).toBeCloseTo(90 / (90 + 80));
    expect(armourReduction(fatigued, 90, 20)).toBeCloseTo(
      90 / (90 + 80 + 3 * 19),
    );
  });

  it("pins armour night to 1 for endless and wave planner", () => {
    expect(resolveArmourNight(12)).toBe(12);
    expect(resolveArmourNight(0)).toBe(1);
    expect(resolveArmourNight(12, { endless: true })).toBe(1);
    expect(resolveArmourNight(12, { wavePlanner: true })).toBe(1);
  });

  it("shrinks max armour DR per night down to the configured floor", () => {
    const shrinking: GearCatalog = {
      ...catalog,
      armourMaxReductionPct: 75,
      armourSiegeFatiguePerNight: 0,
      armourSiegeCapShrinkPerNight: 5,
      armourSiegeCapFloorPct: 60,
    };
    expect(armourMaxReductionPct(shrinking, 1)).toBe(75);
    expect(armourMaxReductionPct(shrinking, 4)).toBe(60);
    expect(armourReduction(shrinking, 10_000, 4)).toBeCloseTo(0.6);
  });

  it("does not shrink below the cap when no siege cap floor is configured", () => {
    const shrinking: GearCatalog = {
      ...catalog,
      armourMaxReductionPct: 75,
      armourSiegeFatiguePerNight: 0,
      armourSiegeCapShrinkPerNight: 5,
      armourSiegeCapFloorPct: 0,
    };
    expect(armourMaxReductionPct(shrinking, 4)).toBe(75);
  });
});

describe("mechanic affixes", () => {
  const withMechanics: GearCatalog = {
    ...catalog,
    affixes: {
      ...catalog.affixes,
      thorny: {
        id: "thorny",
        label: "Thorny",
        position: "prefix",
        types: ["helm"],
        weight: 1,
        pool: "mechanic",
        trigger: "hit",
        effect: { mechanic: { kind: "thorns" } },
        tiers: [{ minItemLevel: 1, min: 6, max: 6 }],
      },
      of_harvest: {
        id: "of_harvest",
        label: "of Harvest",
        position: "suffix",
        types: ["helm"],
        weight: 1,
        pool: "mechanic",
        trigger: "kill",
        effect: { mechanic: { kind: "killHeal" } },
        tiers: [{ minItemLevel: 1, min: 4, max: 4 }],
      },
    },
  };

  it("turns a rolled mechanic affix into a gear mechanic on the item", () => {
    const r = resolveItem(
      withMechanics,
      item({
        uid: 11,
        baseId: "cap",
        rarity: "magic",
        affixes: [{ id: "thorny", value: 6 }],
      }),
    )!;
    expect(r.mechanics).toEqual([{ kind: "thorns", flat: 6 }]);
    expect(r.name).toBe("Thorny Cap");
  });

  it("rolls a kill-triggered affix into a kill mechanic", () => {
    const r = resolveItem(
      withMechanics,
      item({
        uid: 12,
        baseId: "cap",
        rarity: "magic",
        affixes: [{ id: "of_harvest", value: 4 }],
      }),
    )!;
    expect(r.mechanics).toEqual([{ kind: "killHeal", healPct: 4 }]);
  });

  it("rerolls a saved affix of a stat its traits ban", () => {
    // Hollow bans armour. A roll from before the ban (an old +Armour affix) is
    // replaced by a legal affix, so the item keeps its affix count and the card
    // never shows a stat the trait says it does not have.
    const withHollow: GearCatalog = {
      ...catalog,
      affixes: {
        ...catalog.affixes,
        plated: {
          ...catalog.affixes.tough!,
          label: "Plated",
          position: "suffix",
          family: "frost",
          effect: { stat: "armourPct" },
          tiers: [{ minItemLevel: 1, min: 10, max: 10 }],
        },
      },
      families: {
        frost: { id: "frost", label: "Frost", bonuses: [] },
      },
      traits: {
        hollow: {
          id: "hollow",
          label: "Hollow",
          weight: 10,
          minRarity: "magic",
          stackable: true,
          learnable: false,
          pricePoints: 0,
          effects: { banStats: ["armour", "armourPct"] },
        },
      },
    };
    const rolls = [
      { id: "tough", value: 2 },
      { id: "plated", value: 13.13 },
    ];
    const hollow = resolveItem(
      withHollow,
      item({
        uid: 41,
        baseId: "cap",
        rarity: "rare",
        traits: ["hollow"],
        affixes: rolls,
      }),
    )!;
    // Both old rolls are replaced, each by an affix of its own position.
    expect(hollow.affixes).toHaveLength(2);
    expect(hollow.affixes.map((a) => a.id)).not.toContain("tough");
    expect(hollow.affixes.map((a) => a.id)).not.toContain("plated");
    // The cap's own max HP stays; no armour row resolves or shows.
    expect(hollow.modifiers[0]).toEqual({ stat: "maxHp", value: 5 });
    expect(
      hollow.modifiers.some(
        (m) => m.stat === "armour" || m.stat === "armourPct",
      ),
    ).toBe(false);
    expect(itemStatText(withHollow, hollow)).not.toContain("Armour");
    // The reroll is seeded from the item uid and the affix index, so a reloaded
    // save (the same rolls as plain JSON) draws the same replacement.
    const again = resolveItem(
      withHollow,
      item({
        uid: 41,
        baseId: "cap",
        rarity: "rare",
        traits: ["hollow"],
        affixes: JSON.parse(JSON.stringify(rolls)),
      }),
    )!;
    expect(again.affixes).toEqual(hollow.affixes);
    // Without the trait the same rolls stay exactly as they were.
    const plain = resolveItem(
      withHollow,
      item({ uid: 42, baseId: "cap", rarity: "rare", affixes: rolls }),
    )!;
    expect(plain.affixes.map((a) => a.id)).toEqual(["tough", "plated"]);
    // The info card's Base data and the set-family count read the same list.
    const baseData = itemInfoView(withHollow, hollow).sections.find(
      (s) => s.title === "Base data",
    )!;
    expect(baseData.fields.some((f) => f.value.includes("armour"))).toBe(false);
    const families = (r: typeof hollow) =>
      setTotals(withHollow, [r]).progress.map((p) => p.id);
    expect(families(plain)).toContain("frost");
    expect(families(hollow)).not.toContain("frost");
    expect(plain.modifiers.map((m) => m.stat)).toEqual([
      "armour",
      "maxHp",
      "armour",
      "armourPct",
    ]);
  });
});

describe("trait rows", () => {
  it("names the trait that owns each row after a ban drops one", () => {
    const withWarded: GearCatalog = {
      ...catalog,
      traits: {
        warded: {
          id: "warded",
          label: "Warded",
          weight: 10,
          minRarity: "magic",
          stackable: true,
          learnable: false,
          pricePoints: 0,
          effects: {
            modifiers: [
              { stat: "critChancePct", value: 4 },
              { stat: "armour", value: 2 },
            ],
            banStats: ["armour"],
          },
        },
      },
    };
    const r = resolveItem(
      withWarded,
      item({ uid: 44, baseId: "cap", rarity: "magic", traits: ["warded"] }),
    )!;
    // Only the row the trait keeps is listed, and it still names its trait.
    expect(r.traitModifierSources).toEqual(["warded"]);
    expect(r.modifiers.slice(-1)).toEqual([
      { stat: "critChancePct", value: 4 },
    ]);
    const gameplay = itemInfoView(withWarded, r).sections.find(
      (s) => s.title === "Gameplay numbers",
    )!;
    expect(
      gameplay.fields.some((f) => f.value.includes("(trait:warded)")),
    ).toBe(true);
    expect(gameplay.fields.some((f) => f.label === "armour")).toBe(false);
  });
});

describe("sumItemStats", () => {
  it("scales the summed armour by armourPct", () => {
    const stats = sumItemStats(
      catalog,
      [resolveItem(catalog, item({ uid: 21, baseId: "cap" }))!],
      {
        modifiers: [{ stat: "armourPct", value: 50 }],
        procs: [],
      },
    );
    // The fixture cap has 10 armour, so +50% armour lands at 15.
    expect(stats.flat.armour).toBeCloseTo(15);
  });
});

describe("effectivePlayerTuning", () => {
  it("returns the base values with no gear", () => {
    expect(effectivePlayerTuning(BASE, emptyGearStats())).toEqual(BASE);
  });

  it("clamps total crit chance at 100% and leaves crit damage uncapped", () => {
    const s = emptyGearStats();
    s.flat.critChancePct = 95;
    s.flat.critDamagePct = 900;
    const t = effectivePlayerTuning({ ...BASE, critChancePct: 20 }, s);
    expect(t.critChancePct).toBe(100);
    expect(t.critDamagePct).toBe(BASE.critDamagePct + 900);
  });

  it("adds gear crit chance and crit damage to the player base", () => {
    const s = emptyGearStats();
    s.flat.critChancePct = 12;
    s.flat.critDamagePct = 40;
    const t = effectivePlayerTuning(BASE, s);
    expect(t.critChancePct).toBe(BASE.critChancePct + 12);
    expect(t.critDamagePct).toBe(BASE.critDamagePct + 40);
  });

  it("divides weapon timings by windup / recovery and scales knockback and shots", () => {
    const s = emptyGearStats();
    s.melee = {
      style: "sword",
      damage: 20,
      windupMs: 150,
      activeMs: 100,
      recoveryMs: 300,
      rangeWu: 100,
      arcDeg: 90,
      knockbackWu: 200,
    };
    s.ranged = {
      style: "bow",
      damage: 10,
      windupMs: 100,
      activeMs: 50,
      recoveryMs: 300,
      rangeWu: 400,
      projectileSpeedWu: 600,
      knockbackWu: 80,
      projectile: "fx_stone_throw",
    };
    s.flat.windupPct = 25;
    s.flat.recoveryPct = 50;
    s.flat.knockbackPct = 50;
    s.flat.projectileSpeedPct = 25;
    const t = effectivePlayerTuning(BASE, s);
    expect(t.meleeWindupMs).toBeCloseTo(120);
    expect(t.meleeRecoveryMs).toBeCloseTo(200);
    expect(t.meleeKnockbackWu).toBeCloseTo(300);
    expect(t.rangedWindupMs).toBeCloseTo(80);
    expect(t.rangedRecoveryMs).toBeCloseTo(200);
    expect(t.rangedKnockbackWu).toBeCloseTo(120);
    expect(t.projectileSpeedWu).toBeCloseTo(750);
  });

  it("uses weapon profiles, attack speed and flat stats", () => {
    const s = emptyGearStats();
    s.melee = {
      style: "spear",
      damage: 20,
      windupMs: 150,
      activeMs: 100,
      recoveryMs: 300,
      rangeWu: 130,
      arcDeg: 50,
      knockbackWu: 200,
    };
    s.ranged = {
      style: "bow",
      damage: 10,
      windupMs: 100,
      activeMs: 50,
      recoveryMs: 300,
      rangeWu: 400,
      projectileSpeedWu: 600,
      knockbackWu: 80,
      projectile: "fx_stone_throw",
    };
    s.flat.attackSpeedPct = 50;
    s.flat.damagePct = 10;
    s.flat.meleeDamage = 2;
    s.flat.rangedDamage = 1;
    s.flat.moveSpeedPct = 20;
    s.flat.maxHp = 25;
    const t = effectivePlayerTuning(BASE, s);
    expect(t.meleeWindupMs).toBeCloseTo(100);
    expect(t.meleeActiveMs).toBeCloseTo(66.667, 2);
    expect(t.meleeRecoveryMs).toBeCloseTo(200);
    expect(t.meleeFxStartMs).toBeCloseTo(50);
    expect(t.meleeFxDurationMs).toBeCloseTo(66.667, 2);
    expect(t.meleeDamage).toBeCloseTo(22); // 20 + 2 flat; damagePct rides the hit
    expect(t.meleeArcDeg).toBe(50);
    expect(t.meleeStrikeRangeWu).toBe(130);
    expect(t.autoAttackMeleeRange).toBe(138);
    expect(t.rangedDamage).toBeCloseTo(11); // 10 + 1 flat; damagePct rides the hit
    expect(t.rangedMaxRangeWu).toBe(400);
    expect(t.autoAttackRangedRange).toBeCloseTo(360);
    expect(t.projectileSpeedWu).toBe(600);
    expect(t.rangedKnockbackWu).toBe(80);
    expect(t.moveSpeedWu).toBeCloseTo(120);
    expect(t.maxHp).toBe(125);
  });

  it("applies extreme negative stats unclamped and handles zero-length bases", () => {
    const s = emptyGearStats();
    s.flat.attackSpeedPct = -500;
    s.flat.moveSpeedPct = -500;
    s.flat.damagePct = -500;
    s.flat.maxHp = -500;
    const { meleeFxDurationMs: _omit, ...noFx } = BASE;
    const t = effectivePlayerTuning(
      { ...noFx, meleeWindupMs: 0, meleeFxStartMs: 0 },
      s,
    );
    // -500% attack speed → speed multiplier -4, so timings go negative.
    expect(t.meleeRecoveryMs).toBeCloseTo(-60);
    expect(t.moveSpeedWu).toBeCloseTo(-400);
    expect(t.meleeDamage).toBe(15); // damagePct is applied on the hit, not here
    expect(t.maxHp).toBe(1);
    expect(t.meleeFxStartMs).toBeCloseTo(0);
    expect(t.meleeFxDurationMs).toBeUndefined();
  });

  it("reads rolled band params and falls back to the band midpoint", () => {
    const banded: AffixDef = {
      ...catalog.affixes.of_burning!,
      id: "banded",
      effect: {
        proc: "dot",
        damageType: "fire",
        chancePct: { min: 18, max: 22 },
        ms: { min: 2000, max: 3000 },
      },
    };
    const withBand: GearCatalog = {
      ...catalog,
      affixes: { ...catalog.affixes, banded },
    };
    const rolled = resolveItem(
      withBand,
      item({
        uid: 1,
        baseId: "blade",
        affixes: [
          { id: "banded", value: 4, params: { chancePct: 21, ms: 2600 } },
        ],
      }),
    )!;
    expect(rolled.procs[0]).toMatchObject({
      kind: "dot",
      chancePct: 21,
      ms: 2600,
    });
    // An item rolled before bands existed reads the midpoint, never RNG.
    const legacy = resolveItem(
      withBand,
      item({
        uid: 2,
        baseId: "blade",
        affixes: [{ id: "banded", value: 4 }],
      }),
    )!;
    expect(legacy.procs[0]).toMatchObject({ chancePct: 20, ms: 2500 });
  });
});
