import { describe, expect, it } from "vitest";
import { basePlayerTuning } from "../config/player";
import { setSpellCatalog } from "../content/spells";
import { gearFixture } from "../test/gearFixture";
import {
  activeAbilityLabel,
  conditionLabel,
  diffGear,
  displayItemLevel,
  equipDiff,
  gearSummaryLines,
  itemTypeLabel,
  mechanicCardLabel,
  mechanicLabel,
  modifierLabel,
  nightDropLines,
  procCardParts,
  procLabel,
  rampLabel,
  riderConditionLabel,
  spellLabel,
  splitCardParts,
  splitDetailLabel,
  traitEffectSummary,
  weaponLine,
} from "./gearText";
import { effectivePlayerTuning, gearStatsFor, resolveItem } from "./itemStats";
import type {
  ActiveAbilityDef,
  AffixCondition,
  AffixDamageSplit,
  AffixRampState,
  AffixRiderState,
  GearCatalog,
  GearMechanic,
  ItemInstance,
  ItemTraitDef,
  RiderCondition,
  SaveGear,
} from "./gearTypes";
import { RIDER_CONDITIONS } from "./gearTypes";
import { useTuning } from "../test/tuningFixture";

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

// The crit summary rounds to 2 places, and the shot time diff is written for a
// 100 + 50 + 380 ms ranged cycle: pin those inputs, not the shipped values.
useTuning("player", {
  critChancePct: 10,
  critDamagePct: 50,
  meleeArcDeg: 120,
  rangedWindupMs: 100,
  rangedActiveMs: 50,
  rangedRecoveryMs: 380,
});

