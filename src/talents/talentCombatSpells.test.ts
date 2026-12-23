import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  noteTalentCrit,
  noteTalentEnemyDied,
  noteTalentHitIgnored,
  noteTalentNonCrit,
  noteSpellDirectHitProcs,
  noteTalentSpellHit,
  talentApplyStunFromProc,
  talentControlCritMult,
  talentCritChanceBonusPct,
  talentCritDamageBonusPct,
  talentDamageDealtMult,
  talentDodgePlayerHit,
  talentIncomingHitDamage,
  talentLightningKnockbackPct,
  talentSpellDamageMult,
  talentStunDurationMs,
} from "../combat/rules/talentHooks";
import {
  applyDamage,
  playerReflectHit,
  playerSpellHit,
  playerTalentHit,
  type Damageable,
} from "../combat/rules/DamageSystem";
import { applyEffectivePlayerTuning, basePlayerTuning } from "../config/player";
import { emptyAbilities, type TalentAbilities } from "./talentAbilities";
import {
  drainTalentHudEvents,
  noteTalentMovement,
  noteTalentShadowform,
  noteTalentSpellCast,
  resetTalentCombat,
  setTalentAbilities,
  setTalentSceneHooks,
  stillnessRamp,
  talentBuffViews,
  type TalentControlStatus,
  type TalentSceneHooks,
} from "./talentCombat";

function install(patch: Partial<TalentAbilities>): void {
  setTalentAbilities({ ...emptyAbilities(), ...patch });
}

type BurnShape = {
  burnPct: number;
  burnMs: number;
  explodePct: number;
  radiusWu: number;
};

const FREE: TalentControlStatus = {
  rooted: false,
  stunned: false,
  slowed: false,
};

function hooks(status: Record<string, Partial<TalentControlStatus>> = {}) {
  const calls = {
    keg: [] as string[],
    burn: [] as Array<[string, number, number]>,
    reflect: [] as Array<[string, number, number]>,
    line: [] as Array<[string, number, number, number]>,
    spellBurn: [] as Array<[string, number, number]>,
    detonate: [] as Array<[string, number, number]>,
    brittle: [] as Array<[string, number, number]>,
  };
  const h: TalentSceneHooks = {
    controlStatus: (id) => ({ ...FREE, ...status[id] }),
    spawnKeg: (id) => calls.keg.push(id),
    applyBurn: (id, dps, ms) => calls.burn.push([id, dps, ms]),
    applyBleed: () => undefined,
    isBurning: () => false,
    inMeleeRange: () => false,
    reflectHit: (id, amount, stunMs) =>
      calls.reflect.push([id, amount, stunMs]),
    stunLine: (id, stunMs, w, l) => calls.line.push([id, stunMs, w, l]),
    coinFlip: () => undefined,
    applySpellBurn: (id, total, ms) => calls.spellBurn.push([id, total, ms]),
    detonateBurn: (id, damage, radiusWu) =>
      calls.detonate.push([id, damage, radiusWu]),
    applyBrittle: (id, pct, ms) => calls.brittle.push([id, pct, ms]),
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

  it("feeds the aura and the buff strip from the same ramp", () => {
    expect(stillnessRamp()).toBe(0);
    install({ stillness });
    noteTalentMovement(1000, false);
    expect(stillnessRamp()).toBe(0);
    expect(talentBuffViews().map((v) => v.id)).not.toContain("staticCharge");
    noteTalentMovement(2000, false);
    expect(stillnessRamp()).toBeCloseTo(0.5);
    const view = talentBuffViews().find((v) => v.id === "staticCharge");
    expect(view).toMatchObject({
      label: "Static Charge",
      stacks: 50,
      stacksMax: 100,
    });
    expect(view?.icon).toEqual({ sheet: "talent", name: "static" });
    // A push drops the charge, and its tile with it.
    noteTalentMovement(2100, true);
    expect(stillnessRamp()).toBe(0);
    expect(talentBuffViews().map((v) => v.id)).not.toContain("staticCharge");
  });

  it("ignores a zero-length ramp", () => {
    install({ stillness: { ...stillness, rampMs: 0 } });
    noteTalentMovement(1000, false);
    noteTalentMovement(5000, false);
    expect(talentSpellDamageMult()).toBe(1);
  });

  it("plays its burst on the cast that a full charge pays for", () => {
    drainTalentHudEvents();
    install({ stillness });
    noteTalentMovement(1000, false);
    // Halfway up the ramp a cast still gets a bonus, but no payoff burst.
    noteTalentMovement(2000, false);
    noteTalentSpellCast();
    expect(drainTalentHudEvents()).toEqual([]);
    // Full: the cast is the moment the charge pays off.
    noteTalentMovement(3500, false);
    noteTalentSpellCast();
    expect(drainTalentHudEvents()).toEqual([{ kind: "staticSurge" }]);
    // The ramp is not spent, so the aura and the tile stay full.
    expect(stillnessRamp()).toBe(1);
  });
});

