import { afterEach, describe, expect, it } from "vitest";
import {
  noteTalentDeathRefused,
  noteTalentEnemyDied,
  noteTalentEnemyKilled,
  noteTalentHitIgnored,
  talentApplyStunFromProc,
  setTalentHooks,
  talentAoeRadiusMult,
  talentFlatReductionBonus,
  talentFlatReductionMult,
  talentFrostShadowRiderPct,
  talentIncomingDamageMult,
  talentLifestealScale,
  talentLightningKnockbackPct,
  talentNineLivesSave,
  talentRangedHitMult,
  talentRefuseLethal,
  talentSpellDamageMult,
  talentSpellEcho,
} from "./talentHooks";

describe("talentHooks defaults", () => {
  afterEach(() => setTalentHooks(null));

  it("answers every unlearned hook without a talent", () => {
    setTalentHooks(null);
    expect(talentLightningKnockbackPct()).toBe(0);
    expect(talentRefuseLethal()).toBeNull();
    expect(talentFlatReductionMult()).toBe(1);
    expect(talentAoeRadiusMult()).toBe(1);
    expect(talentLifestealScale(50, 100)).toBe(1);
    expect(talentSpellEcho()).toBeNull();
    expect(talentSpellDamageMult()).toBe(1);
    expect(talentFlatReductionBonus()).toBe(0);
    expect(talentRangedHitMult()).toBe(1);
    expect(talentNineLivesSave()).toBe(false);
    expect(talentIncomingDamageMult()).toBe(1);
    expect(talentFrostShadowRiderPct()).toBe(0);
    expect(() => {
      noteTalentDeathRefused();
      noteTalentEnemyKilled(0);
      noteTalentEnemyDied(0, "enemy-1");
      noteTalentHitIgnored(4, "enemy-1");
      noteTalentHitIgnored(4);
      talentApplyStunFromProc(
        "enemy-1",
        500,
        "node:long_second:0",
        () => undefined,
      );
    }).not.toThrow();
  });
});
