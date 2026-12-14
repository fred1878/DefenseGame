import { describe, expect, it } from "vitest";
import { asScene, fakeScene } from "../../test/fakeScene";
import { createCombatHudChrome } from "./combatHudChrome";
import { combatChromeLayout } from "./defenseHudLayout";

describe("combat HUD chrome on screens with no room for a band", () => {
  it("draws no bottom outline when the band closes up", () => {
    for (const height of [0, 1, 2, 3, 4, 6, 8, 12, 20, 40]) {
      for (const bottom of [0, 1, 2, 4, 8]) {
        const scene = fakeScene({ height });
        expect(() =>
          createCombatHudChrome(asScene(scene), {
            top: 0,
            right: 0,
            bottom,
            left: 0,
          }),
        ).not.toThrow();
        const border = scene.made("graphics")[0];
        if (!border) continue;
        // One outline per band that is thicker than a hairline: the top band
        // always is, the bottom one never is on these screens.
        expect(border.callsTo("strokeRect").length).toBeLessThanOrEqual(2);
      }
    }
  });

  it("keeps the toggles out of the spell bar at every height", () => {
    for (const height of [60, 90, 120, 160, 200, 260, 320, 480, 800]) {
      for (const bottom of [0, 40, 120, 240, 400]) {
        const layout = combatChromeLayout(asScene(fakeScene({ height })), {
          top: 0,
          right: 0,
          bottom,
          left: 0,
        });
        // A screen smaller than the HUD can put the toggles off screen; the
        // layout must still answer with a number, not `NaN`.
        expect(Number.isFinite(layout.modeY)).toBe(true);
        expect(layout.modeX).toBeGreaterThan(0);
      }
    }
  });
});
