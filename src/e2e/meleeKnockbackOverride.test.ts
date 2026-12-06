import { describe, expect, it, vi } from "vitest";
import {
  meleeKnockbackWuForFrame,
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
});