describe("gearText labels", () => {
  it("shows authored aegis charges in the mechanic line", () => {
    expect(mechanicLabel({ kind: "aegis", cooldownMs: 5000 })).toBe(
      "First hit taken ignored · back after 5s",
    );
    expect(mechanicLabel({ kind: "aegis", cooldownMs: 8000, charges: 3 })).toBe(
      "First 3 hits taken ignored · one back every 8s",
    );
  });

  it("writes ramp tooltips as complete sentences", () => {
    const ramp = (overrides: Partial<AffixRampState> = {}): AffixRampState => ({
      key: "1:ramp",
      source: "hitTaken",
      perStack: 5,
      maxStacks: 4,
      decayMs: 4250,
      modifier: { stat: "damagePct", value: 5 },
      ...overrides,
    });

    expect(rampLabel(ramp())).toBe(
      "+5% Physical damage bonus per hit taken (up to 4 stacks; all expire after 4.25s without taking a hit)",
    );
    expect(
      rampLabel(
        ramp({
          source: "consecutiveHit",
          decayMs: 1800,
          modifier: { stat: "attackSpeedPct", value: 3 },
        }),
      ),
    ).toBe(
      "+3% Attack speed per consecutive hit (up to 4 stacks; all expire after 1.8s without a hit)",
    );
    expect(
      rampLabel(
        ramp({
          source: "skillUsed",
          decayMs: 6500,
          modifier: { stat: "spellCooldownPct", spell: "meteor", value: 5 },
        }),
      ),
    ).toBe(
      "−5% Meteor cooldown per skill cast (up to 4 stacks; all expire after 6.5s without a cast)",
    );
  });

  it("shows a thermal shock's held window and its hit-only form", () => {
    const held: GearMechanic = {
      kind: "thermalShock",
      damageType: "fire",
      bonusPct: 30,
      stunMs: 700,
      cooldownMs: 5000,
      buffMs: 2000,
    };
    const hitOnly: GearMechanic = {
      kind: "thermalShock",
      damageType: "frost",
      bonusPct: 45,
      stunMs: 900,
      cooldownMs: 4500,
    };
    expect(mechanicLabel(held)).toBe(
      "Fire hit on a chilled enemy: +30% damage for 2s, 0.7s stun (once per 5s per enemy)",
    );
    expect(mechanicLabel(hitOnly)).toBe(
      "Frost hit on a burning enemy: +45% damage, 0.9s stun (once per 4.5s per enemy)",
    );
    expect(mechanicCardLabel(held)).toBe("+30% for 2s vs chilled");
    expect(mechanicCardLabel(hitOnly)).toBe("+45% vs burning");
  });

  it("formats modifiers, procs and spell names", () => {
    expect(modifierLabel({ stat: "armour", value: 12 })).toBe("+12 Armour");
    expect(modifierLabel({ stat: "meleeDamage", value: 3 })).toBe(
      "+3 base Melee damage",
    );
    expect(modifierLabel({ stat: "rangedDamage", value: 2 })).toBe(
      "+2 base Ranged damage",
    );
    expect(modifierLabel({ stat: "attackSpeedPct", value: -5 })).toBe(
      "−5% Attack speed",
    );
    expect(modifierLabel({ stat: "critChancePct", value: 4 })).toBe(
      "+4% Crit chance",
    );
    expect(modifierLabel({ stat: "critDamagePct", value: 20 })).toBe(
      "+20% Crit damage",
    );
    expect(
      modifierLabel({ stat: "elementDamagePct", element: "fire", value: 15 }),
    ).toBe("+15% Fire damage");
    expect(
      modifierLabel({ stat: "spellDamagePct", spell: "fire_bolt", value: 10 }),
    ).toBe("+10% Fire Bolt damage");
    expect(
      modifierLabel({ stat: "spellCooldownPct", spell: "meteor", value: 20 }),
    ).toBe("−20% Meteor cooldown");
    expect(
      modifierLabel({ stat: "spellCooldownPct", school: "fire", value: 20 }),
    ).toBe("−20% Fire cooldown");
    setSpellCatalog([{ id: "meteor", name: "Sky Rock" } as never]);
    expect(spellLabel("meteor")).toBe("Sky Rock");
    setSpellCatalog([]);
    expect(
      procLabel({
        kind: "dot",
        damageType: "fire",
        chancePct: 20,
        dps: 4,
        ms: 3000,
      }),
    ).toBe("20% on hit: Burn 4/s for 3s");
    expect(
      procLabel({
        kind: "dot",
        damageType: "frost",
        chancePct: 5,
        dps: 1.25,
        ms: 500,
      }),
    ).toBe("5% on hit: Frost DoT 1.25/s for 0.5s");
    expect(
      procLabel({ kind: "slow", chancePct: 10, slowPct: 30, ms: 1000 }),
    ).toBe("10% on hit: Slow 30% for 1s");
    expect(procLabel({ kind: "stun", chancePct: 10, ms: 400 })).toBe(
      "10% on hit: Stun 0.4s",
    );
    expect(
      procLabel({
        kind: "slow",
        chancePct: 30,
        slowPct: 20,
        ms: 800,
        hitScope: "weaponAndSpellDirect",
      }),
    ).toBe("30% on weapon or spell hit: Slow 20% for 0.8s");
    // Cards use the compact wording so the rolled number stays visible.
    expect(
      procCardParts({
        kind: "dot",
        damageType: "fire",
        chancePct: 20,
        dps: 4,
        ms: 3000,
      }),
    ).toEqual({ before: "Burn ", value: "4", after: "/s" });
    expect(
      procCardParts({ kind: "slow", chancePct: 10, slowPct: 30, ms: 1000 }),
    ).toEqual({ before: "Slow ", value: "30%", after: " for 1s" });
    expect(procCardParts({ kind: "stun", chancePct: 10, ms: 400 })).toEqual({
      before: "Stun ",
      value: "0.4s",
      after: "",
    });
    expect(itemTypeLabel("hands")).toBe("Gloves");
  });

  it("describes weapons and uniques", () => {
    const blade = resolveItem(catalog, inst(1, "blade"))!;
    expect(weaponLine(blade)).toBe(
      "Sword · 20 dmg · 0.4s swing · reach 100 · 90° arc",
    );
    const bow = resolveItem(catalog, inst(2, "bow"))!;
    expect(weaponLine(bow)).toBe("Bow · 10 dmg · 0.45s shot · range 400");
    const cap = resolveItem(
      catalog,
      inst(3, "cap", { affixes: [{ id: "of_burning", value: 4 }] }),
    )!;
    expect(weaponLine(cap)).toBeNull();
    // A unique keeps its authored gate rather than the level it rolled at.
    const brand = resolveItem(
      catalog,
      inst(4, "blade", {
        rarity: "legendary",
        uniqueId: "flamebrand",
        itemLevel: 11,
      }),
    )!;
    expect(displayItemLevel(brand)).toBe(6);
    expect(brand.unique?.note).toBe("Hot.");
  });

  it("summarises gear totals", () => {
    const gear: SaveGear = {
      items: [
        inst(1, "cap"),
        inst(2, "blade", {
          rarity: "legendary",
          uniqueId: "flamebrand",
          itemLevel: 6,
        }),
        inst(3, "band"),
      ],
      equipped: { helm: 1, meleeWeapon: 2, ring1: 3 },
      nextUid: 4,
    };
    const stats = gearStatsFor(catalog, gear);
    const tuning = effectivePlayerTuning(basePlayerTuning(), stats);
    const lines = gearSummaryLines(catalog, stats, tuning);
    expect(lines[0]).toContain("Armour 10 (−11.11% dmg)");
    expect(lines[2]).toBe(
      "Spell power +10% · Lifesteal 50% · 1 on-hit effects",
    );
    const bare = gearStatsFor(catalog, { items: [], equipped: {}, nextUid: 1 });
    expect(gearSummaryLines(catalog, bare, basePlayerTuning())).toHaveLength(2);
  });

  it("shows the crit total in the summary when gear adds crit", () => {
    const base = basePlayerTuning();
    const stats = gearStatsFor(catalog, {
      items: [],
      equipped: {},
      nextUid: 1,
    });
    stats.flat.critChancePct = 12;
    stats.flat.critDamagePct = 40;
    const tuning = effectivePlayerTuning(base, stats);
    const lines = gearSummaryLines(catalog, stats, tuning);
    const chance = base.critChancePct + 12;
    const critMul = 1 + (base.critDamagePct + 40) / 100;
    expect(lines.at(-1)).toContain(`Crit ${chance}% · ×${critMul} damage`);
  });

  it("writes one line for every gear mechanic", () => {
    expect(mechanicLabel({ kind: "thorns", flat: 6 })).toBe(
      "6 damage back to melee attackers",
    );
    expect(mechanicLabel({ kind: "aegis", cooldownMs: 8000 })).toBe(
      "First hit taken ignored · back after 8s",
    );
    // Authored charges are named, and each comes back on its own timer.
    expect(mechanicLabel({ kind: "aegis", cooldownMs: 8000, charges: 2 })).toBe(
      "First 2 hits taken ignored · one back every 8s",
    );
    expect(
      mechanicLabel({ kind: "spellEcho", chancePct: 25, powerPct: 50 }),
    ).toBe("25% of casts repeat at 50% power");
    expect(mechanicLabel({ kind: "execute", belowPct: 30, bonusPct: 20 })).toBe(
      "+20% damage below 30% enemy HP",
    );
    expect(
      mechanicLabel({
        kind: "momentum",
        perStackPct: 5,
        maxStacks: 3,
        durationMs: 4000,
      }),
    ).toBe("On kill: +5% attack speed, 3 stacks, 4s");
    expect(
      mechanicLabel({ kind: "wallbond", rangeWu: 120, damagePct: 10 }),
    ).toBe("Near the wall (120 wu): +10% damage");
    expect(
      mechanicLabel({
        kind: "flurry",
        weapon: "melee",
        perStackPct: 4,
        maxStacks: 5,
        durationMs: 3000,
      }),
    ).toBe("On melee hit: +4% attack speed, 5 stacks, 3s");
  });

  it("reads conditional mechanics in both long and card wording", () => {
    const conditions: [AffixCondition, string][] = [
      [{ kind: "belowHpPct", pct: 30 }, "while below 30% HP"],
      [{ kind: "aboveHpPct", pct: 70 }, "while above 70% HP"],
      [{ kind: "targetBelowHpPct", pct: 25 }, "against enemies below 25% HP"],
      [{ kind: "nearWall" }, "while near the wall"],
      [{ kind: "awayFromWall" }, "away from the wall"],
    ];
    for (const [condition, text] of conditions) {
      const mechanic: GearMechanic = {
        kind: "conditionDamage",
        damagePct: 12,
        condition,
      };
      expect(mechanicLabel(mechanic)).toBe(`+12% damage ${text}`);
      expect(mechanicCardLabel(mechanic)).toBe(`+12% damage ${text}`);
    }

    expect(mechanicLabel({ kind: "killHeal", healPct: 8 })).toBe(
      "On kill: heal 8% HP",
    );
    expect(mechanicLabel({ kind: "killRefund", ms: 1500 })).toBe(
      "On kill: 1.5s off active cooldowns",
    );
    expect(mechanicCardLabel({ kind: "thorns", flat: 6 })).toBe("6 dmg back");
    expect(mechanicCardLabel({ kind: "aegis", cooldownMs: 8000 })).toBe(
      "Ignore 1 hit",
    );
    expect(
      mechanicCardLabel({ kind: "aegis", cooldownMs: 8000, charges: 3 }),
    ).toBe("Ignore 3 hits");
    expect(
      mechanicCardLabel({ kind: "spellEcho", chancePct: 25, powerPct: 50 }),
    ).toBe("25% casts repeat");
    expect(
      mechanicCardLabel({ kind: "execute", belowPct: 30, bonusPct: 20 }),
    ).toBe("+20% below 30% HP");
    expect(
      mechanicCardLabel({
        kind: "momentum",
        perStackPct: 5,
        maxStacks: 3,
        durationMs: 4000,
      }),
    ).toBe("+5% atk speed on kill");
    expect(
      mechanicCardLabel({ kind: "wallbond", rangeWu: 120, damagePct: 10 }),
    ).toBe("+10% near the wall");
    expect(
      mechanicCardLabel({
        kind: "flurry",
        weapon: "melee",
        perStackPct: 4,
        maxStacks: 5,
        durationMs: 3000,
      }),
    ).toBe("+4% atk speed on melee hit");
    expect(mechanicCardLabel({ kind: "killHeal", healPct: 8 })).toBe(
      "8% HP on kill",
    );
    expect(mechanicCardLabel({ kind: "killRefund", ms: 1500 })).toBe(
      "1.5s off cooldowns on kill",
    );
  });

  it("words the chain, counter, blast and aura mechanics", () => {
    const stormchain: GearMechanic = {
      kind: "stormchain",
      everyHits: 5,
      damage: 8,
      jumps: 3,
      rangeWu: 150,
      damageType: "lightning",
    };
    expect(mechanicLabel(stormchain)).toBe(
      "Every 5 hits: 8 Lightning to 3 enemies within 150 wu",
    );
    expect(mechanicCardLabel(stormchain)).toBe("Every 5 hits: chain 8");

    const riposte: GearMechanic = {
      kind: "riposte",
      charges: 3,
      bonusPct: 25,
      durationMs: 4000,
    };
    expect(mechanicLabel(riposte)).toBe(
      "When hit: bank a counter (max 3) · next weapon hit +25% damage, 4s",
    );
    expect(mechanicCardLabel(riposte)).toBe("Counter +25% after a hit");

    const soulflare: GearMechanic = {
      kind: "soulflare",
      damagePctMaxHp: 30,
      radiusWu: 100,
      damageType: "fire",
      cooldownMs: 6000,
    };
    expect(mechanicLabel(soulflare)).toBe(
      "On kill: 30% of its max HP as Fire within 100 wu, once per 6s",
    );
    expect(mechanicCardLabel(soulflare)).toBe("30% max HP blast on kill");

    const arcAura: GearMechanic = {
      kind: "arcAura",
      intervalMs: 2000,
      damage: 4,
      radiusWu: 90,
      damageType: "lightning",
    };
    expect(mechanicLabel(arcAura)).toBe(
      "Every 2s: 4 Lightning to enemies within 90 wu",
    );
    expect(mechanicCardLabel(arcAura)).toBe("4 aura / 2s");
  });

  it("writes the active ability line", () => {
    const rally: ActiveAbilityDef = {
      id: "rally",
      name: "Rally",
      cooldownMs: 8000,
      effect: {
        kind: "rally",
        healPct: 25,
        attackSpeedPct: 20,
        durationMs: 4000,
      },
    };
    expect(activeAbilityLabel(rally)).toBe(
      "Rally (tap): +25% HP, +20% attack speed for 4s · 8s cooldown",
    );
  });

  it("lists gear effects and a ready active ability in the summary", () => {
    const bare = gearStatsFor(catalog, { items: [], equipped: {}, nextUid: 1 });
    const rally: ActiveAbilityDef = {
      id: "rally",
      name: "Rally",
      cooldownMs: 8000,
      effect: {
        kind: "rally",
        healPct: 25,
        attackSpeedPct: 20,
        durationMs: 4000,
      },
    };
    const mechanics: GearMechanic[] = [{ kind: "thorns", flat: 4 }];
    const lines = gearSummaryLines(
      catalog,
      { ...bare, mechanics, actives: [rally] },
      basePlayerTuning(),
    );
    expect(lines.at(-1)).toBe("1 gear effects · Rally ready");
  });
});

