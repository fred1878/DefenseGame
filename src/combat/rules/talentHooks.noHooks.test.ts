import { beforeEach, describe, expect, it } from "vitest";
import {
  noteTalentCrit,
  noteTalentDeathRefused,
  noteTalentEnemyDied,
  noteTalentEnemyKilled,
  noteTalentHitIgnored,
  noteTalentNonCrit,
  noteTalentPlayerHitTaken,
  noteTalentSpellHit,
  talentApplyStunFromProc,
  setTalentHooks,
  talentAoeRadiusMult,
  talentControlCritMult,
  talentControlDurationMult,
  talentCritChanceBonusPct,
  talentCritDamageBonusPct,
  talentCritRerollPct,
  talentDamageDealtMult,
  talentDodgePlayerHit,
  talentDoubleCritBonusPct,
  talentFlatReductionBonus,
  talentFlatReductionMult,
  talentFrostShadowRiderPct,
  talentHealingReceivedMult,
  talentIgnoreEnemyCrit,
  talentIncomingDamageMult,
  talentIncomingHitDamage,
  talentLifestealBonusPct,
  talentLifestealScale,
  talentLightningKnockbackPct,
  talentMeleeDamageMult,
  talentMeleeElementalRiderPct,
  talentNegatePlayerHit,
  talentNineLivesAbsorb,
  talentNineLivesSave,
  talentPlayerWarding,
  talentRangedHitMult,
  talentRefuseLethal,
  talentSlowStrengthMult,
  talentSpellDamageMult,
  talentSpellEcho,
  talentSpellPhysicalRiderPct,
  talentStunDurationMs,
  talentWeaponDamageMult,
  talentWeaponFlatDamage,
  talentBrittleDamageTakenMult,
} from "./talentHooks";

beforeEach(() => {
  // A save with no talents learned: every hook reads its no-op default.
  setTalentHooks(null);
});

describe("talent hooks with no talents", () => {
  it("reads every default as the neutral value", () => {
    expect(talentLifestealScale(50, 100)).toBe(1);
    expect(talentSpellEcho()).toBeNull();
    expect(talentSpellDamageMult()).toBe(1);
    expect(talentLightningKnockbackPct()).toBe(0);
    expect(talentCritChanceBonusPct("e1")).toBe(0);
    expect(talentCritDamageBonusPct()).toBe(0);
    expect(talentControlDurationMult()).toBe(1);
    expect(talentControlCritMult("e1")).toBe(1);
    expect(talentCritRerollPct()).toBe(0);
    expect(talentWeaponFlatDamage(10)).toBe(0);
    expect(talentIncomingHitDamage(25, 10)).toBe(25);
    expect(talentNegatePlayerHit(10, true)).toBe(false);
    expect(talentDoubleCritBonusPct()).toBe(0);
    expect(talentDamageDealtMult("e1")).toBe(1);
    expect(talentRefuseLethal()).toBeNull();
    expect(talentPlayerWarding()).toBe(false);
    expect(talentFlatReductionMult()).toBe(1);
    expect(talentFlatReductionBonus()).toBe(0);
    expect(talentHealingReceivedMult()).toBe(1);
    expect(talentRangedHitMult()).toBe(1);
    expect(talentMeleeDamageMult()).toBe(1);
    expect(talentLifestealBonusPct()).toBe(0);
    expect(talentWeaponDamageMult()).toBe(1);
    expect(talentIgnoreEnemyCrit()).toBe(false);
    expect(talentNineLivesAbsorb(10)).toBe(false);
    expect(talentNineLivesSave()).toBe(false);
    expect(talentIncomingDamageMult()).toBe(1);
    expect(talentFrostShadowRiderPct()).toBe(0);
    expect(talentMeleeElementalRiderPct()).toBe(0);
    expect(talentSpellPhysicalRiderPct("e1")).toBe(0);
    expect(talentSlowStrengthMult()).toBe(1);
    expect(talentAoeRadiusMult()).toBe(1);
    expect(talentStunDurationMs(250)).toBe(250);
    expect(talentDodgePlayerHit()).toBe(false);
    expect(talentBrittleDamageTakenMult("e1", "fire")).toBe(1);
  });

  it("swallows the events no talent listens for", () => {
    expect(() => {
      noteTalentEnemyKilled(1000);
      noteTalentEnemyDied(1000, "e1");
      noteTalentSpellHit("e1", 10, "fire");
      noteTalentCrit("e1");
      noteTalentNonCrit("e1", {} as Parameters<typeof noteTalentNonCrit>[1]);
      noteTalentDeathRefused();
      noteTalentPlayerHitTaken();
      noteTalentHitIgnored(4, "e1");
      talentApplyStunFromProc("e1", 500, "node:long_second:0", () => undefined);
    }).not.toThrow();
  });
});
