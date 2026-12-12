import { describe, expect, it, vi } from "vitest";
import type { EnemyKnockbackCarrier } from "../combat/rules/enemyKnockback";
import {
  clampPlayerSouthOfWall,
  clampToDefensePlayBounds,
  defensePlayBoundsInset,
  enemyCollisionBodyRadius,
  enemyPathClearancePx,
  enforceEnemyDefenseBounds,
  isMeleeBodyCollisionBehavior,
  maxNavObstacleClearancePx,
  playerBodyRadiusPx,
  playerPathClearancePx,
  tuneArcadeDynamicBody,
} from "./entityPhysics";
import {
  defenseHalfHeight,
  defenseHalfWidth,
  northWallAttackY,
} from "../config/defense";
import { worldUnit } from "../config/worldScale";
import { ConfigLoadError } from "../core/data/configValidation";

describe("entityPhysics", () => {
  it("exposes loaded player and enemy body radii", () => {
    expect(playerBodyRadiusPx()).toBeGreaterThan(0);
    expect(enemyCollisionBodyRadius("grunt")).toBeGreaterThan(
      enemyCollisionBodyRadius("sentry_archer"),
    );
    expect(isMeleeBodyCollisionBehavior("meleeChaser")).toBe(true);
    expect(isMeleeBodyCollisionBehavior("lobber")).toBe(false);
  });

  it("agent path clearance vs static nav obstacle clearance", () => {
    expect(enemyPathClearancePx("grunt")).toBeGreaterThan(
      enemyCollisionBodyRadius("grunt"),
    );
    expect(enemyPathClearancePx("bruiser")).toBeGreaterThan(
      enemyCollisionBodyRadius("bruiser"),
    );
    expect(maxNavObstacleClearancePx()).toBeGreaterThan(0);
    expect(playerPathClearancePx()).toBeGreaterThan(playerBodyRadiusPx());
  });

  it("clamps enemy centers to inset defense play bounds", () => {
    const r = 20;
    const bounds = defensePlayBoundsInset(r);
    const halfW = defenseHalfWidth();
    const halfH = defenseHalfHeight();
    expect(bounds.minX).toBe(-halfW + r);
    expect(bounds.maxY).toBe(halfH - r);

    const clamped = clampToDefensePlayBounds(halfW + 80, -halfH - 40, bounds);
    expect(clamped.changed).toBe(true);
    expect(clamped.x).toBe(bounds.maxX);
    expect(clamped.y).toBe(bounds.minY);
  });

  it("recovers off-map enemies by teleporting and zeroing knockback", () => {
    const sprite = {
      x: 4000,
      y: 0,
      setPosition: vi.fn(function (
        this: { x: number; y: number },
        nx: number,
        ny: number,
      ) {
        this.x = nx;
        this.y = ny;
      }),
      setVelocity: vi.fn(),
    };
    const enemy = {
      sprite,
      knockbackVx: 120,
      knockbackVy: -80,
      weight: 100,
    } as unknown as EnemyKnockbackCarrier;
    const r = enemyCollisionBodyRadius("grunt");
    const changed = enforceEnemyDefenseBounds(enemy, r);
    expect(changed).toBe(true);
    expect(sprite.setPosition).toHaveBeenCalled();
    expect(enemy.knockbackVx).toBe(0);
    expect(enemy.knockbackVy).toBe(0);
    expect(sprite.setVelocity).toHaveBeenCalledWith(0, 0);
    const bounds = defensePlayBoundsInset(r);
    expect(sprite.x).toBeLessThanOrEqual(bounds.maxX);
    expect(sprite.x).toBeGreaterThanOrEqual(bounds.minX);
  });

  it("holds the hero south of the wall face, not the field edge", () => {
    const registry = { get: () => undefined } as never;
    const face = northWallAttackY(registry);
    const body = {
      velocity: { x: 60, y: -200 },
      setVelocityY: vi.fn(),
    } as unknown as Phaser.Physics.Arcade.Body;
    const sprite = {
      x: 0,
      y: face - 40,
      body,
      setY: vi.fn(function (this: { y: number }, y: number) {
        this.y = y;
      }),
    } as unknown as Phaser.Physics.Arcade.Sprite;

    clampPlayerSouthOfWall(sprite, registry);
    expect(sprite.y).toBe(face + worldUnit(playerBodyRadiusPx(), registry));
    // Only the northward push is stopped; the side speed is kept.
    expect(body.setVelocityY).toHaveBeenCalledWith(0);
    expect(body.velocity.x).toBe(60);
  });

  it("tunes bounce, friction, and pushable", () => {
    const body = {
      pushable: true,
      setFriction: vi.fn(),
    };
    const sprite = {
      displayWidth: 64,
      displayHeight: 64,
      scaleX: 1,
      scaleY: 1,
      displayOriginX: 32,
      displayOriginY: 32,
      setCircle: vi.fn(),
      setBounce: vi.fn(),
      setCollideWorldBounds: vi.fn(),
      body,
    } as unknown as Phaser.Physics.Arcade.Sprite;

    tuneArcadeDynamicBody(sprite, 14, { pushable: false, worldBounds: true });

    expect(sprite.setCircle).toHaveBeenCalledWith(14, 64 / 2 - 14, 64 / 2 - 14);
    expect(sprite.setBounce).toHaveBeenCalledWith(0, 0);
    expect(body.setFriction).toHaveBeenCalledWith(0, 0);
    expect(body.pushable).toBe(false);
    expect(sprite.setCollideWorldBounds).toHaveBeenCalledWith(true);
  });

  it("keeps the authored world radius when the sprite is scaled", () => {
    // An animated enemy's sheet cell is bigger than its field size; Arcade
    // scales a body with its sprite, so the radius must shrink to match.
    const scale = 231 / 128;
    const body = { pushable: true, setFriction: vi.fn() };
    const sprite = {
      displayWidth: 231,
      displayHeight: 231,
      scaleX: scale,
      scaleY: scale,
      displayOriginX: 64,
      displayOriginY: 64,
      setCircle: vi.fn(),
      setBounce: vi.fn(),
      body,
    } as unknown as Phaser.Physics.Arcade.Sprite;

    tuneArcadeDynamicBody(sprite, 14);

    const calls = (
      sprite.setCircle as unknown as { mock: { calls: number[][] } }
    ).mock.calls;
    const [radius, offsetX] = calls[0]!;
    expect(radius! * scale).toBeCloseTo(14);
    // The body's left edge lands one world radius left of the anchor.
    expect((offsetX! - 64) * scale).toBeCloseTo(-14);
  });
});

describe("entityPhysics leftover branches", () => {
  it("throws when an enemy id has no body radius", () => {
    expect(() => enemyCollisionBodyRadius("not_a_real_enemy")).toThrow(
      ConfigLoadError,
    );
  });

  it("leaves pushable and world bounds alone when options are omitted", () => {
    const body = {
      pushable: true,
      setFriction: vi.fn(),
    };
    const sprite = {
      displayWidth: 64,
      displayHeight: 64,
      scaleX: 1,
      scaleY: 1,
      displayOriginX: 32,
      displayOriginY: 32,
      setCircle: vi.fn(),
      setBounce: vi.fn(),
      setCollideWorldBounds: vi.fn(),
      body,
    } as unknown as Phaser.Physics.Arcade.Sprite;
    tuneArcadeDynamicBody(sprite, 14);
    expect(body.pushable).toBe(true);
    expect(sprite.setCollideWorldBounds).not.toHaveBeenCalled();
  });
});