describe("gear diffs", () => {
  it("lists stat changes for equipping an item with better / worse flags", () => {
    const gear: SaveGear = {
      items: [
        inst(1, "cap", {
          affixes: [{ id: "of_mastery", value: 15, spell: "fire_bolt" }],
        }),
        inst(2, "cap", {
          affixes: [
            { id: "of_quick", value: 25, spell: "meteor" },
            { id: "hot", value: 3 },
          ],
        }),
        inst(3, "blade", {
          affixes: [
            { id: "of_haste", value: 10 },
            { id: "of_jolt", value: 300 },
          ],
        }),
      ],
      equipped: { helm: 1 },
      nextUid: 4,
    };
    const helm = equipDiff(catalog, gear, 2);
    const byLabel = Object.fromEntries(helm.map((d) => [d.label, d]));
    expect(byLabel["Fire damage"]).toMatchObject({
      text: "+3% Fire damage",
      better: true,
    });
    expect(byLabel["Fire Bolt damage"]).toMatchObject({
      text: "−15% Fire Bolt damage",
      better: false,
    });
    expect(byLabel["Fire cooldown"]).toMatchObject({
      text: "−25% Fire cooldown",
      better: true,
    });
    expect(byLabel.Armour).toBeUndefined();

    const weapon = equipDiff(catalog, gear, 3);
    const w = Object.fromEntries(weapon.map((d) => [d.label, d]));
    expect(w["Swing time"]?.better).toBe(true);
    expect(w["Swing time"]?.text).toMatch(/^−/);
    expect(w["Attack speed"]?.text).toBe("+10% Attack speed");
    expect(w["On-hit effects"]?.text).toBe("+1 On-hit effects");

    const removeAll = diffGear(
      catalog,
      { ...gear, equipped: { meleeWeapon: 3 } },
      { ...gear, equipped: {} },
    );
    expect(removeAll.find((d) => d.label === "Swing time")?.text).toMatch(
      /^\+/,
    );
    expect(removeAll.find((d) => d.label === "Swing time")?.better).toBe(false);
  });

  it("lists keyed class damage and spell cooldown changes", () => {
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
    const gear: SaveGear = {
      items: [inst(1, "band", { rarity: "magic", uniqueId: "spark_band" })],
      equipped: {},
      nextUid: 2,
    };
    const labels = equipDiff(cat, gear, 1).map((d) => d.label);
    expect(labels).toContain("Magic damage");
    expect(labels).toContain("Fire Bolt cooldown");
  });

  it("lists melee arc and flat spell cooldown rows", () => {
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
    const gear: SaveGear = {
      items: [
        inst(1, "blade", { rarity: "magic", uniqueId: "wide_blade" }),
        inst(2, "band", { rarity: "magic", uniqueId: "quick_band" }),
      ],
      equipped: {},
      nextUid: 3,
    };
    const weapon = equipDiff(wide, gear, 1);
    expect(
      Object.fromEntries(weapon.map((d) => [d.label, d]))["Melee arc"],
    ).toMatchObject({ text: "+60° Melee arc", better: true });
    const ring = equipDiff(wide, gear, 2);
    expect(
      Object.fromEntries(ring.map((d) => [d.label, d]))["Spell cooldowns"],
    ).toMatchObject({ text: "−9% Spell cooldowns", better: true });
  });

  it("lists a knockback row for impact gear", () => {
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
    const gear: SaveGear = {
      items: [inst(1, "band", { rarity: "magic", uniqueId: "heavy_band" })],
      equipped: {},
      nextUid: 2,
    };
    expect(
      Object.fromEntries(equipDiff(impact, gear, 1).map((d) => [d.label, d]))
        .Knockback,
    ).toMatchObject({ text: "+10% Knockback", better: true });
  });

  it("lists class damage and named spell cooldown rows", () => {
    const scoped: GearCatalog = {
      ...catalog,
      uniques: {
        ...catalog.uniques,
        magic_band: {
          ...catalog.uniques.spark_band!,
          baseId: "band",
          modifiers: [{ stat: "classDamagePct", class: "magic", value: 15 }],
        },
        quick_band: {
          ...catalog.uniques.spark_band!,
          baseId: "band",
          modifiers: [{ stat: "spellCooldownPct", spell: "meteor", value: 20 }],
        },
      },
    };
    const gear: SaveGear = {
      items: [
        inst(1, "band", { rarity: "magic", uniqueId: "magic_band" }),
        inst(2, "band", { rarity: "magic", uniqueId: "quick_band" }),
      ],
      equipped: {},
      nextUid: 3,
    };
    expect(equipDiff(scoped, gear, 1)).toContainEqual(
      expect.objectContaining({
        label: "Magic damage",
        text: "+15% Magic damage",
        better: true,
      }),
    );
    expect(equipDiff(scoped, gear, 2)).toContainEqual(
      expect.objectContaining({
        label: "Meteor cooldown",
        text: "−20% Meteor cooldown",
        better: true,
      }),
    );
  });

  it("uses the unlocked relic slot for a third trinket diff", () => {
    const gear: SaveGear = {
      items: [inst(1, "idol"), inst(2, "idol"), inst(3, "idol")],
      equipped: { trinket1: 1, trinket2: 2 },
      nextUid: 4,
    };
    expect(equipDiff(catalog, gear, 3)).toEqual([]);
    expect(equipDiff(catalog, gear, 3, true).length).toBeGreaterThan(0);
  });

  it("formats ranged shot time in whole tenths", () => {
    const gear: SaveGear = {
      items: [inst(1, "bow", { itemLevel: 2 })],
      equipped: {},
      nextUid: 2,
    };
    const diff = equipDiff(catalog, gear, 1);
    const shot = diff.find((d) => d.label === "Shot time");
    expect(shot).toMatchObject({ text: "−0.08s Shot time", better: true });
    expect(diff.find((d) => d.label === "Projectile speed")).toMatchObject({
      text: "+80 Projectile speed",
      better: true,
    });
  });
});

