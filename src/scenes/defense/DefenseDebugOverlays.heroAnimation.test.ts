import { afterEach, describe, expect, it, vi } from "vitest";
import { playerClipPlacementAtFrame } from "../../content/playerSpriteSheets";
import {
  HERO_ANIMATION_OVERLAY_KEY,
  setHeroAnimationOverlay,
} from "../../debug/heroAnimationOverlayState";
import { asScene, fakeScene } from "../../test/fakeScene";
import { DefenseDebugOverlays } from "./DefenseDebugOverlays";
import type { DefenseRunState } from "./DefenseRunState";

function heroPlayer() {
  const placement = playerClipPlacementAtFrame("idle", "s", 0);
  const sprite = {
    x: 0,
    y: 0,
    displayWidth: placement.displayPx,
    displayHeight: placement.displayPx,
    originY: placement.originY,
    anims: { currentFrame: { index: 1 } },
  };
  return {
    animClipNow: "idle",
    animDirectionNow: "s",
    sprite,
  };
}

function runWithPlayer() {
  return {
    player: heroPlayer(),
    enemies: [],
    projectiles: [],
    enemyProjectiles: [],
    obstacleBlockers: [],
    enemyPathGoals: new Map(),
    allies: undefined,
    focusTapFlash: null,
    stick: { getDebugLayout: () => ({ excludeZones: [] }) },
    targeting: { isPointerOverUi: () => false },
  } as unknown as DefenseRunState;
}

describe("DefenseDebugOverlays hero animation overlay", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("auto-enables from ?e2e=1&heroAnim=1 and draws without other flags", () => {
    vi.stubEnv("VITE_E2E", "false");
    vi.stubGlobal("window", {
      location: { href: "http://localhost/?e2e=1&heroAnim=1" },
    });
    const scene = fakeScene();
    const overlays = new DefenseDebugOverlays({
      scene: asScene(scene),
      run: runWithPlayer(),
      navGrid: () => ({}) as never,
      wu: (n: number) => n,
      registerWorldDraw: vi.fn(),
      registerUiDraw: vi.fn(),
    });

    expect(scene.registry.get(HERO_ANIMATION_OVERLAY_KEY)).toBe(true);
    const graphics = scene.made("graphics").at(-1)!;
    const label = scene.made("text").at(-1)!;
    overlays.draw(16);
    expect(graphics.visible).toBe(true);
    expect(label.visible).toBe(true);
    expect(label.last("setText")?.[0]).toBe("idle s  f0/3  contact -");
  });

  it("draws when toggled on and clears when toggled off", () => {
    vi.stubEnv("VITE_E2E", "false");
    vi.stubGlobal("window", {
      location: { href: "http://localhost/?e2e=1" },
    });
    const scene = fakeScene();
    const overlays = new DefenseDebugOverlays({
      scene: asScene(scene),
      run: runWithPlayer(),
      navGrid: () => ({}) as never,
      wu: (n: number) => n,
      registerWorldDraw: vi.fn(),
      registerUiDraw: vi.fn(),
    });
    const graphics = scene.made("graphics").at(-1)!;
    const label = scene.made("text").at(-1)!;

    overlays.draw(16);
    expect(graphics.visible).toBe(false);
    setHeroAnimationOverlay(scene.registry as never, true);
    overlays.draw(16);
    expect(graphics.visible).toBe(true);
    expect(label.visible).toBe(true);

    setHeroAnimationOverlay(scene.registry as never, false);
    overlays.draw(16);
    expect(graphics.visible).toBe(false);
    expect(label.visible).toBe(false);
    // Off and already cleared: the early return skips every overlay.
    overlays.draw(16);
    expect(graphics.visible).toBe(false);
  });
});
