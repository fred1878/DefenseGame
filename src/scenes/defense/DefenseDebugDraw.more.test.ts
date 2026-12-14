import { describe, expect, it, vi } from "vitest";
import { setShowHitboxes, setShowTouchInput } from "../../debug/DebugState";
import {
  drawDefenseCombatDebug,
  drawDefenseTouchDebug,
} from "./DefenseDebugDraw";

const registry = () => {
  const data = new Map<string, unknown>();
  return {
    get: (key: string) => data.get(key),
    set: (key: string, value: unknown) => {
      data.set(key, value);
      return undefined;
    },
  };
};

const hitboxDebug = () => ({
  clear: vi.fn(),
  clearSpellHits: vi.fn(),
  drawCircle: vi.fn(),
  drawMeleeArc: vi.fn(),
  drawProjectileBody: vi.fn(),
  drawProjectileBlastRadius: vi.fn(),
  drawObstacleRect: vi.fn(),
  drawSpellHitAreas: vi.fn(),
});

const rangeDebug = () => ({
  clear: vi.fn(),
  drawMeleeActivationRange: vi.fn(),
  drawMeleeMaxRange: vi.fn(),
  drawMeleeMaxRangeRing: vi.fn(),
  drawMeleeActivationRing: vi.fn(),
});

describe("drawDefenseCombatDebug player shots", () => {
  it("skips a player shot whose sprite is no longer active", () => {
    const reg = registry();
    setShowHitboxes(reg as never, true);
    const hitbox = hitboxDebug();
    drawDefenseCombatDebug({
      registry: reg as never,
      rangeDebug: rangeDebug() as never,
      hitboxDebug: hitbox as never,
      player: {
        sprite: {
          x: 0,
          y: 0,
          body: { center: { x: 0, y: 0 }, halfWidth: 4 },
        },
        strikeMode: () => "ranged",
        attackPhaseNow: "idle",
        meleeHitboxFacingRad: () => 0,
      } as never,
      enemies: [],
      projectiles: [
        { sprite: { active: false, x: 1, y: 2 } },
        { sprite: { active: true, x: 3, y: 4 } },
      ] as never,
      enemyProjectiles: [],
      obstacleBlockers: [],
      wu: (n: number) => n,
      delta: 16,
    });
    expect(hitbox.drawProjectileBody).toHaveBeenCalledTimes(1);
    expect(hitbox.drawProjectileBody).toHaveBeenCalledWith(3, 4, 2);
  });
});

describe("drawDefenseTouchDebug focus flash", () => {
  it("drops the tap flash once it reaches its life", () => {
    const reg = registry();
    setShowTouchInput(reg as never, true);
    const touchDebug = {
      clear: vi.fn(),
      draw: vi.fn(),
      uiGraphics: () => ({}),
      worldGraphics: () => ({}),
    };
    const scene = {
      cameras: { main: { scrollX: 0, scrollY: 0, zoom: 1 } },
      children: { list: [] },
    };
    const flash = drawDefenseTouchDebug(
      {
        scene: scene as never,
        registry: reg as never,
        touchDebug: touchDebug as never,
        stick: { getDebugLayout: () => ({ excludeZones: [] }) } as never,
        focusTapFlash: { ageMs: 890 } as never,
        pointerUiBlocked: () => false,
      },
      16,
    );
    expect(flash).toBeNull();
    expect(touchDebug.draw).toHaveBeenCalledWith(
      expect.objectContaining({ focusFlash: null }),
    );
  });
});