describe("nightDropLines", () => {
  it("lists drops, truncates and reports overflow sales", () => {
    const d = (baseId: string) => ({
      baseId,
      rarity: "common" as const,
      itemLevel: 1,
      affixes: [],
    });
    expect(nightDropLines(catalog, [], 0)).toEqual([]);
    expect(nightDropLines(catalog, [d("cap"), d("ghost")], 0)).toEqual([
      "Loot found:",
      "• Cap (Common)",
    ]);
    const many = nightDropLines(
      catalog,
      [d("cap"), d("band"), d("blade")],
      7,
      2,
    );
    expect(many).toEqual([
      "Loot found:",
      "• Cap (Common)",
      "• Band (Common)",
      "…and 1 more",
      "Bag full — extra loot sold for 7g",
    ]);
  });
});

describe("split labels", () => {
  it("words a gain with its weapon scope and splash, and a conversion plainly", () => {
    const gain: AffixDamageSplit = {
      kind: "gain",
      to: "fire",
      pct: 20,
      scope: "weapon",
      splashPct: 50,
      radiusWu: 150,
    };
    expect(splitCardParts(gain)).toEqual({
      before: "Gain ",
      value: "20%",
      after: " Fire",
    });
    expect(splitDetailLabel(gain)).toBe(
      "20% of physical damage added as fire on weapon hits · splash 50% within 150 wu",
    );
    const convert: AffixDamageSplit = { kind: "convert", to: "water", pct: 30 };
    expect(splitCardParts(convert)).toEqual({
      before: "Convert ",
      value: "30%",
      after: " Water",
    });
    expect(splitDetailLabel(convert)).toBe(
      "30% of physical damage becomes water",
    );
    expect(
      splitDetailLabel({ kind: "gain", to: "fire", pct: 20, scope: "any" }),
    ).toBe("20% of physical damage added as fire");
  });
});

