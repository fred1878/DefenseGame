import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  noteTalentCrit,
  noteTalentHitIgnored,
  noteTalentNonCrit,
  noteTalentWeaponHitTalent,
  talentCritChanceBonusPct,
  talentCritDamageBonusPct,
  talentDamageDealtMult,
  talentDodgePlayerHit,
  talentLightningKnockbackPct,
  talentSpellDamageMult,
  talentStunDurationMs,
} from "../combat/rules/talentHooks";
import { emptyAbilities, type TalentAbilities } from "./talentLogic";
import {
  noteTalentMovement,
  resetTalentCombat,
  setTalentAbilities,
  setTalentSceneHooks,
  type TalentControlStatus,
  type TalentSceneHooks,
} from "./talentCombat";

function install(patch: Partial<TalentAbilities>): void {
  setTalentAbilities({ ...emptyAbilities(), ...patch });
}

const FREE: TalentControlStatus = {
  rooted: false,
  stunned: false,
  slowed: false,
};

function hooks(status: Record<string, Partial<TalentControlStatus>> = {}) {
  const calls = {
    keg: [] as string[],
    burn: [] as Array<[string, number]>,
    reflect: [] as Array<[string, number, number]>,
    line: [] as Array<[string, number, number, number]>,
  };
  const h: TalentSceneHooks = {
    controlStatus: (id) => ({ ...FREE, ...status[id] }),
    spawnKeg: (id) => calls.keg.push(id),
    applyBurn: (id, dps) => calls.burn.push([id, dps]),
    reflectHit: (id, amount, stunMs) =>
      calls.reflect.push([id, amount, stunMs]),
    stunLine: (id, stunMs, w, l) => calls.line.push([id, stunMs, w, l]),
    coinFlip: () => undefined,
  };
  setTalentSceneHooks(h);
  return calls;
}

beforeEach(() => {
  resetTalentCombat();
  setTalentAbilities(emptyAbilities());
  setTalentSceneHooks(null);
});

afterEach(() => {
  vi.restoreAllMocks();
  setTalentSceneHooks(null);
});

describe("stillness", () => {
  const stillness = {
    rampMs: 2000,
    maxSpellDamagePct: 20,
    lightningKnockbackPct: 40,
  };

  it("does nothing without the talent", () => {
    noteTalentMovement(1000, false);
    noteTalentMovement(5000, false);
    expect(talentSpellDamageMult()).toBe(1);
    expect(talentLightningKnockbackPct()).toBe(0);
  });

  it("ramps spell damage and knockback while standing still", () => {
    install({ stillness });
    // Nothing until the scene has reported a clock.
    expect(talentSpellDamageMult()).toBe(1);
    noteTalentMovement(1000, false);
    expect(talentSpellDamageMult()).toBe(1);
    noteTalentMovement(2000, false);
    expect(talentSpellDamageMult()).toBeCloseTo(1.1);
    expect(talentLightningKnockbackPct()).toBeCloseTo(20);
    noteTalentMovement(9000, false);
    expect(talentSpellDamageMult()).toBeCloseTo(1.2);
    expect(talentLightningKnockbackPct()).toBeCloseTo(40);
  });

  it("restarts the ramp when the player moves", () => {
    install({ stillness });
    noteTalentMovement(1000, false);
    noteTalentMovement(4000, false);
    noteTalentMovement(4100, true);
    expect(talentSpellDamageMult()).toBe(1);
  });

  it("ignores a zero-length ramp", () => {
    install({ stillness: { ...stillness, rampMs: 0 } });
    noteTalentMovement(1000, false);
    noteTalentMovement(5000, false);
    expect(talentSpellDamageMult()).toBe(1);
  });
});

