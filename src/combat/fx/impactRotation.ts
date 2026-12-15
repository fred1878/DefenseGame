import type Phaser from "phaser";
import type { PlayerProjectile } from "../../entities/Projectile";

/**
 * Travel angle of a shot at the moment it ends. `updateProjectile` stops the
 * body (zeroing its velocity) before the impact FX spawns, so read the angle
 * cached in flight and fall back to the live velocity only for a shot that
 * never moved.
 */
export function projectileTravelAngle(projectile: PlayerProjectile): number {
  if (typeof projectile.travelAngleRad === "number") {
    return projectile.travelAngleRad;
  }
  const body = projectile.sprite.body as Phaser.Physics.Arcade.Body | null;
  if (!body) return 0;
  return Math.atan2(body.velocity.y, body.velocity.x);
}
