import { afterEach, describe, expect, it } from "vitest";
import {
  noteTalentDeathRefused,
  noteTalentHitIgnored,
  setTalentHooks,
  talentFlatReductionMult,
  talentLightningKnockbackPct,
  talentRefuseLethal,
  talentSlowAoeRadiusMult,
} from "./talentHooks";

describe("talentHooks defaults", () => {
  afterEach(() => setTalentHooks(null));

  it("answers every unlearned hook without a talent", () => {
    setTalentHooks(null);
    expect(talentLightningKnockbackPct()).toBe(0);
    expect(talentRefuseLethal()).toBeNull();
    expect(talentFlatReductionMult()).toBe(1);
    expect(talentSlowAoeRadiusMult()).toBe(1);
    expect(() => {
      noteTalentDeathRefused();
      noteTalentHitIgnored(4, "enemy-1");
      noteTalentHitIgnored(4);
    }).not.toThrow();
  });
});