describe("riderConditionLabel", () => {
  it("reads every condition with its rolled args", () => {
    const cases: [RiderCondition, AffixRiderState["args"], string][] = [
      ["whileBelowHpPct", { pct: 50 }, "while below 50% HP"],
      ["whileAboveHpPct", { pct: 80 }, "while above 80% HP"],
      ["vsBelowHpPct", { pct: 30 }, "vs targets below 30% HP"],
      ["vsAboveHpPct", { pct: 70 }, "vs targets above 70% HP"],
      ["whileStationaryMs", { ms: 1250 }, "while stationary 1.25s"],
      ["whileMoving", {}, "while moving"],
      ["afterMissMs", { ms: 2000 }, "within 2s of a miss"],
      ["afterHitTakenMs", { ms: 3000 }, "within 3s of taking a hit"],
      ["afterDodgeMs", { ms: 1500 }, "within 1.5s of a dodge"],
      ["afterKillMs", { ms: 4000 }, "within 4s of a kill"],
      ["noDamageTakenMs", { ms: 5000 }, "after 5s without damage"],
      ["outOfCombatMs", { ms: 6000 }, "out of combat 6s"],
      ["atRangeMin", { wu: 120 }, "at 120+ wu"],
      ["nearbyEnemiesMin", { n: 3 }, "with 3+ nearby enemies"],
      ["vsArmourAbove", { value: 25 }, "vs armour > 25"],
      ["vsShielded", {}, "vs shielded"],
      ["atFullResource", {}, "at full resource"],
    ];
    for (const [condition, args, text] of cases) {
      expect(riderConditionLabel(condition, args)).toBe(text);
    }
    // Every authored condition is worded; none falls through the switch.
    expect(new Set(cases.map(([condition]) => condition)).size).toBe(
      RIDER_CONDITIONS.length,
    );
  });

  it("falls back to zero when a condition carries no rolled args", () => {
    for (const condition of RIDER_CONDITIONS) {
      expect(riderConditionLabel(condition, {})).toBeTypeOf("string");
    }
    expect(riderConditionLabel("whileBelowHpPct", {})).toBe(
      "while below 0% HP",
    );
    expect(riderConditionLabel("whileStationaryMs", {})).toBe(
      "while stationary 0s",
    );
    expect(riderConditionLabel("atRangeMin", {})).toBe("at 0+ wu");
    expect(riderConditionLabel("nearbyEnemiesMin", {})).toBe(
      "with 0+ nearby enemies",
    );
    expect(riderConditionLabel("vsArmourAbove", {})).toBe("vs armour > 0");
  });
});

