import type Phaser from "phaser";
import { DEFENSE_RENDER_DEPTH } from "../../config";
import {
  assertPvfxClipReady,
  PVFX_ANIM,
  PVFX_FX_ASSETS,
  PVFX_TEXTURE,
} from "../../content/combatPvfxAssets";
import type { PlayerProjectile } from "../../entities/Projectile";
import { spawnOneShotSpriteFx } from "./oneShotSpriteFx";

/** Same layer as arc bomb / spell detonations so the burst reads above units. */
const DEPTH = DEFENSE_RENDER_DEPTH.playerCombatFx;

export const FIRE_BOLT_SPELL_ID = "fire_bolt" as const;

const IMPACT_SCALE = 1.85;
const IMPACT_ALPHA = 0.96;

/** Lit grid `source_size` + manifest pivot for `projectiles/fireball-impact`. */
const FIREBALL_IMPACT_SOURCE_W = 64;
const FIREBALL_IMPACT_SOURCE_H = 56;
const FIREBALL_IMPACT_ORIGIN_X = 42 / FIREBALL_IMPACT_SOURCE_W;
const FIREBALL_IMPACT_ORIGIN_Y = 32 / FIREBALL_IMPACT_SOURCE_H;

function impactDisplaySize(): { w: number; h: number } {
  const entry = PVFX_FX_ASSETS.find(
    (a) => a.key === PVFX_TEXTURE.fireballImpact,
  )!;
  return {
    w: entry.frameWidth * IMPACT_SCALE,
    h: entry.frameHeight * IMPACT_SCALE,
  };
}

function travelAngleRad(projectile: PlayerProjectile): number {
  const body = projectile.sprite.body as Phaser.Physics.Arcade.Body;
  return Math.atan2(body.velocity.y, body.velocity.x);
}

/** PVFX `projectiles/fireball-impact` one-shot at world position. */
export function playFireBoltImpactFx(
  scene: Phaser.Scene,
  x: number,
  y: number,
  angleRad = 0,
  registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
): void {
  assertPvfxClipReady(
    scene,
    PVFX_TEXTURE.fireballImpact,
    PVFX_ANIM.fireballImpact,
    "fire_bolt impact",
  );
  const { w, h } = impactDisplaySize();
  spawnOneShotSpriteFx(
    scene,
    {
      texture: PVFX_TEXTURE.fireballImpact,
      anim: PVFX_ANIM.fireballImpact,
      x,
      y,
      depth: DEPTH,
      alpha: IMPACT_ALPHA,
      width: w,
      height: h,
      originX: FIREBALL_IMPACT_ORIGIN_X,
      originY: FIREBALL_IMPACT_ORIGIN_Y,
      rotationRad: angleRad,
    },
    registerWorldDraw,
  );
}

export function finishFireBoltProjectileHit(
  scene: Phaser.Scene,
  projectile: PlayerProjectile,
  registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
): void {
  const x = projectile.pvfxFlightFx?.sprite.x ?? projectile.sprite.x;
  const y = projectile.pvfxFlightFx?.sprite.y ?? projectile.sprite.y;
  const rotation = travelAngleRad(projectile);
  if (projectile.pvfxFlightFx) {
    projectile.pvfxFlightFx.sprite.destroy();
    projectile.pvfxFlightFx = undefined;
  }
  playFireBoltImpactFx(scene, x, y, rotation, registerWorldDraw);
}
