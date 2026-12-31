import { describe, expect, it } from "vitest";
import { normalizeNightBuffs } from "../core/data/normalizeNightBuffs";
import { createNewSave } from "../core/save/GameState";
import type { SaveGame } from "../core/save/saveTypes";
import {
  applyNightBuffMods,
  effectiveWallHpMax,
  NEUTRAL_NIGHT_MODS,
  nightRepairDiscountPct,
  nightStartWallHp,
} from "./applyNightBuffMods";

const CFG = normalizeNightBuffs({
  buffs: [
    {
      id: "wall_repair_boost",
      label: "Warden's grease",
      scope: "defense",
      durationNights: 1,
      stackRule: "replace",
      handler: "structureRepairDiscount25",
    },
    {
      id: "wall_hp_cap_-5pct",
      label: "Reckless oath",
      scope: "defense",
      durationNights: 1,
      stackRule: "replace",
      handler: "townWallHpMaxMul095",
    },
    {
      id: "spell_power",
      label: "Witching focus",
      scope: "defense",
      durationNights: 1,
      stackRule: "max",
      handler: "spellDamagePct15",
    },
    {
      id: "morale_break",
      label: "Memorial courage",
      scope: "defense",
      durationNights: 1,
      stackRule: "max",
      handler: "memorialCourage",
    },
    {
      id: "stacked_repair",
      label: "Stacked grease",
      scope: "defense",
      durationNights: 1,
      stackRule: "sum",
      handler: "structureRepairDiscount25",
    },
    {
      id: "trip_buff",
      label: "Trip only",
      scope: "adventure",
      durationNights: 1,
      stackRule: "replace",
      handler: "structureRepairDiscount25",
    },
    {
      id: "unknown_handler",
      label: "Unknown",
      scope: "defense",
      durationNights: 1,
      stackRule: "replace",
      handler: "notRegistered",
    },
  ],
});

const withBuffs = (buffs: NonNullable<SaveGame["nightBuffs"]>): SaveGame => ({
  ...createNewSave(),
  nightBuffs: buffs,
});

