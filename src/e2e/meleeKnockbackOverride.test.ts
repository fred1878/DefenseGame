import { describe, expect, it, vi } from "vitest";
import {
  getE2EMeleeKnockbackHitStats,
  meleeKnockbackWuForFrame,
  recordE2EMeleeKnockbackHit,
  resetE2EMeleeKnockbackHitStats,
  setE2EMeleeKnockbackWu,
} from "./meleeKnockbackOverride";

function mockRegistry() {
  const map = new Map<string, unknown>();
  return {
    get: (key: string) => map.get(key),
    set: (key: string, value: unknown) => {
      map.set(key, value);
    },
    remove: (key: string) => {
      map.delete(key);
    },
  };
}

describe("meleeKnockbackOverride", () => {
  it("uses tuned knockback unless an E2E override is set", () => {
    const registry = mockRegistry();
    vi.stubEnv("VITE_E2E", "true");
    expect(meleeKnockbackWuForFrame(registry as never, 250)).toBe(250);
    setE2EMeleeKnockbackWu(registry as never, 0);
    expect(meleeKnockbackWuForFrame(registry as never, 250)).toBe(0);
    setE2EMeleeKnockbackWu(registry as never, null);
    expect(meleeKnockbackWuForFrame(registry as never, 180)).toBe(180);
    vi.unstubAllEnvs();
  });

  it("records melee hit knockback strengths for harness verification", () => {
    const registry = mockRegistry();
    vi.stubEnv("VITE_E2E", "true");
    resetE2EMeleeKnockbackHitStats(registry as never);
    recordE2EMeleeKnockbackHit(registry as never, 120);
    recordE2EMeleeKnockbackHit(registry as never, 80);
    expect(getE2EMeleeKnockbackHitStats(registry as never)).toEqual({
      hitCount: 2,
      maxStrengthPx: 120,
      lastStrengthPx: 80,
    });
    vi.unstubAllEnvs();
  });
});
