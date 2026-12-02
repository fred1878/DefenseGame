import { describe, expect, it } from "vitest";
import { E2E_WALL_HP_OVERRIDE_KEY, e2eWallHpOverride } from "./wallHpOverride";

const registryOf = (entries: Record<string, unknown>) => ({
  get: (key: string) => entries[key],
});

describe("e2eWallHpOverride", () => {
  it("reads a numeric override as whole world HP", () => {
    const registry = registryOf({ [E2E_WALL_HP_OVERRIDE_KEY]: 4_000 });
    expect(e2eWallHpOverride(registry)).toBe(4_000);
    const fractional = registryOf({ [E2E_WALL_HP_OVERRIDE_KEY]: 2_500.7 });
    expect(e2eWallHpOverride(fractional)).toBe(2_500);
    const zero = registryOf({ [E2E_WALL_HP_OVERRIDE_KEY]: 0 });
    expect(e2eWallHpOverride(zero)).toBe(0);
  });

  it("clamps a negative override to 0 and ignores anything else", () => {
    const negative = registryOf({ [E2E_WALL_HP_OVERRIDE_KEY]: -5 });
    expect(e2eWallHpOverride(negative)).toBe(0);
    const nan = registryOf({ [E2E_WALL_HP_OVERRIDE_KEY]: Number.NaN });
    expect(e2eWallHpOverride(nan)).toBeNull();
    const text = registryOf({ [E2E_WALL_HP_OVERRIDE_KEY]: "4000" });
    expect(e2eWallHpOverride(text)).toBeNull();
    expect(e2eWallHpOverride(registryOf({}))).toBeNull();
  });
});
