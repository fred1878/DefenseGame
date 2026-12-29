import { describe, expect, it } from "vitest";
import {
  HERO_ANIMATION_OVERLAY_KEY,
  heroAnimationOverlayOn,
  setHeroAnimationOverlay,
} from "./heroAnimationOverlayState";

describe("hero animation overlay state", () => {
  it("stores and clears the E2E overlay flag", () => {
    const data = new Map<string, unknown>();
    const registry = {
      get: (key: string) => data.get(key),
      set: (key: string, value: unknown) => void data.set(key, value),
      remove: (key: string) => void data.delete(key),
    };

    expect(heroAnimationOverlayOn(registry as never)).toBe(false);
    setHeroAnimationOverlay(registry as never, true);
    expect(data.get(HERO_ANIMATION_OVERLAY_KEY)).toBe(true);
    expect(heroAnimationOverlayOn(registry as never)).toBe(true);
    setHeroAnimationOverlay(registry as never, false);
    expect(data.has(HERO_ANIMATION_OVERLAY_KEY)).toBe(false);
    expect(heroAnimationOverlayOn(registry as never)).toBe(false);
  });
});
