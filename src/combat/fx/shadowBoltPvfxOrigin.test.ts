import { describe, expect, it } from "vitest";
import {
  PVFX_SHADOW_BOLT_SOURCE_H,
  PVFX_SHADOW_BOLT_SOURCE_W,
} from "../../content/combatPvfxAssets";
import { shadowBoltOriginNorm } from "./shadowBoltPvfxOrigin";

describe("shadowBoltPvfxOrigin", () => {
  it("uses manifest trimmed_pivot for flight frame 0 and impact frame 0", () => {
    expect(shadowBoltOriginNorm(0, "flight")).toEqual({
      x: 84 / PVFX_SHADOW_BOLT_SOURCE_W,
      y: 5 / PVFX_SHADOW_BOLT_SOURCE_H,
    });
    expect(shadowBoltOriginNorm(0, "impact")).toEqual({
      x: 20 / PVFX_SHADOW_BOLT_SOURCE_W,
      y: 19 / PVFX_SHADOW_BOLT_SOURCE_H,
    });
  });

  it("falls back to the global gameplay pivot for out-of-range frames", () => {
    expect(shadowBoltOriginNorm(99, "flight").x).toBeCloseTo(
      86 / PVFX_SHADOW_BOLT_SOURCE_W,
    );
    expect(shadowBoltOriginNorm(99, "flight").y).toBeCloseTo(
      30 / PVFX_SHADOW_BOLT_SOURCE_H,
    );
  });
});
