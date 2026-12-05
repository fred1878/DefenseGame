import Phaser from "phaser";
import { DEFENSE_RENDER_DEPTH } from "../../config";
import {
  assertPvfxClipReady,
  PVFX_ANIM,
  PVFX_FX_ASSETS,
  PVFX_TEXTURE,
} from "../../content/combatPvfxAssets";
import type { PlayerProjectile } from "../../entities/Projectile";

const DEPTH = DEFENSE_RENDER_DEPTH.projectile;

export const LIGHTNING_BOLT_SPELL_ID = "lightning_bolt" as const;
export const CHAIN_LIGHTNING_SPELL_ID = "chain_lightning" as const;

const IMPACT_SCALE = 1.85;

function impactDisplaySize(): { w: number; h: number } {
  const entry = PVFX_FX_ASSETS.find(
    (a) => a.key === PVFX_TEXTURE.lightningImpact,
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

/** PVFX `projectiles/lightning-bolt-impact` one-shot at world position. */
export function playLightningBoltImpactFx(
  scene: Phaser.Scene,
  x: number,
  y: number,
  angleRad = 0,
  registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
): void {
  assertPvfxClipReady(
    scene,
    PVFX_TEXTURE.lightningImpact,
    PVFX_ANIM.lightningImpact,
    "lightning_bolt impact",
  );
  const { w, h } = impactDisplaySize();
  const hit = scene.add
    .sprite(x, y, PVFX_TEXTURE.lightningImpact)
    .setDepth(DEPTH + 0.35)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setAlpha(0.92)
    .setDisplaySize(w, h)
    .setRotation(angleRad)
    .play(PVFX_ANIM.lightningImpact);
  registerWorldDraw?.(hit);
  hit.once(Phaser.Animations.Events.ANIMATION_COMPLETE, () => hit.destroy());
}

export function finishLightningBoltProjectileHit(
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
  playLightningBoltImpactFx(scene, x, y, rotation, registerWorldDraw);
}
