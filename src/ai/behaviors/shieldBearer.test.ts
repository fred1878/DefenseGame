import { describe, expect, it } from "vitest";
import { tickShieldBlockCooldown } from "./shieldBearer";

describe("tickShieldBlockCooldown", () => {
  it("counts a cooldown down and stops at zero", () => {
    const extra = { shieldBlockCooldownMs: 500 };
    expect(tickShieldBlockCooldown(extra, 200)).toBe(300);
    expect(tickShieldBlockCooldown(extra, 400)).toBe(0);
    expect(tickShieldBlockCooldown(extra, 100)).toBe(0);
  });

  it("leaves a ready screen ready", () => {
    const extra = { shieldBlockCooldownMs: 0 };
    expect(tickShieldBlockCooldown(extra, 100)).toBe(0);
  });
});
