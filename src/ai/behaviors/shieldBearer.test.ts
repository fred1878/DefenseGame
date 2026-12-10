import { describe, expect, it, vi } from "vitest";
import type { EnemyBehaviorContext } from "./types";
import { shieldBearerBehavior, tickShieldBlockCooldown } from "./shieldBearer";

// The escort's own movement is the ward's, tested in ward.test.ts: this file
// only owns the block cooldown and the wiring to that behaviour.
vi.mock("./ward", () => ({
  wardBehavior: vi.fn(() => ({ targetKind: "player" })),
}));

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

  it("ticks the block cooldown and runs the ward escort", () => {
    const extra = { shieldBlockCooldownMs: 300 };
    const ctx = {
      enemy: { behaviorExtra: extra },
      deltaMs: 100,
    } as unknown as EnemyBehaviorContext;

    const result = shieldBearerBehavior(ctx);

    expect(extra.shieldBlockCooldownMs).toBe(200);
    expect(result).toEqual({ targetKind: "player" });
  });
});
