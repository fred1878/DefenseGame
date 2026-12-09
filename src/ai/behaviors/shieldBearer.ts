import type { EnemyBehavior } from "./types";
import { wardBehavior } from "./ward";

/**
 * Ward escort that also screens player projectiles: the same bodyguard screen,
 * plus a block radius the defence projectile step reads (`shield.blockRadiusWu`).
 * The block cooldown runs here so it ticks once per frame, like the screen.
 */
/** Tick the block cooldown down; exported so its rule is tested directly. */
export function tickShieldBlockCooldown(
  extra: { shieldBlockCooldownMs: number },
  deltaMs: number,
): number {
  if (extra.shieldBlockCooldownMs > 0) {
    extra.shieldBlockCooldownMs = Math.max(
      0,
      extra.shieldBlockCooldownMs - deltaMs,
    );
  }
  return extra.shieldBlockCooldownMs;
}

export const shieldBearerBehavior: EnemyBehavior = (ctx) => {
  tickShieldBlockCooldown(ctx.enemy.behaviorExtra, ctx.deltaMs);
  return wardBehavior(ctx);
};
