import { DEFENSE_RENDER_DEPTH } from "../../config";
import {
  PVFX_ANIM,
  PVFX_TEXTURE,
  registerCombatPvfxAnimations,
} from "../../content/combatPvfxAssets";
import { spawnOneShotSpriteFx } from "./oneShotSpriteFx";
import { fxTextureGuard } from "../../content/fxGuard";

const DEPTH = DEFENSE_RENDER_DEPTH.playerCombatFx;

/** PVFX meteor art enters from the left; mirror when the caster is left of impact. */
export function meteorStrikeFxFlipX(playerX: number, impactX: number): boolean {
  return playerX < impactX;
}

/** Meteor impact — PVFX `fire/meteor-strike` at blast center. */
export function playMeteorStrikeFx(
  scene: Phaser.Scene,
  x: number,
  y: number,
  blastRadiusPx: number,
  flipX: boolean,
  registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
): void {
  if (
    !fxTextureGuard(scene, [PVFX_TEXTURE.meteorStrike], "SpellMeteorStrikeFx")
  )
    return;
  registerCombatPvfxAnimations(scene);
  if (!(scene.anims?.exists(PVFX_ANIM.meteorStrike) ?? false)) return;
  const display = Math.max(blastRadiusPx * 2.4, 96);
  spawnOneShotSpriteFx(
    scene,
    {
      texture: PVFX_TEXTURE.meteorStrike,
      anim: PVFX_ANIM.meteorStrike,
      x,
      y,
      depth: DEPTH,
      alpha: 0.95,
      width: display,
      height: display,
      flipX,
    },
    registerWorldDraw,
  );
}
