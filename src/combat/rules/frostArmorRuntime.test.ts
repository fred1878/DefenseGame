import { describe, expect, it, vi } from "vitest";
import {
  frostArmorHudCharges,
  frostArmorHudRemainingMs,
  frostArmorMitigateMelee,
  pullFrostArmorRunFields,
  resetFrostArmorRuntime,
  setFrostArmorClock,
  setFrostArmorShatterHandler,
  syncFrostArmorFromRun,
  tickFrostArmorExpiry,
} from "./frostArmorRuntime";

describe("frostArmorRuntime", () => {
  it("absorbs melee damage after aegis order and shatters on the last charge", () => {
    resetFrostArmorRuntime();
    setFrostArmorClock(1000);
    syncFrostArmorFromRun({
      endsAt: 20_000,
      chargesLeft: 2,
      absorbPerCharge: 30,
    });
    const shatter = vi.fn();
    setFrostArmorShatterHandler(shatter);
    expect(frostArmorMitigateMelee(50)).toBe(20);
    expect(frostArmorMitigateMelee(25)).toBe(0);
    expect(shatter).toHaveBeenCalledTimes(1);
    expect(frostArmorMitigateMelee(10)).toBe(10);
  });

  it("ignores hits when the timer expired", () => {
    resetFrostArmorRuntime();
    setFrostArmorClock(30_000);
    syncFrostArmorFromRun({
      endsAt: 10_000,
      chargesLeft: 3,
      absorbPerCharge: 12,
    });
    expect(frostArmorMitigateMelee(40)).toBe(40);
  });

  it("pulls runtime fields into the defense run and tracks hud helpers", () => {
    resetFrostArmorRuntime();
    setFrostArmorClock(4000);
    syncFrostArmorFromRun({
      endsAt: 9000,
      chargesLeft: 3,
      absorbPerCharge: 8,
    });
    const run = {
      frostArmorEndsAt: 0,
      frostArmorChargesLeft: 0,
      frostArmorAbsorbPerCharge: 0,
    };
    pullFrostArmorRunFields(run);
    expect(run.frostArmorChargesLeft).toBe(3);
    expect(frostArmorHudCharges()).toBe(3);
    expect(frostArmorHudRemainingMs()).toBe(5000);
    expect(tickFrostArmorExpiry(8999)).toBe(false);
    expect(tickFrostArmorExpiry(9000)).toBe(true);
  });
});
