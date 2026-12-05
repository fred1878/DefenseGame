import { playerTuning } from "../config/player";
import { afterEach, describe, expect, it } from "vitest";
import {
  applyDamage,
  enemyHit,
  type Damageable,
} from "../combat/rules/DamageSystem";
import { normalizeItems } from "../core/data/normalizeItems";
import { gearFixture, gearFixtureRaw } from "../test/gearFixture";
import {
  applyGearLoadout,
  gearDamageTypeMult,
  gearNoteSkillUsed,
  gearNoteWeaponHit,
  gearNoteWeaponMiss,
  gearSpellCooldownMul,
  gearSpellDamageMult,
  gearTick,
  setGearPlayerLookup,
} from "./gearRuntime";
import type { GearCatalog, ItemInstance } from "./gearTypes";
import { createEmptyGear } from "./saveGear";

const catalog: GearCatalog = gearFixture();

const RAMP_CATALOG: GearCatalog = (() => {
  const raw = gearFixtureRaw();
  const affixes = raw.affixes as Record<string, unknown>;
  affixes.haste_ramp = {
    label: "Hasty",
    position: "suffix",
    types: ["helm"],
    weight: 1,
    effect: {
      stat: "attackSpeedPct",
      ramp: {
        source: "consecutiveHit",
        perStack: 2,
        maxStacks: 4,
        decayMs: 1500,
      },
    },
    tiers: [{ minItemLevel: 1, min: 5, max: 5 }],
  };
  affixes.skill_cooldown_ramp = {
    label: "Quickened",
    position: "suffix",
    types: ["helm"],
    weight: 1,
    effect: {
      stat: "spellCooldownPct",
      schools: ["fire"],
      ramp: {
        source: "skillUsed",
        perStack: 5,
        maxStacks: 4,
        decayMs: 4000,
      },
    },
    tiers: [{ minItemLevel: 1, min: 10, max: 10 }],
  };
  affixes.skill_damage_ramp = {
    label: "Masterful",
    position: "prefix",
    types: ["helm"],
    weight: 1,
    effect: {
      stat: "spellDamagePct",
      spells: ["meteor"],
      ramp: {
        source: "skillUsed",
        perStack: 4,
        maxStacks: 3,
        decayMs: 6000,
      },
    },
    tiers: [{ minItemLevel: 1, min: 10, max: 10 }],
  };
  affixes.reprisal_ramp = {
    label: "Reprisal",
    position: "prefix",
    types: ["helm"],
    weight: 1,
    effect: {
      stat: "damagePct",
      ramp: {
        source: "hitTaken",
        perStack: 4,
        maxStacks: 3,
        decayMs: 4000,
      },
    },
    tiers: [{ minItemLevel: 1, min: 5, max: 5 }],
  };
  return normalizeItems(raw);
})();

function gearOf(
  affixes: ItemInstance["affixes"],
): Parameters<typeof applyGearLoadout>[0] {
  const item: ItemInstance = {
    uid: 1,
    baseId: "cap",
    rarity: "magic",
    itemLevel: 1,
    affixes,
  };
  return { items: [item], equipped: { helm: 1 }, nextUid: 2 };
}

const player = (hp = 100): Damageable => ({
  id: "player",
  hp,
  maxHp: 100,
  alive: true,
  team: "player",
});

afterEach(() => {
  applyGearLoadout(createEmptyGear(), catalog);
  setGearPlayerLookup(null);
});

describe("gearRuntime ramps", () => {
  it("builds attack speed on consecutive weapon hits and clears on a miss", () => {
    applyGearLoadout(gearOf([{ id: "haste_ramp", value: 5 }]), RAMP_CATALOG);
    const baseWindup = playerTuning().meleeWindupMs;
    gearNoteWeaponHit(1000, "melee");
    gearNoteWeaponHit(1100, "melee");
    expect(playerTuning().meleeWindupMs).toBeLessThan(baseWindup);

    gearNoteWeaponMiss(1200);
    expect(playerTuning().meleeWindupMs).toBeCloseTo(baseWindup);
  });

  it("drops attack-speed stacks after the decay window", () => {
    applyGearLoadout(gearOf([{ id: "haste_ramp", value: 5 }]), RAMP_CATALOG);
    const baseWindup = playerTuning().meleeWindupMs;
    gearNoteWeaponHit(1000, "melee");
    gearNoteWeaponHit(1100, "melee");
    gearTick(2499);
    expect(playerTuning().meleeWindupMs).toBeLessThan(baseWindup);
    gearTick(2600);
    expect(playerTuning().meleeWindupMs).toBeCloseTo(baseWindup);
  });

  it("clears stacks on death and on a new loadout", () => {
    const gear = gearOf([{ id: "haste_ramp", value: 5 }]);
    applyGearLoadout(gear, RAMP_CATALOG);
    const baseWindup = playerTuning().meleeWindupMs;
    const playerTarget = player();
    setGearPlayerLookup(() => playerTarget);
    gearNoteWeaponHit(1000, "melee");
    gearNoteWeaponHit(1100, "melee");
    expect(playerTuning().meleeWindupMs).toBeLessThan(baseWindup);

    playerTarget.alive = false;
    gearTick(1200);
    expect(playerTuning().meleeWindupMs).toBeCloseTo(baseWindup);

    gearNoteWeaponHit(1300, "melee");
    expect(playerTuning().meleeWindupMs).toBeLessThan(baseWindup);
    applyGearLoadout(gear, RAMP_CATALOG);
    expect(playerTuning().meleeWindupMs).toBeCloseTo(baseWindup);
  });

  it("feeds skill-used stacks into spell cooldown and spell damage", () => {
    applyGearLoadout(
      gearOf([
        { id: "skill_cooldown_ramp", value: 10, school: "fire" },
        { id: "skill_damage_ramp", value: 10, spell: "meteor" },
      ]),
      RAMP_CATALOG,
    );
    expect(gearSpellCooldownMul("meteor")).toBeCloseTo(0.9);
    expect(gearSpellDamageMult({ id: "meteor" })).toBeCloseTo(1.1);

    gearNoteSkillUsed(1000);
    gearNoteSkillUsed(1100);
    expect(gearSpellCooldownMul("meteor")).toBeCloseTo(0.8);
    expect(gearSpellCooldownMul("frost_nova")).toBe(1);
    expect(gearSpellDamageMult({ id: "meteor" })).toBeCloseTo(1.18);
  });

  it("builds damage when the player takes a hit", () => {
    applyGearLoadout(gearOf([{ id: "reprisal_ramp", value: 5 }]), RAMP_CATALOG);
    const playerTarget = player();
    setGearPlayerLookup(() => playerTarget);
    expect(gearDamageTypeMult("impact", "weapon")).toBeCloseTo(1.05);

    applyDamage(playerTarget, enemyHit(10, "impact", "weapon", "melee"));
    expect(gearDamageTypeMult("impact", "weapon")).toBeCloseTo(1.09);
  });
});
