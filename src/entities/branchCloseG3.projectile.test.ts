import { describe, expect, it, vi } from "vitest";
import type { Damageable } from "../combat/rules/DamageSystem";
import {
  updateEnemyProjectile,
  updateProjectile,
  updateSpellProjectile,
  type PlayerProjectile,
} from "./Projectile";

function damageable(
  id: string,
  team: Damageable["team"] = "enemy",
): Damageable {
  return { id, hp: 10, maxHp: 10, alive: true, team };
}

function fakeSprite(x: number, y: number, vx = 400, vy = 0) {
  const sprite = {
    active: true,
    x,
    y,
    texture: { key: "fx_stone_throw" },
    scene: { physics: { add: { sprite: vi.fn() } } },
    setActive: vi.fn().mockReturnThis(),
    setVisible: vi.fn().mockReturnThis(),
    setRotation: vi.fn(),
    body: {
      stop: vi.fn(),
      enable: true,
      velocity: { x: vx, y: vy },
      setVelocity: vi.fn((nx: number, ny: number) => {
        sprite.body.velocity = { x: nx, y: ny };
      }),
    },
  };
  return sprite as unknown as Phaser.Physics.Arcade.Sprite;
}

function projectile(
  sprite: Phaser.Physics.Arcade.Sprite,
  overrides: Partial<PlayerProjectile> = {},
): PlayerProjectile {
  return {
    id: "p0",
    sprite,
    damage: 5,
    damageType: "impact",
    maxTravel: 200,
    traveled: 0,
    prevX: 0,
    prevY: 0,
    damagedEnemyIds: new Set<string>(),
    ...overrides,
  };
}

function target(
  id: string,
  x: number,
  damageableValue: Damageable,
  sprite: Phaser.Physics.Arcade.Sprite,
) {
  return {
    id,
    x,
    y: 0,
    radius: 4,
    damageable: damageableValue,
    sprite,
    enemy: {
      sprite,
      knockbackVx: 0,
      knockbackVy: 0,
      weight: 100,
    },
  };
}

describe("projectile branch closure", () => {
  it("keeps the first of two enemies on the segment", () => {
    const near = damageable("near");
    const far = damageable("far");
    const enemySprite = fakeSprite(0, 0);
    const shot = projectile(fakeSprite(40, 0));

    const hit = updateProjectile(
      shot,
      16,
      [
        target("near", 10, near, enemySprite),
        target("far", 30, far, enemySprite),
      ],
      10,
    );

    expect(hit).toEqual({ alive: false, hitEnemyId: "near" });
    expect(near.hp).toBe(5);
    expect(far.hp).toBe(10);
  });

  it("detonates nothing when an AoE shot has no blast radius", () => {
    const enemy = damageable("e1");
    const enemySprite = fakeSprite(0, 0);
    const shot = projectile(fakeSprite(40, 0), {
      spellBehavior: "aoe_on_hit",
    });

    const hit = updateProjectile(
      shot,
      16,
      [target("e1", 10, enemy, enemySprite)],
      10,
    );

    expect(hit.alive).toBe(false);
    expect(shot.pendingDetonation).toBeUndefined();
  });

  it("uses the default tracking speed when the body is stopped", () => {
    const enemy = damageable("e1");
    const enemySprite = fakeSprite(100, 0);
    const shot = projectile(fakeSprite(0, 0, 0, 0), {
      spellBehavior: "tracking",
      trackEnemyId: "e1",
      maxTravel: 1000,
    });

    const result = updateSpellProjectile(shot, {
      deltaMs: 16,
      enemies: [],
      knockbackFor: () => 0,
      findEnemy: () => target("e1", 100, enemy, enemySprite),
    });

    expect(result.alive).toBe(true);
    const body = shot.sprite.body as unknown as {
      setVelocity: ReturnType<typeof vi.fn>;
    };
    const [vx, vy] = body.setVelocity.mock.calls.at(-1)!;
    expect(Math.hypot(vx, vy)).toBeCloseTo(420, 1);
    expect(vy).toBeCloseTo(0, 1);
  });

  it("keeps the first of two bodies for an enemy shot", () => {
    const near = damageable("near", "ally");
    const far = damageable("far", "ally");
    const nearSprite = fakeSprite(10, 0);
    const farSprite = fakeSprite(30, 0);
    const shot = projectile(fakeSprite(40, 0), {
      spellBehavior: "default",
    });

    const alive = updateEnemyProjectile(
      shot,
      16,
      [
        { x: 10, y: 0, radius: 4, damageable: near, sprite: nearSprite },
        { x: 30, y: 0, radius: 4, damageable: far, sprite: farSprite },
      ],
      10,
    );

    expect(alive).toBe(false);
    expect(near.hp).toBe(5);
    expect(far.hp).toBe(10);
  });
});