describe("conditionLabel", () => {
  it("reads every affix condition as item-line text", () => {
    expect(conditionLabel({ kind: "belowHpPct", pct: 30 })).toBe(
      "while below 30% HP",
    );
    expect(conditionLabel({ kind: "aboveHpPct", pct: 80.555 })).toBe(
      "while above 80.56% HP",
    );
    expect(conditionLabel({ kind: "targetBelowHpPct", pct: 25 })).toBe(
      "against enemies below 25% HP",
    );
    expect(conditionLabel({ kind: "nearWall" })).toBe("while near the wall");
    expect(conditionLabel({ kind: "awayFromWall" })).toBe("away from the wall");
  });
});

describe("traitEffectSummary", () => {
  const traitWith = (effects: ItemTraitDef["effects"]): ItemTraitDef => ({
    id: "trait",
    label: "Trait",
    weight: 1,
    minRarity: "magic",
    stackable: true,
    learnable: false,
    pricePoints: 1,
    effects,
  });

  it("counts a trait's extra affixes in the plural", () => {
    expect(traitEffectSummary(traitWith({ affixCountBonus: 2 }))).toBe(
      "+2 affixes",
    );
    expect(traitEffectSummary(traitWith({ affixCountBonus: 1 }))).toBe(
      "+1 affix",
    );
  });

  it("says what the item does on death", () => {
    expect(traitEffectSummary(traitWith({ onDeath: "destroy" }))).toBe(
      "shatters on death",
    );
  });

  it("says when a trait binds the item to its slot", () => {
    expect(
      traitEffectSummary(
        traitWith({ affixCountBonus: 1, cannotUnequip: true }),
      ),
    ).toBe("+1 affix · cannot be unequipped");
  });

  it("lists bound generation rules together", () => {
    expect(
      traitEffectSummary(
        traitWith({ affixValueMulPct: 30, cannotUnequip: true }),
      ),
    ).toBe("affix values +30% · cannot be unequipped");
  });
});
