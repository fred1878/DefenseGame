import { describe, expect, it, vi } from "vitest";
import { scaleUiX } from "../../config/uiScale";
import {
  consumableBadgeCount,
  DEFENSE_CONSUMABLE_BUTTON,
  defenseActionRowPosition,
  defenseReviveButtonX,
  publishHudDebug,
} from "./DefenseHudButtons";

const scene = { scale: { width: 540, height: 1200 } } as never;
const safe = { top: 0, right: 0, bottom: 0, left: 0 };
const HALF_BUTTON = scaleUiX(88) / 2;

describe("publishHudDebug", () => {
  it("merges a probe into the object an earlier frame left", () => {
    vi.stubEnv("VITE_E2E", "true");
    vi.stubGlobal("window", {});
    try {
      publishHudDebug({ a: 1 }, true);
      publishHudDebug({ b: 2 });
      expect(
        (window as unknown as { __HUD_DEBUG__: unknown }).__HUD_DEBUG__,
      ).toEqual({ a: 1, b: 2 });
    } finally {
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
    }
  });
});

describe("DefenseHudButtons", () => {
  it("shows only the charge count in the round button badge", () => {
    expect(consumableBadgeCount("Potion ×3")).toBe("3");
    expect(consumableBadgeCount("Bomb ×12")).toBe("12");
    expect(consumableBadgeCount("Potion")).toBe("");
  });

  it("pins the revive button inside the right edge", () => {
    const x = defenseReviveButtonX(scene, safe);
    expect(x + HALF_BUTTON).toBe(540 - scaleUiX(8));
    expect(x - HALF_BUTTON).toBeGreaterThan(0);
  });

  it("wraps action-row buttons up a row instead of under the revive pin", () => {
    const baseY = 1000;
    const first = defenseActionRowPosition(scene, safe, 2, baseY);
    const second = defenseActionRowPosition(scene, safe, 3, baseY);
    const wrapped = defenseActionRowPosition(scene, safe, 4, baseY);
    expect(first.y).toBe(baseY);
    expect(second.y).toBe(baseY);
    expect(second.x).toBeGreaterThan(first.x);
    expect(wrapped.y).toBeLessThan(baseY);
    expect(wrapped.x).toBe(first.x);
  });

  it("keeps every action-row button inside the play area and clear of the pin", () => {
    const pinLeft = defenseReviveButtonX(scene, safe) - HALF_BUTTON;
    for (let slot = 2; slot < 10; slot++) {
      const { x } = defenseActionRowPosition(scene, safe, slot, 1000);
      expect(x - HALF_BUTTON).toBeGreaterThanOrEqual(0);
      expect(x + HALF_BUTTON).toBeLessThan(pinLeft);
    }
  });

  it("keeps the round buttons a readable tap size", () => {
    expect(DEFENSE_CONSUMABLE_BUTTON.width).toBeGreaterThanOrEqual(44);
    expect(DEFENSE_CONSUMABLE_BUTTON.height).toBeGreaterThan(
      DEFENSE_CONSUMABLE_BUTTON.width,
    );
  });
});
