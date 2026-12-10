import { describe, expect, it, vi } from "vitest";
import {
  PVFX_SHADOW_BOLT_SOURCE_H,
  PVFX_SHADOW_BOLT_SOURCE_W,
} from "../../content/combatPvfxAssets";
import {
  applyShadowBoltOrigin,
  shadowBoltOriginNorm,
} from "./shadowBoltPvfxOrigin";

/**
 * Inline fixture, measured from the shipped sheets: each frame's trimmed
 * bounding-box origin inside the 112x56 cell, and the manifest `trimmed_pivot`
 * measured from that box's corner. Kept inline so the test holds up when the
 * art or the config changes.
 */
const FLIGHT_FRAMES: ReadonlyArray<{
  trimOrigin: readonly [number, number];
  trimmedPivot: readonly [number, number];
}> = [
  { trimOrigin: [2, 25], trimmedPivot: [84, 5] },
  { trimOrigin: [5, 24], trimmedPivot: [81, 10] },
  { trimOrigin: [8, 23], trimmedPivot: [78, 10] },
  { trimOrigin: [8, 21], trimmedPivot: [78, 10] },
  { trimOrigin: [8, 21], trimmedPivot: [78, 10] },
  { trimOrigin: [8, 21], trimmedPivot: [78, 10] },
  { trimOrigin: [7, 21], trimmedPivot: [79, 10] },
  { trimOrigin: [8, 20], trimmedPivot: [78, 10] },
];

const IMPACT_FRAMES: typeof FLIGHT_FRAMES = [
  { trimOrigin: [66, 11], trimmedPivot: [20, 19] },
  { trimOrigin: [62, 17], trimmedPivot: [24, 20] },
  { trimOrigin: [61, 15], trimmedPivot: [25, 21] },
  { trimOrigin: [61, 14], trimmedPivot: [25, 22] },
  { trimOrigin: [65, 14], trimmedPivot: [23, 22] },
  { trimOrigin: [64, 15], trimmedPivot: [22, 15] },
  { trimOrigin: [64, 16], trimmedPivot: [22, 14] },
  { trimOrigin: [64, 18], trimmedPivot: [22, 12] },
  { trimOrigin: [66, 21], trimmedPivot: [20, 9] },
  { trimOrigin: [69, 26], trimmedPivot: [17, 4] },
];

describe("shadowBoltPvfxOrigin", () => {
  it("anchors at the (86, 30) cell pivot", () => {
    expect(shadowBoltOriginNorm()).toEqual({
      x: 86 / PVFX_SHADOW_BOLT_SOURCE_W,
      y: 30 / PVFX_SHADOW_BOLT_SOURCE_H,
    });
  });

  it.each([
    ["flight", FLIGHT_FRAMES],
    ["impact", IMPACT_FRAMES],
  ])(
    "stays within a few px of every %s frame's real pivot (trim offset added back)",
    (_clip, frames) => {
      const o = shadowBoltOriginNorm();
      for (const f of frames) {
        const cellX = f.trimOrigin[0] + f.trimmedPivot[0];
        const cellY = f.trimOrigin[1] + f.trimmedPivot[1];
        expect(Math.abs(o.x * PVFX_SHADOW_BOLT_SOURCE_W - cellX)).toBeLessThan(
          3,
        );
        expect(Math.abs(o.y * PVFX_SHADOW_BOLT_SOURCE_H - cellY)).toBeLessThan(
          8,
        );
      }
    },
  );

  it("does not use the raw trimmed pivots, which sit far from the cell pivot", () => {
    const o = shadowBoltOriginNorm();
    const rawFar = [...FLIGHT_FRAMES, ...IMPACT_FRAMES].filter(
      (f) =>
        Math.abs(o.x * PVFX_SHADOW_BOLT_SOURCE_W - f.trimmedPivot[0]) > 8 ||
        Math.abs(o.y * PVFX_SHADOW_BOLT_SOURCE_H - f.trimmedPivot[1]) > 8,
    );
    expect(rawFar.length).toBe(FLIGHT_FRAMES.length + IMPACT_FRAMES.length);
  });

  it("sets the sprite origin to the cell pivot", () => {
    const setOrigin = vi.fn();
    applyShadowBoltOrigin({ setOrigin } as never);
    expect(setOrigin).toHaveBeenCalledWith(
      86 / PVFX_SHADOW_BOLT_SOURCE_W,
      30 / PVFX_SHADOW_BOLT_SOURCE_H,
    );
  });
});
