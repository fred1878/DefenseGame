import { describe, expect, it } from "vitest";
import type { PlayerProjectile } from "../../entities/Projectile";
import { fakeGameObject } from "../../test/fakeScene";
import { projectileTravelAngle } from "./impactRotation";

const HALF_PI = Math.PI / 2;

function projectile(travelAngleRad?: number, vx = 0, vy = 0): PlayerProjectile {
  const sprite = fakeGameObject("physics.sprite", [0, 0]);
  sprite.setVelocity(vx, vy);
  return {
    sprite,
    ...(travelAngleRad === undefined ? {} : { travelAngleRad }),
  } as unknown as PlayerProjectile;
}

describe("projectileTravelAngle", () => {
  it("uses the angle cached in flight after the body stops", () => {
    expect(projectileTravelAngle(projectile(-HALF_PI, 0, 0))).toBe(-HALF_PI);
    expect(projectileTravelAngle(projectile(0.4, 0, 0))).toBe(0.4);
  });

  it("falls back to the live velocity, then to east when there is no body", () => {
    expect(projectileTravelAngle(projectile(undefined, 0, 300))).toBeCloseTo(
      HALF_PI,
    );
    const noBody = {
      sprite: {},
    } as unknown as PlayerProjectile;
    expect(projectileTravelAngle(noBody)).toBe(0);
  });
});
