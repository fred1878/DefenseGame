import { describe, expect, it } from "vitest";
import { setTuning } from "../../tuning/gameTuning";
import { shadowformBuffEntry } from "./shadowformBuffHud";

describe("shadowformBuffEntry", () => {
  it("returns null when Shadowform has expired", () => {
    expect(shadowformBuffEntry(5000, 1000, 5000)).toBeNull();
  });

  it("writes a fractional multiplier and falls back without a start stamp", () => {
    setTuning("shadowform", {
      moveSpeedMult: 1.2345,
      damageTakenMult: 0.6,
      aggroRadiusMult: 0.5,
    });
    const entry = shadowformBuffEntry(10_000, 0, 4200);
    expect(entry?.detail).toContain("Speed ×1.23");
    expect(entry?.durationMs).toBe(5800);
    // A whole multiplier prints without decimals.
    setTuning("shadowform", {
      moveSpeedMult: 2,
      damageTakenMult: 0.6,
      aggroRadiusMult: 0.5,
    });
    expect(shadowformBuffEntry(10_000, 0, 4200)?.detail).toContain("Speed ×2,");
  });

  it("reports remaining time and the spell icon while active", () => {
    setTuning("shadowform", {
      moveSpeedMult: 1.7,
      damageTakenMult: 0.6,
      aggroRadiusMult: 0.5,
    });
    const entry = shadowformBuffEntry(10_000, 3000, 4200);
    expect(entry?.id).toBe("shadowform");
    expect(entry?.label).toBe("Shadowform");
    expect(entry?.icon).toEqual({
      sheet: "spell",
      key: "spell_icon_shadowform",
    });
    expect(entry?.remainingMs).toBe(5800);
    expect(entry?.durationMs).toBe(7000);
    expect(entry?.pulse).toBe(true);
    expect(entry?.detail).toContain("Speed ×1.7");
  });
});
