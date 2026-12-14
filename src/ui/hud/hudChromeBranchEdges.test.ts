import { describe, expect, it, vi } from "vitest";
import type Phaser from "phaser";
import { GAME } from "../../config";
import { asScene, fakeGameObject, fakeScene } from "../../test/fakeScene";
import { createCombatHudChrome } from "./combatHudChrome";
import { combatChromeLayout } from "./defenseHudLayout";
import { DefenseMinimap, type DefenseMinimapLayout } from "./defenseMinimap";

describe("createCombatHudChrome on a screen with no room", () => {
  it("skips the top band and the divider when the bands collapse", () => {
    // A negative safe top clamps the top chrome to 1 px; a zero-height screen
    // puts the bottom band above the screen edge.
    const scene = fakeScene({ height: 0 });
    createCombatHudChrome(asScene(scene), {
      top: -1000,
      right: 0,
      bottom: 0,
      left: 0,
    });
    const border = scene.made("graphics")[0]!;
    // No top outline (topH is 1), no divider (bottomY is not below zero).
    expect(border.callsTo("strokeRect")).toHaveLength(1);
    expect(border.callsTo("beginPath")).toHaveLength(0);
  });
});

describe("combatChromeLayout on a short screen", () => {
  it("keeps the mode toggles on screen at every height", () => {
    for (const height of [0, 60, 120, 200, 320, 480, 800, 1200]) {
      for (const bottom of [0, 80, 200, 400]) {
        const scene = fakeScene({ height });
        const layout = combatChromeLayout(asScene(scene), {
          top: 0,
          right: 0,
          bottom,
          left: 0,
        });
        expect(Number.isFinite(layout.modeY)).toBe(true);
      }
    }
  });
});

describe("DefenseMinimap frame", () => {
  const layout: DefenseMinimapLayout = { x: 10, y: 20, width: 80, height: 120 };

  function mockGfx() {
    return {
      setScrollFactor: vi.fn().mockReturnThis(),
      setDepth: vi.fn().mockReturnThis(),
      clear: vi.fn(),
      destroy: vi.fn(),
      setVisible: vi.fn(),
      lineStyle: vi.fn(),
      strokeRect: vi.fn(),
      fillRect: vi.fn(),
      fillStyle: vi.fn(),
      fillCircle: vi.fn(),
    };
  }

  it("bakes the frame once and then draws over it", () => {
    const g = mockGfx();
    const nineslice = vi.fn(() => fakeGameObject("nineslice"));
    const scene = {
      registry: { get: () => undefined },
      add: { graphics: () => g, nineslice },
      scale: { width: GAME.width, height: GAME.height },
      // Every UI part is loaded, so the nine-slice frame can draw.
      textures: { exists: () => true },
    } as unknown as Phaser.Scene;
    const map = new DefenseMinimap(scene);
    map.addFrame(scene, layout);
    map.addFrame(scene, layout);
    expect(nineslice).toHaveBeenCalledTimes(1);
    map.draw(layout, 0, 0, [], 0);
    // The frame's own opaque panel replaces the vector backing fill.
    expect(g.fillStyle).not.toHaveBeenCalledWith(0x0c0a09, 0.72);
    expect(g.strokeRect).toHaveBeenCalledTimes(1);
  });
});
