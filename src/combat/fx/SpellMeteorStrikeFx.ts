import { DEFENSE_RENDER_DEPTH } from "../../config";
import {
  PVFX_ANIM,
  PVFX_TEXTURE,
  registerCombatPvfxAnimations,
} from "../../content/combatPvfxAssets";
import { spawnOneShotSpriteFx } from "./oneShotSpriteFx";
import { fxTextureGuard } from "../../content/fxGuard";

const DEPTH = DEFENSE_RENDER_DEPTH.playerCombatFx;

/** PVFX `fire/meteor-strike` cell size. */
export const METEOR_STRIKE_SOURCE_PX = 96;
/**
 * Centre of the ground blast in the cell (source px). The explosion is drawn
 * low in the frame, about 26 px below the middle, so anchoring the middle put
 * the blast well below the hit centre. Measured on the impact frames (6-12).
 */
export const METEOR_STRIKE_BLAST_CENTER_Y_PX = 74;
export const METEOR_STRIKE_ORIGIN_Y =
  METEOR_STRIKE_BLAST_CENTER_Y_PX / METEOR_STRIKE_SOURCE_PX;
/** Sprite width as a multiple of the blast radius (floor keeps tiny blasts readable). */
export const METEOR_STRIKE_DISPLAY_PER_RADIUS = 2.4;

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
  const display = Math.max(
    blastRadiusPx * METEOR_STRIKE_DISPLAY_PER_RADIUS,
    METEOR_STRIKE_SOURCE_PX,
  );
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
      originY: METEOR_STRIKE_ORIGIN_Y,
      flipX,
    },
    registerWorldDraw,
  );
}
