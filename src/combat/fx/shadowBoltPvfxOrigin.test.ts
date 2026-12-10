import Phaser from "phaser";
import { describe, expect, it, vi } from "vitest";
import {
  PVFX_SHADOW_BOLT_SOURCE_H,
  PVFX_SHADOW_BOLT_SOURCE_W,
} from "../../content/combatPvfxAssets";
import {
  applyShadowBoltOrigin,
  bindShadowBoltFlightOrigin,
  shadowBoltOriginNorm,
} from "./shadowBoltPvfxOrigin";

const W = PVFX_SHADOW_BOLT_SOURCE_W;
const H = PVFX_SHADOW_BOLT_SOURCE_H;
/** The flight art is drawn at this many display px per cell px (1.85x). */
const DISPLAY_SCALE = 1.85;

/**
 * Inline fixture, measured from the shipped flight sheet: the comet head's
 * centre in each of the 8 frames, in 112x56 cell px. The head streaks across
 * the cell (x 13 -> 85) while the tail grows; it is not an in-place loop.
 */
const FLIGHT_HEADS: ReadonlyArray<readonly [number, number]> = [
  [12.9, 29.4],
  [24.2, 29.6],
  [35.3, 29.4],
  [47.0, 29.4],
  [59.1, 29.5],
  [70.1, 29.4],
  [80.1, 29.4],
  [85.3, 29.4],
];

/** Inline fixture: the impact burst's real pivot (trim offset added back). */
const IMPACT_PIVOTS: ReadonlyArray<readonly [number, number]> = [
  [86, 30],
  [86, 37],
  [86, 36],
  [86, 36],
  [88, 36],
  [86, 30],
  [86, 30],
  [86, 30],
  [86, 30],
  [86, 30],
];

/** Display-px distance between the pinned origin and the head, per frame. */
function headOffsetPx(frame: number): number {
  const o = shadowBoltOriginNorm("flight", frame);
  const [hx, hy] = FLIGHT_HEADS[frame]!;
  return Math.hypot(
    (hx - o.x * W) * DISPLAY_SCALE,
    (hy - o.y * H) * DISPLAY_SCALE,
  );
}

describe("shadowBoltPvfxOrigin", () => {
  it("keeps the flight head within 3 display px of the physics point on every frame", () => {
    for (let f = 0; f < FLIGHT_HEADS.length; f++) {
      expect(headOffsetPx(f)).toBeLessThan(3);
    }
  });

  it("a single fixed origin would slide the head more than 100 px across a loop", () => {
    const fixedX = 86;
    const offsets = FLIGHT_HEADS.map(([hx]) => (fixedX - hx) * DISPLAY_SCALE);
    expect(Math.max(...offsets) - Math.min(...offsets)).toBeGreaterThan(100);
  });

  it("clamps frames past the clip to the last head position", () => {
    expect(shadowBoltOriginNorm("flight", 99)).toEqual(
      shadowBoltOriginNorm("flight", 7),
    );
  });

  it("anchors the impact burst within a few px of every frame's real pivot", () => {
    const o = shadowBoltOriginNorm("impact", 3);
    for (const [px, py] of IMPACT_PIVOTS) {
      expect(Math.abs(o.x * W - px)).toBeLessThan(3);
      expect(Math.abs(o.y * H - py)).toBeLessThan(8);
    }
  });

  it("sets the sprite origin for the clip and frame", () => {
    const setOrigin = vi.fn();
    applyShadowBoltOrigin({ setOrigin } as never, "flight", 4);
    expect(setOrigin).toHaveBeenLastCalledWith(59.1 / W, 29.5 / H);
    applyShadowBoltOrigin({ setOrigin } as never, "impact");
    expect(setOrigin).toHaveBeenLastCalledWith(86 / W, 30 / H);
  });

  it("re-pins on the texture frame (not Phaser's 1-based anim index) at start, update and repeat", () => {
    const handlers = new Map<string, (a: unknown, f: unknown) => void>();
    const setOrigin = vi.fn();
    const sprite = {
      setOrigin,
      on: (event: string, fn: (a: unknown, f: unknown) => void) => {
        handlers.set(event, fn);
      },
    };
    bindShadowBoltFlightOrigin(sprite as never);
    const { ANIMATION_START, ANIMATION_UPDATE, ANIMATION_REPEAT } =
      Phaser.Animations.Events;
    // `index` is 1-based and one ahead of `textureFrame`.
    handlers.get(ANIMATION_START)!(null, { index: 1, textureFrame: 0 });
    expect(setOrigin).toHaveBeenLastCalledWith(12.9 / W, 29.5 / H);
    handlers.get(ANIMATION_UPDATE)!(null, { index: 4, textureFrame: 3 });
    expect(setOrigin).toHaveBeenLastCalledWith(47.0 / W, 29.5 / H);
    handlers.get(ANIMATION_REPEAT)!(null, { index: 1, textureFrame: 6 });
    expect(setOrigin).toHaveBeenLastCalledWith(80.1 / W, 29.5 / H);
  });
});
