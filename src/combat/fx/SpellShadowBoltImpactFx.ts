import type Phaser from "phaser";
import { DEFENSE_RENDER_DEPTH } from "../../config";
import {
  assertPvfxClipReady,
  PVFX_ANIM,
  PVFX_FX_ASSETS,
  PVFX_TEXTURE,
} from "../../content/combatPvfxAssets";
import {
  applyShadowBoltOrigin,
  bindShadowBoltPerFrameOrigin,
} from "./shadowBoltPvfxOrigin";
import type { PlayerProjectile } from "../../entities/Projectile";
import { spawnOneShotSpriteFx } from "./oneShotSpriteFx";

const DEPTH = DEFENSE_RENDER_DEPTH.projectile;

export const SHADOW_BOLT_SPELL_ID = "shadow_bolt" as const;

const IMPACT_SCALE = 1.85;

function impactDisplaySize(): { w: number; h: number } {
  const entry = PVFX_FX_ASSETS.find(
    (a) => a.key === PVFX_TEXTURE.shadowBoltImpact,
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

/** PVFX `shadow/shadow-bolt` impact one-shot (manifest frames 8+). */
export function playShadowBoltImpactFx(
  scene: Phaser.Scene,
  x: number,
  y: number,
  angleRad = 0,
  registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
): void {
  assertPvfxClipReady(
    scene,
    PVFX_TEXTURE.shadowBoltImpact,
    PVFX_ANIM.shadowBoltImpact,
    "shadow_bolt impact",
  );
  const { w, h } = impactDisplaySize();
  const sprite = spawnOneShotSpriteFx(
    scene,
    {
      texture: PVFX_TEXTURE.shadowBoltImpact,
      anim: PVFX_ANIM.shadowBoltImpact,
      x,
      y,
      depth: DEPTH + 0.35,
      alpha: 0.92,
      width: w,
      height: h,
      rotationRad: angleRad,
    },
    registerWorldDraw,
  );
  applyShadowBoltOrigin(sprite, "impact", 0);
  bindShadowBoltPerFrameOrigin(sprite, "impact");
}

export function finishShadowBoltProjectileHit(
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
  playShadowBoltImpactFx(scene, x, y, rotation, registerWorldDraw);
}
