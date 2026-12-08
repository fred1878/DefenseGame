import { DEFENSE_RENDER_DEPTH } from "../../config";
import {
  assertCombustionFxReady,
  COMBUSTION_INCINERATE_ANIM,
  COMBUSTION_INCINERATE_ORIGIN_X,
  COMBUSTION_INCINERATE_ORIGIN_Y,
  COMBUSTION_INCINERATE_PLAYBACK_MS,
  COMBUSTION_INCINERATE_TEXTURE,
  COMBUSTION_SPLASH_ALPHA,
  COMBUSTION_TARGET_ALPHA,
  combustionSplashDisplaySize,
  combustionTargetDisplaySize,
} from "../../content/combustionFxAssets";
import { incinerateRotationRad } from "./ConeOfFireIncinerateFx";
import { meleeFxPlaybackTimeScale } from "./meleeFxTiming";
import { spawnOneShotSpriteFx } from "./oneShotSpriteFx";

const DEPTH = DEFENSE_RENDER_DEPTH.playerCombatFx;

/**
 * PVFX `fire/incinerate` on combustion resolve: a tight burst on the enemy
 * pivot plus a wider instance scaled to splash radius (64wu design default).
 */
export function playCombustionIncinerateFx(
  scene: Phaser.Scene,
  targetX: number,
  targetY: number,
  casterX: number,
  casterY: number,
  blastRadiusPx: number,
  registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
): void {
  assertCombustionFxReady(scene, "combustion");
  const aim = Math.atan2(targetY - casterY, targetX - casterX);
  const rotationRad = incinerateRotationRad(aim);
  const animMs = scene.anims.get(COMBUSTION_INCINERATE_ANIM)?.duration ?? 0;
  const timeScale = meleeFxPlaybackTimeScale(
    animMs,
    COMBUSTION_INCINERATE_PLAYBACK_MS,
  );
  const splash = combustionSplashDisplaySize(blastRadiusPx);
  const target = combustionTargetDisplaySize(scene);
  const shared = {
    texture: COMBUSTION_INCINERATE_TEXTURE,
    anim: COMBUSTION_INCINERATE_ANIM,
    x: targetX,
    y: targetY,
    depth: DEPTH,
    originX: COMBUSTION_INCINERATE_ORIGIN_X,
    originY: COMBUSTION_INCINERATE_ORIGIN_Y,
    rotationRad,
  };
  const splashSprite = spawnOneShotSpriteFx(
    scene,
    {
      ...shared,
      alpha: COMBUSTION_SPLASH_ALPHA,
      width: splash.width,
      height: splash.height,
    },
    registerWorldDraw,
  );
  const targetSprite = spawnOneShotSpriteFx(
    scene,
    {
      ...shared,
      depth: DEPTH + 1,
      alpha: COMBUSTION_TARGET_ALPHA,
      width: target.width,
      height: target.height,
    },
    registerWorldDraw,
  );
  if (timeScale !== 1) {
    splashSprite.anims.timeScale = timeScale;
    targetSprite.anims.timeScale = timeScale;
  }
}
