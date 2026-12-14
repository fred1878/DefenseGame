import { describe, expect, it, vi } from "vitest";
import { setShowHitboxes } from "../../debug/DebugState";
import { drawDefenseCombatDebug } from "./DefenseDebugDraw";

/** A registry that holds the debug flags the overlay reads. */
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

const player = () =>
  ({
    sprite: { x: 50, y: 60, body: { center: { x: 50, y: 60 }, halfWidth: 10 } },
    strikeMode: () => "ranged",
    attackPhaseNow: "idle",
    meleeHitboxFacingRad: () => 0,
  }) as never;

const projectile = (patch: Record<string, unknown>) =>
  ({
    sprite: { active: true, x: 70, y: 80 },
    ...patch,
  }) as never;

describe("drawDefenseCombatDebug", () => {
  it("rings a player shot at its pending detonation, or at the sprite", () => {
    const reg = registry();
    setShowHitboxes(reg as never, true);
    const hitbox = hitboxDebug();
    drawDefenseCombatDebug({
      registry: reg as never,
      rangeDebug: rangeDebug() as never,
      hitboxDebug: hitbox as never,
      player: player(),
      enemies: [],
      // A spell shot aims where it will land, not where it is now.
      projectiles: [
        projectile({
          blastRadiusWu: 40,
          pendingDetonation: { x: 100, y: 200 },
        }),
        // A shot with no planned detonation rings its own body.
        projectile({ blastRadiusWu: 30 }),
        // A plain shot has no blast to draw.
        projectile({ sprite: { active: true, x: 90, y: 95 } }),
      ],
      enemyProjectiles: [],
      obstacleBlockers: [],
      wu: (n: number) => n,
      delta: 16,
    });
    expect(hitbox.drawProjectileBlastRadius.mock.calls).toEqual([
      [100, 200, 40],
      [70, 80, 30],
    ]);
    expect(hitbox.drawProjectileBody).toHaveBeenCalledTimes(3);
  });
});