describe("applyNightBuffMods", () => {
  it("returns neutral modifiers with no active buffs", () => {
    expect(applyNightBuffMods(createNewSave(), CFG)).toEqual(
      NEUTRAL_NIGHT_MODS,
    );
    expect(applyNightBuffMods(withBuffs([]), CFG)).toEqual(NEUTRAL_NIGHT_MODS);
    expect(
      applyNightBuffMods(
        withBuffs([{ buffId: "missing_buff", nightsLeft: 1 }]),
        CFG,
      ),
    ).toEqual(NEUTRAL_NIGHT_MODS);
  });

  it("dispatches each defense handler and combines active buffs", () => {
    expect(
      applyNightBuffMods(
        withBuffs([{ buffId: "wall_repair_boost", nightsLeft: 1 }]),
        CFG,
      ).structureRepairDiscountPct,
    ).toBe(25);
    expect(
      applyNightBuffMods(
        withBuffs([{ buffId: "wall_hp_cap_-5pct", nightsLeft: 1 }]),
        CFG,
      ).wallHpMaxMul,
    ).toBeCloseTo(0.95);
    expect(
      applyNightBuffMods(
        withBuffs([{ buffId: "spell_power", nightsLeft: 2 }]),
        CFG,
      ).spellDamageMult,
    ).toBeCloseTo(1.15);
    expect(
      applyNightBuffMods(
        withBuffs([{ buffId: "morale_break", nightsLeft: 1 }]),
        CFG,
      ).wallHpMaxMul,
    ).toBeCloseTo(1.1);

    const combined = applyNightBuffMods(
      withBuffs([
        { buffId: "spell_power", nightsLeft: 1 },
        { buffId: "wall_hp_cap_-5pct", nightsLeft: 1 },
        { buffId: "morale_break", nightsLeft: 1 },
      ]),
      CFG,
    );
    expect(combined.spellDamageMult).toBeCloseTo(1.15);
    expect(combined.wallHpMaxMul).toBeCloseTo(0.95 * 1.1);
  });

  it("honors each buff's stackRule for duplicate entries", () => {
    const duplicated = withBuffs([
      { buffId: "wall_repair_boost", nightsLeft: 1 },
      { buffId: "wall_repair_boost", nightsLeft: 2 },
      { buffId: "spell_power", nightsLeft: 1 },
      { buffId: "spell_power", nightsLeft: 1 },
      { buffId: "morale_break", nightsLeft: 1 },
      { buffId: "morale_break", nightsLeft: 1 },
    ]);
    const replaced = applyNightBuffMods(duplicated, CFG);
    // replace and max keep one instance; only sum stacks.
    expect(replaced.structureRepairDiscountPct).toBe(25);
    expect(replaced.spellDamageMult).toBeCloseTo(1.15);
    expect(replaced.wallHpMaxMul).toBeCloseTo(1.1);

    const summed = applyNightBuffMods(
      withBuffs([
        { buffId: "stacked_repair", nightsLeft: 1 },
        { buffId: "stacked_repair", nightsLeft: 2 },
      ]),
      CFG,
    );
    expect(summed.structureRepairDiscountPct).toBe(50);
  });

  it("applies comeback morale, swarm weaken, and oath keeper", () => {
    const cfg = normalizeNightBuffs({
      buffs: [
        {
          id: "comeback_morale",
          label: "Comeback morale",
          scope: "defense",
          durationNights: 1,
          stackRule: "max",
          handler: "comebackMorale",
        },
        {
          id: "swarm_weak",
          label: "Weakened swarm",
          scope: "defense",
          durationNights: 2,
          stackRule: "replace",
          handler: "swarmWeak",
        },
        {
          id: "wall_hp_cap_-5pct",
          label: "Reckless oath",
          scope: "defense",
          durationNights: 1,
          stackRule: "replace",
          handler: "townWallHpMaxMul095",
        },
      ],
    });
    expect(
      applyNightBuffMods(
        withBuffs([{ buffId: "comeback_morale", nightsLeft: 1 }]),
        cfg,
      ).wallHpMaxMul,
    ).toBeCloseTo(1.15);
    expect(
      applyNightBuffMods(
        withBuffs([{ buffId: "swarm_weak", nightsLeft: 2 }]),
        cfg,
      ).swarmDamageMul,
    ).toBeCloseTo(0.8);
    const oath = withBuffs([{ buffId: "wall_hp_cap_-5pct", nightsLeft: 1 }]);
    expect(applyNightBuffMods(oath, cfg).wallHpMaxMul).toBeCloseTo(0.95);
    expect(
      applyNightBuffMods({ ...oath, permanents: ["oath_keeper"] }, cfg)
        .wallHpMaxMul,
    ).toBeCloseTo(1);
    expect(
      applyNightBuffMods(
        { ...createNewSave(), permanents: ["oath_keeper"] },
        cfg,
      ).wallHpMaxMul,
    ).toBe(1);
  });

  it("applies Well Ward's wall HP bonus", () => {
    const cfg = normalizeNightBuffs({
      buffs: [
        {
          id: "well_ward",
          label: "Well's ward",
          scope: "defense",
          durationNights: 1,
          stackRule: "max",
          handler: "wellWard",
        },
      ],
    });
    const mods = applyNightBuffMods(
      withBuffs([{ buffId: "well_ward", nightsLeft: 1 }]),
      cfg,
    );
    expect(mods.wallHpMaxMul).toBeCloseTo(1.05);
  });

  it("skips expired, out-of-scope and unknown-handler buffs", () => {
    const mods = applyNightBuffMods(
      withBuffs([
        { buffId: "wall_repair_boost", nightsLeft: 0 },
        { buffId: "trip_buff", nightsLeft: 1 },
        { buffId: "unknown_handler", nightsLeft: 1 },
      ]),
      CFG,
    );
    expect(mods).toEqual(NEUTRAL_NIGHT_MODS);
  });

  it("scales the night wall HP cap and start HP", () => {
    const save = { ...createNewSave(), townWallHpMax: 100, townWallHp: 100 };
    const lowered = { ...NEUTRAL_NIGHT_MODS, wallHpMaxMul: 0.95 };
    const raised = { ...NEUTRAL_NIGHT_MODS, wallHpMaxMul: 1.1 };
    expect(effectiveWallHpMax(100, lowered)).toBe(95);
    expect(nightStartWallHp(save, lowered)).toBe(95);
    expect(effectiveWallHpMax(100, raised)).toBe(110);
    expect(nightStartWallHp(save, raised)).toBe(110);
    expect(effectiveWallHpMax(-10, lowered)).toBe(0);
    expect(
      nightStartWallHp(
        { ...save, townWallHp: -5 },
        { ...NEUTRAL_NIGHT_MODS, wallHpMaxMul: 2 },
      ),
    ).toBe(0);
    expect(
      nightStartWallHp({ ...save, townWallHp: 150 }, NEUTRAL_NIGHT_MODS),
    ).toBe(100);
  });

  it("reports the repair discount only when a buff is active", () => {
    expect(nightRepairDiscountPct(createNewSave(), CFG)).toBe(0);
    const buffed = withBuffs([{ buffId: "wall_repair_boost", nightsLeft: 1 }]);
    expect(nightRepairDiscountPct(buffed, CFG)).toBe(25);
    // Default config path uses the Boot-installed night buffs config.
    expect(nightRepairDiscountPct(buffed)).toBe(25);
    const rushed = {
      ...createNewSave(),
      flags: ["fortify_repair_discount_50"],
    };
    expect(nightRepairDiscountPct(rushed, CFG)).toBe(50);
    expect(
      nightRepairDiscountPct(
        { ...buffed, flags: ["fortify_repair_discount_50"] },
        CFG,
      ),
    ).toBe(50);
  });
});