describe("deathless shadowform", () => {
  const deathless = {
    durationMs: 50000,
    shadowDamagePct: 100,
    boltPowerPct: 100,
    moveSpeedPct: 8,
  };

  it("applies its shadow bonus only while Shadowform is up and not to other spells", () => {
    install({ deathlessShadowform: deathless });
    noteTalentShadowform(false);
    expect(talentSpellDamageMult({ damageType: "fire" })).toBe(1);
    noteTalentShadowform(true);
    expect(talentSpellDamageMult({ damageType: "fire" })).toBe(1);
    expect(talentSpellDamageMult({ damageType: "shadow" })).toBeCloseTo(2);
    noteTalentShadowform(false);
    expect(talentSpellDamageMult({ damageType: "shadow" })).toBe(1);
  });

  it("does nothing without the node", () => {
    noteTalentShadowform(true);
    expect(talentSpellDamageMult({ damageType: "shadow" })).toBe(1);
  });
});

const NON_CRIT_WEAPON = {
  amount: 10,
  type: "impact" as const,
  cause: "weapon" as const,
  delivery: "melee" as const,
  origin: "player" as const,
};
const NON_CRIT_SPELL = playerSpellHit(10, "fire", "blast");

describe("combustion and crit hooks", () => {
  it("shows banked Combustion stacks in the HUD and clears them on a spell crit", () => {
    install({ combustion: { critChancePct: 2, critDamagePct: 5 } });
    noteTalentNonCrit("e1", NON_CRIT_SPELL);
    noteTalentNonCrit("e1", NON_CRIT_SPELL);
    expect(
      talentBuffViews().find((view) => view.id === "combustion"),
    ).toMatchObject({ label: "Combustion", stacks: 2 });
    noteTalentCrit("e1", "spell");
    expect(talentBuffViews().some((view) => view.id === "combustion")).toBe(
      false,
    );
  });

  it("builds spell crit chance and damage on spell non-crits and resets on a spell crit", () => {
    install({ combustion: { critChancePct: 2, critDamagePct: 5 } });
    noteTalentNonCrit("e1", NON_CRIT_SPELL);
    noteTalentNonCrit("e1", NON_CRIT_SPELL);
    noteTalentNonCrit("e1", NON_CRIT_SPELL);
    expect(talentCritChanceBonusPct("e1", NON_CRIT_SPELL)).toBe(6);
    expect(talentCritDamageBonusPct("spell")).toBe(15);
    noteTalentCrit("e1", "weapon");
    expect(talentCritChanceBonusPct("e1", NON_CRIT_SPELL)).toBe(6);
    noteTalentCrit("e1", "spell");
    expect(talentCritChanceBonusPct("e1", NON_CRIT_SPELL)).toBe(0);
    expect(talentCritDamageBonusPct("spell")).toBe(0);
  });

  it("ignores weapon non-crits", () => {
    install({ combustion: { critChancePct: 2, critDamagePct: 5 } });
    noteTalentNonCrit("e1", NON_CRIT_WEAPON);
    expect(talentCritChanceBonusPct("e1", NON_CRIT_SPELL)).toBe(0);
  });

  it("has no crit bonus without the talents", () => {
    noteTalentNonCrit("e1", NON_CRIT_SPELL);
    expect(talentCritChanceBonusPct("e1", NON_CRIT_SPELL)).toBe(0);
    expect(talentCritDamageBonusPct("spell")).toBe(0);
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

  it("drops a powder keg on a spell crit only", () => {
    install({ powderKeg: { damage: 20, fuseMs: 1500, radiusWu: 60 } });
    const calls = hooks();
    noteTalentCrit("e1", "weapon");
    noteTalentCrit("e2");
    expect(calls.keg).toEqual([]);
    noteTalentCrit("e3", "spell");
    expect(calls.keg).toEqual(["e3"]);
    expect(calls.burn).toEqual([]);
  });

  it("burns only on spell crits, as a share of the hit per second", () => {
    install({ spellCritBurn: { pctPerSec: 20 } });
    const calls = hooks();
    for (const cause of [
      "weapon",
      "proc",
      "talent",
      "thorns",
      "reflect",
      "structure",
      undefined,
    ] as const) {
      noteTalentCrit("e1", cause, 10, 50, 100);
    }
    expect(calls.burn).toEqual([]);
    noteTalentCrit("e2", "spell", 10, 50, 100);
    expect(calls.burn).toEqual([["e2", 20, Number.POSITIVE_INFINITY]]);
    expect(calls.keg).toEqual([]);
  });

  it("crits safely with no scene hooks installed", () => {
    install({
      powderKeg: { damage: 20, fuseMs: 1500, radiusWu: 60 },
      spellCritBurn: { pctPerSec: 20 },
    });
    expect(() => noteTalentCrit("e1", "spell", 10, 50, 100)).not.toThrow();
  });

  it("ignites on a spell crit only, never a talent or reflect crit", () => {
    install({ spellCritBurn: { pctPerSec: 20 } });
    const calls = hooks();
    const enemy = (id: string): Damageable => ({
      id,
      hp: 100,
      maxHp: 100,
      alive: true,
      team: "enemy",
    });
    // Every hit carries the same spell id; only the cause may ignite.
    const opts = { sourceId: "frost_bolt" };
    applyEffectivePlayerTuning({ ...basePlayerTuning(), critChancePct: 100 });
    try {
      applyDamage(enemy("spell"), playerSpellHit(10, "frost", "instant", opts));
      applyDamage(
        enemy("talent"),
        playerTalentHit(10, "frost", "instant", opts),
      );
      applyDamage(enemy("reflect"), playerReflectHit(10, "frost", opts));
    } finally {
      applyEffectivePlayerTuning(basePlayerTuning());
    }
    // A 10-damage spell crit at +50% crit damage deals 15; 20% of it is 3 a second.
    expect(calls.burn).toEqual([["spell", 3, Number.POSITIVE_INFINITY]]);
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

  it("stuns a line behind the target when a Long Second proc spreads", () => {
    const calls = hooks();
    install({
      lineStun: { chancePct: 25, widthWu: 20, lengthWu: 80 },
    });
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    talentApplyStunFromProc("e1", 1200, "node:long_second:0", () => undefined);
    expect(calls.line).toEqual([]);
    vi.spyOn(Math, "random").mockReturnValue(0.1);
    talentApplyStunFromProc("e2", 1200, "node:long_second:0", () => undefined);
    expect(calls.line).toEqual([["e2", 1200, 20, 80]]);
  });

  it("forwards spell-direct procs to the scene", () => {
    const applySpellDirectHitProcs = vi.fn();
    hooks();
    setTalentSceneHooks({
      controlStatus: () => FREE,
      spawnKeg: () => undefined,
      applyBurn: () => undefined,
      applyBleed: () => undefined,
      isBurning: () => false,
      inMeleeRange: () => false,
      reflectHit: () => undefined,
      stunLine: () => undefined,
      coinFlip: () => undefined,
      applySpellDirectHitProcs,
    });
    setTalentAbilities(emptyAbilities());
    noteSpellDirectHitProcs("e3");
    expect(applySpellDirectHitProcs).toHaveBeenCalledWith("e3");
  });

  it("leaves a control's own crit roll alone at zero crit chance", () => {
    install({ controlCrit: true });
    applyEffectivePlayerTuning({ ...basePlayerTuning(), critChancePct: 0 });
    try {
      expect(talentControlCritMult("e1")).toBe(1);
    } finally {
      applyEffectivePlayerTuning(basePlayerTuning());
    }
  });

  it("stretches a control by the crit damage when its own roll crits", () => {
    install({ controlCrit: true });
    applyEffectivePlayerTuning({
      ...basePlayerTuning(),
      critChancePct: 50,
      critDamagePct: 100,
    });
    vi.spyOn(Math, "random").mockReturnValue(0);
    try {
      // The roll lands, so the control lasts twice as long.
      expect(talentControlCritMult("e1")).toBeCloseTo(2);
    } finally {
      applyEffectivePlayerTuning(basePlayerTuning());
    }
  });
});

describe("Burning Effigy", () => {
  const burn = (patch: Partial<BurnShape> = {}): BurnShape => ({
    burnPct: 20,
    burnMs: 1000,
    explodePct: 50,
    radiusWu: 30,
    ...patch,
  });

  it("applies brittle on a frost spell hit when learned", () => {
    install({ frostBrittle: { pct: 10, ms: 3000 } });
    const calls = hooks();
    noteTalentSpellHit("e1", 8, "frost");
    expect(calls.brittle).toEqual([["e1", 10, 3000]]);
    noteTalentSpellHit("e1", 8, "fire");
    expect(calls.brittle).toHaveLength(1);
    install({ frostBrittle: { pct: 10, ms: 3000 } });
    noteTalentSpellHit("e2", 0, "frost");
    expect(calls.brittle).toHaveLength(1);
  });

  it("lights no burn for a spell outside fire and shadow", () => {
    install({ elementSpellBurn: burn() });
    const calls = hooks();
    noteTalentSpellHit("e1", 10, "impact");
    noteTalentEnemyDied(100, "e1");
    expect(calls.spellBurn).toEqual([]);
    expect(calls.detonate).toEqual([]);
  });

  it("lights no burn when the damage share is zero", () => {
    install({ elementSpellBurn: burn({ burnPct: 0 }) });
    const calls = hooks();
    noteTalentSpellHit("e1", 10, "fire");
    noteTalentEnemyDied(100, "e1");
    expect(calls.spellBurn).toEqual([]);
    expect(calls.detonate).toEqual([]);
  });

  it("detonates a live burn once for a share of the hit that lit it", () => {
    install({ elementSpellBurn: burn() });
    const calls = hooks();
    noteTalentMovement(0, false);
    noteTalentSpellHit("e1", 10, "shadow");
    expect(calls.spellBurn).toEqual([["e1", 2, 1000]]);
    noteTalentEnemyDied(100, "e1");
    expect(calls.detonate).toEqual([["e1", 5, 30]]);
    // The window pays once, so a second death adds no blast.
    noteTalentEnemyDied(200, "e1");
    expect(calls.detonate).toHaveLength(1);
  });

  it("does not detonate a burn with no blast share", () => {
    install({ elementSpellBurn: burn({ explodePct: 0 }) });
    const calls = hooks();
    noteTalentSpellHit("e1", 10, "fire");
    noteTalentEnemyDied(100, "e1");
    expect(calls.spellBurn).toEqual([["e1", 2, 1000]]);
    expect(calls.detonate).toEqual([]);
  });

  it("does not detonate a burn that has lapsed", () => {
    install({ elementSpellBurn: burn({ burnMs: 500 }) });
    const calls = hooks();
    noteTalentMovement(0, false);
    noteTalentSpellHit("e1", 10, "fire");
    noteTalentEnemyDied(1000, "e1");
    expect(calls.detonate).toEqual([]);
  });
});

describe("crit luck rows", () => {
  it("adds Lucky 7's bonus on its crit cadence", () => {
    install({ luckySeven: { every: 1, pct: 7 } });
    expect(talentCritDamageBonusPct()).toBeCloseTo(7);
    install({ luckySeven: { every: 2, pct: 7 } });
    expect(talentCritDamageBonusPct()).toBe(0);
  });

  it("halves a hit taken when Fate's Favour's crit roll lands", () => {
    install({ fateRoll: { wardMs: 500 } });
    vi.spyOn(Math, "random").mockReturnValue(0);
    expect(talentIncomingHitDamage(100, 100)).toBe(50);
    // With no crit chance the roll cannot land.
    expect(talentIncomingHitDamage(100, 0)).toBe(100);
  });
});
