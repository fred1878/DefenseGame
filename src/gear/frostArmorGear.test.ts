import { describe, expect, it } from "vitest";
import { GearMechanicsRuntime } from "./gearMechanics";
import {
  readFrostArmorSnapshot,
  resetFrostArmorRuntime,
  setFrostArmorClock,
  syncFrostArmorFromRun,
} from "../combat/rules/frostArmorRuntime";

describe("frost armor with aegis", () => {
  it("does not spend a shell charge when aegis blocks the swing", () => {
    resetFrostArmorRuntime();
    setFrostArmorClock(1000);
    syncFrostArmorFromRun({
      endsAt: 20_000,
      chargesLeft: 3,
      absorbPerCharge: 25,
    });
    const rt = new GearMechanicsRuntime();
    rt.configure([{ kind: "aegis", cooldownMs: 5000 }], null);
    const outcome = rt.playerHit(1000);
    expect(outcome.blocked).toBe(true);
    // Gear returns before shell mitigation when blocked (see gearRuntime player hit).
    expect(readFrostArmorSnapshot().chargesLeft).toBe(3);
  });
});