describe("combustion and crit hooks", () => {
  it("builds crit chance and damage on non-crits and resets on a crit", () => {
    install({ combustion: { critChancePct: 2, critDamagePct: 5 } });
    noteTalentNonCrit();
    noteTalentNonCrit();
    noteTalentNonCrit();
    expect(talentCritChanceBonusPct("e1")).toBe(6);
    expect(talentCritDamageBonusPct()).toBe(15);
    noteTalentCrit("e1", "melee");
    expect(talentCritChanceBonusPct("e1")).toBe(0);
    expect(talentCritDamageBonusPct()).toBe(0);
  });

  it("has no crit bonus without the talents", () => {
    noteTalentNonCrit();
    expect(talentCritChanceBonusPct("e1")).toBe(0);
    expect(talentCritDamageBonusPct()).toBe(0);
  });

  it("adds crit chance only against rooted or stunned enemies", () => {
    install({ critVsControlPct: 10 });
    // No scene hooks yet: nothing is controlled.
    expect(talentCritChanceBonusPct("rooted")).toBe(0);
    hooks({
      rooted: { rooted: true },
      stunned: { stunned: true },
      slowed: { slowed: true },
    });
    expect(talentCritChanceBonusPct("rooted")).toBe(10);
    expect(talentCritChanceBonusPct("stunned")).toBe(10);
    expect(talentCritChanceBonusPct("slowed")).toBe(0);
    expect(talentCritChanceBonusPct("free")).toBe(0);
  });

  it("drops a powder keg on any crit", () => {
    install({ powderKeg: { damage: 30, fuseMs: 1500, radiusWu: 60 } });
    const calls = hooks();
    noteTalentCrit("e1", "melee");
    noteTalentCrit("e2");
    expect(calls.keg).toEqual(["e1", "e2"]);
    expect(calls.burn).toEqual([]);
  });

  it("burns only on spell crits", () => {
    install({ spellCritBurn: { dps: 4 } });
    const calls = hooks();
    for (const source of ["melee", "ranged", "proc", "thorns", undefined]) {
      noteTalentCrit("e1", source);
    }
    expect(calls.burn).toEqual([]);
    noteTalentCrit("e2", "fireball");
    expect(calls.burn).toEqual([["e2", 4]]);
    expect(calls.keg).toEqual([]);
  });

  it("crits safely with no scene hooks installed", () => {
    install({
      powderKeg: { damage: 30, fuseMs: 1500, radiusWu: 60 },
      spellCritBurn: { dps: 4 },
    });
    expect(() => noteTalentCrit("e1", "fireball")).not.toThrow();
  });
});

describe("damage against controlled enemies", () => {
  it("multiplies damage on rooted, stunned or slowed targets only", () => {
    install({ damageVsControlPct: 25 });
    expect(talentDamageDealtMult("slowed")).toBe(1);
    hooks({ slowed: { slowed: true }, stunned: { stunned: true } });
    expect(talentDamageDealtMult("slowed")).toBeCloseTo(1.25);
    expect(talentDamageDealtMult("stunned")).toBeCloseTo(1.25);
    expect(talentDamageDealtMult("free")).toBe(1);
  });

  it("is flat without the talent", () => {
    hooks({ slowed: { slowed: true } });
    expect(talentDamageDealtMult("slowed")).toBe(1);
  });
});

describe("Kairos rolls", () => {
  it("doubles a stun only when the roll lands", () => {
    install({ stunDouble: { chancePct: 30, multiplier: 2 } });
    vi.spyOn(Math, "random").mockReturnValue(0.1);
    expect(talentStunDurationMs(500)).toBe(1000);
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    expect(talentStunDurationMs(500)).toBe(500);
  });

  it("never doubles at zero chance or without the talent", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    expect(talentStunDurationMs(500)).toBe(500);
    install({ stunDouble: { chancePct: 0, multiplier: 2 } });
    expect(talentStunDurationMs(500)).toBe(500);
  });

  it("dodges a hit on a landed roll", () => {
    expect(talentDodgePlayerHit()).toBe(false);
    install({ dodge: { chancePct: 20 } });
    vi.spyOn(Math, "random").mockReturnValue(0.1);
    expect(talentDodgePlayerHit()).toBe(true);
    vi.spyOn(Math, "random").mockReturnValue(0.3);
    expect(talentDodgePlayerHit()).toBe(false);
    install({ dodge: { chancePct: 0 } });
    vi.spyOn(Math, "random").mockReturnValue(0);
    expect(talentDodgePlayerHit()).toBe(false);
  });

  it("throws an ignored hit back at a known attacker", () => {
    const calls = hooks();
    noteTalentHitIgnored(12, "e1");
    expect(calls.reflect).toEqual([]);
    install({ reflectIgnoredHit: { stunMs: 400 } });
    noteTalentHitIgnored(12);
    expect(calls.reflect).toEqual([]);
    noteTalentHitIgnored(12, "e1");
    expect(calls.reflect).toEqual([["e1", 12, 400]]);
  });

  it("stuns a line behind the target on a landed roll", () => {
    const calls = hooks();
    noteTalentWeaponHitTalent("e1");
    install({
      lineStun: { chancePct: 25, stunMs: 600, widthWu: 20, lengthWu: 80 },
    });
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    noteTalentWeaponHitTalent("e1");
    expect(calls.line).toEqual([]);
    vi.spyOn(Math, "random").mockReturnValue(0.1);
    noteTalentWeaponHitTalent("e2");
    expect(calls.line).toEqual([["e2", 600, 20, 80]]);
  });
});
