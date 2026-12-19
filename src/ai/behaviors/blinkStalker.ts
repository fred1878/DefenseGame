import { PVFX_ANIM, pvfxPackLoaded } from "../../content/combatPvfxAssets";
import {
  playBlinkArriveFx,
  playBlinkDepartFx,
} from "../../combat/fx/SpellBlinkFx";
import { worldUnit } from "../../config/worldScale";
import { defenseWallFaceActive } from "../../config/defense";
import type { EnemyInstance } from "../../entities/Enemy";
import {
  clampYOffWall,
  enemyCollisionBodyRadius,
  wallBodyLimitY,
} from "../../entities/entityPhysics";
import { hasLineOfSight } from "../../pathfinding/los";
import type { EnemyBehaviorContext } from "./types";
import type { EnemyBehavior } from "./types";
import { setEnemyChaseVelocity } from "./movement";
import { rangedHybridBehavior } from "./rangedHybrid";

/** The blink trigger rule, separated from the world so it is testable. */
export function shouldStartBlink(params: {
  cooldownMs: number;
  mode: "ranged" | "melee" | "retreat" | undefined;
  distWu: number;
  minWu: number;
  maxWu: number;
  hasLos: boolean;
}): boolean {
  return (
    params.cooldownMs <= 0 &&
    params.mode !== "retreat" &&
    params.distWu >= params.minWu &&
    params.distWu <= params.maxWu &&
    params.hasLos
  );
}

/** Land short of the player at the kit's landing gap, facing the player. */
function blinkToPlayer(
  ctx: EnemyBehaviorContext,
  blink: NonNullable<EnemyInstance["combatTuning"]["blink"]>,
): void {
  const { enemy, playerX, playerY } = ctx;
  const reg = enemy.sprite.scene.registry;
  const ex = enemy.sprite.x;
  const ey = enemy.sprite.y;
  let dx = playerX - ex;
  let dy = playerY - ey;
  const len = Math.hypot(dx, dy);
  if (len < 0.001) return;
  dx /= len;
  dy /= len;
  const gap = worldUnit(Math.max(0, blink.blinkLandingRangeWu), reg);
  const x = playerX - dx * gap;
  // A blink skips the physics step, so the landing is held to the wall face
  // here; otherwise a stalker could land in the masonry behind the wall.
  const landingY = playerY - dy * gap;
  const y = defenseWallFaceActive(reg)
    ? clampYOffWall(
        landingY,
        wallBodyLimitY(
          worldUnit(enemyCollisionBodyRadius(enemy.defId), reg),
          reg,
        ),
      )
    : landingY;
  enemy.sprite.setPosition(x, y);
  const body = enemy.sprite.body as Phaser.Physics.Arcade.Body | null;
  body?.reset(x, y);
  // The old path leads from where the stalker no longer stands.
  enemy.nav.path.length = 0;
  enemy.nav.pathIndex = 0;
  enemy.nav.replanMs = 0;
  enemy.nav.pathGoalReached = false;
  enemy.combat.facing = Math.atan2(playerY - y, playerX - x);
  const scene = enemy.sprite.scene;
  if (
    pvfxPackLoaded(scene) &&
    scene.anims.exists(PVFX_ANIM.blinkOut) &&
    scene.anims.exists(PVFX_ANIM.blinkDash)
  ) {
    playBlinkDepartFx(scene, ex, ey);
    playBlinkArriveFx(scene, x, y);
  }
}

/**
 * Reaver stalker: the hybrid melee/ranged pattern, plus a blink that closes the
 * last gap. The blink is a windup (stand still) then a teleport to the player's
 * current spot minus the landing gap; walking, kiting and attacks stay the
 * hybrid kit's.
 */
export const blinkStalkerBehavior: EnemyBehavior = (ctx) => {
  const { enemy, deltaMs } = ctx;
  const blink = enemy.combatTuning.blink;
  const extra = enemy.behaviorExtra;
  if (blink) {
    if (extra.blinkCooldownMs > 0) {
      extra.blinkCooldownMs = Math.max(0, extra.blinkCooldownMs - deltaMs);
    }
    if (extra.blinkWindupMs > 0) {
      extra.blinkWindupMs = Math.max(0, extra.blinkWindupMs - deltaMs);
      if (extra.blinkWindupMs <= 0) blinkToPlayer(ctx, blink);
      setEnemyChaseVelocity(enemy, 0, 0);
      return {
        targetX: ctx.playerX,
        targetY: ctx.playerY,
        targetKind: "player",
      };
    }
    const ex = enemy.sprite.x;
    const ey = enemy.sprite.y;
    const dist = Math.hypot(ctx.playerX - ex, ctx.playerY - ey);
    const reg = enemy.sprite.scene.registry;
    if (
      shouldStartBlink({
        cooldownMs: extra.blinkCooldownMs,
        mode: enemy.rangedHybrid?.mode,
        distWu: dist / worldUnit(1, reg),
        minWu: blink.blinkMinRangeWu,
        maxWu: blink.blinkMaxRangeWu,
        hasLos: hasLineOfSight(ctx.grid, ex, ey, ctx.playerX, ctx.playerY),
      })
    ) {
      extra.blinkWindupMs = blink.blinkWindupMs;
      extra.blinkCooldownMs = blink.blinkCooldownMs;
      setEnemyChaseVelocity(enemy, 0, 0);
      return {
        targetX: ctx.playerX,
        targetY: ctx.playerY,
        targetKind: "player",
      };
    }
  }
  return rangedHybridBehavior(ctx);
};

/** Exposed for tests: the landing spot a blink would use right now. */
export function blinkLandingPoint(
  enemy: EnemyInstance,
  playerX: number,
  playerY: number,
): { x: number; y: number } | undefined {
  const blink = enemy.combatTuning.blink;
  if (!blink) return undefined;
  const reg = enemy.sprite.scene.registry;
  const ex = enemy.sprite.x;
  const ey = enemy.sprite.y;
  let dx = playerX - ex;
  let dy = playerY - ey;
  const len = Math.hypot(dx, dy);
  if (len < 0.001) return undefined;
  dx /= len;
  dy /= len;
  const gap = worldUnit(Math.max(0, blink.blinkLandingRangeWu), reg);
  return { x: playerX - dx * gap, y: playerY - dy * gap };
}
