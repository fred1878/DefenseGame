import { beforeEach, describe, expect, it } from "vitest";
import {
  noteTalentEnemyKilled,
  noteTalentPlayerHitTaken,
  noteTalentWeaponHitTalent,
  setTalentHooks,
  talentAoeRadiusMult,
  talentFlatReductionBonus,
  talentFrostShadowRiderPct,
  talentIncomingDamageMult,
  talentLifestealScale,
  talentMeleeDamageMult,
  talentRangedHitMult,
  talentSlowStrengthMult,
  talentSpellEcho,
  talentStunDurationMs,
} from "./talentHooks";

beforeEach(() => {
  // A save with no talents learned: every hook reads its no-op default.
  setTalentHooks(null);
});

describe("talent hooks with no talents", () => {
  it("reads every default as the neutral value", () => {
    expect(talentLifestealScale(50, 100)).toBe(1);
    expect(talentSpellEcho()).toBeNull();
    expect(talentFlatReductionBonus()).toBe(0);
    expect(talentMeleeDamageMult()).toBe(1);
    expect(talentRangedHitMult()).toBe(1);
    expect(talentIncomingDamageMult()).toBe(1);
    expect(talentFrostShadowRiderPct()).toBe(0);
    expect(talentSlowStrengthMult()).toBe(1);
    expect(talentAoeRadiusMult()).toBe(1);
    expect(talentStunDurationMs(250)).toBe(250);
  });

  it("swallows the events no talent listens for", () => {
    expect(() => noteTalentEnemyKilled(1000)).not.toThrow();
    expect(() => noteTalentPlayerHitTaken()).not.toThrow();
    expect(() => noteTalentWeaponHitTalent("e1")).not.toThrow();
  });
});
