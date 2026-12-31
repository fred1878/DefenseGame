import type Phaser from "phaser";
import { DEFENSE_RENDER_DEPTH } from "../../config";
import {
  PVFX_ANIM,
  PVFX_FX_ASSETS,
  PVFX_TEXTURE,
} from "../../content/combatPvfxAssets";
import { projectileTravelAngle } from "./impactRotation";
import { applyShadowBoltOrigin } from "./shadowBoltPvfxOrigin";
import type { PlayerProjectile } from "../../entities/Projectile";
import { spawnOneShotSpriteFx } from "./oneShotSpriteFx";
import { fxTextureGuard } from "../../content/fxGuard";
import { worldDisplayPx } from "../../config/worldScale";

const DEPTH = DEFENSE_RENDER_DEPTH.projectile;

export const SHADOW_BOLT_SPELL_ID = "shadow_bolt" as const;

const IMPACT_SCALE = 1.85;

function impactDisplaySize(registry: Phaser.Data.DataManager): {
  w: number;
  h: number;
} {
  const entry = PVFX_FX_ASSETS.find(
    (a) => a.key === PVFX_TEXTURE.shadowBoltImpact,
  )!;
  return {
    w: worldDisplayPx(entry.frameWidth * IMPACT_SCALE, registry),
    h: worldDisplayPx(entry.frameHeight * IMPACT_SCALE, registry),
  };
}

/** PVFX `shadow/shadow-bolt` impact one-shot (manifest frames 8+). */
export function playShadowBoltImpactFx(
  scene: Phaser.Scene,
  x: number,
  y: number,
  angleRad = 0,
  registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
): void {
  if (
    !fxTextureGuard(
      scene,
      [PVFX_TEXTURE.shadowBoltImpact],
      "SpellShadowBoltImpactFx",
    )
  )
    return;
  const { w, h } = impactDisplaySize(scene.registry);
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
  applyShadowBoltOrigin(sprite, "impact");
}

export function finishShadowBoltProjectileHit(
  scene: Phaser.Scene,
  projectile: PlayerProjectile,
  registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
): void {
  const x = projectile.pvfxFlightFx?.sprite.x ?? projectile.sprite.x;
  const y = projectile.pvfxFlightFx?.sprite.y ?? projectile.sprite.y;
  const rotation = projectileTravelAngle(projectile);
  if (projectile.pvfxFlightFx) {
    projectile.pvfxFlightFx.sprite.destroy();
    projectile.pvfxFlightFx = undefined;
  }
  playShadowBoltImpactFx(scene, x, y, rotation, registerWorldDraw);
}
