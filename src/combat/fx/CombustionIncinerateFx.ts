import { DEFENSE_RENDER_DEPTH } from "../../config";
import { worldUnit } from "../../config/worldScale";
import {
  COMBUSTION_INCINERATE_ANIM,
  COMBUSTION_INCINERATE_ORIGIN_X,
  COMBUSTION_INCINERATE_ORIGIN_Y,
  COMBUSTION_INCINERATE_PLAYBACK_MS,
  COMBUSTION_INCINERATE_TEXTURE,
  COMBUSTION_TARGET_ALPHA,
  combustionTargetDisplaySize,
} from "../../content/combustionFxAssets";
import { frostNovaBurstAnchorY } from "../../content/frostNovaFxAssets";
import { PLAYER_FEET_BELOW_CENTER_WU } from "../../content/playerSpriteSheets";
import { meleeFxPlaybackTimeScale } from "./meleeFxTiming";
import { spawnOneShotSpriteFx } from "./oneShotSpriteFx";
import { fxTextureGuard } from "../../content/fxGuard";

const DEPTH = DEFENSE_RENDER_DEPTH.playerCombatFx;

/** PVFX strip flame travels +local Y at rotation 0 — upward burst at the feet line. */
export const COMBUSTION_INCINERATE_BURST_ROTATION_RAD = 0;

/**
 * PVFX `fire/incinerate` on combustion's direct hit: a tight burst at the
 * enemy foot line. The splash draws its own fire nova ring.
 */
export function playCombustionIncinerateFx(
  scene: Phaser.Scene,
  targetX: number,
  targetCenterY: number,
  registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
): void {
  if (
    !fxTextureGuard(
      scene,
      [COMBUSTION_INCINERATE_TEXTURE],
      "CombustionIncinerateFx",
    )
  )
    return;
  const anchorY = frostNovaBurstAnchorY(
    targetCenterY,
    worldUnit(PLAYER_FEET_BELOW_CENTER_WU, scene.registry),
  );
  const animMs = scene.anims.get(COMBUSTION_INCINERATE_ANIM)?.duration ?? 0;
  const timeScale = meleeFxPlaybackTimeScale(
    animMs,
    COMBUSTION_INCINERATE_PLAYBACK_MS,
  );
  const target = combustionTargetDisplaySize(scene);
  const sprite = spawnOneShotSpriteFx(
    scene,
    {
      texture: COMBUSTION_INCINERATE_TEXTURE,
      anim: COMBUSTION_INCINERATE_ANIM,
      x: targetX,
      y: anchorY,
      depth: DEPTH,
      alpha: COMBUSTION_TARGET_ALPHA,
      width: target.width,
      height: target.height,
      originX: COMBUSTION_INCINERATE_ORIGIN_X,
      originY: COMBUSTION_INCINERATE_ORIGIN_Y,
      rotationRad: COMBUSTION_INCINERATE_BURST_ROTATION_RAD,
    },
    registerWorldDraw,
  );
  if (timeScale !== 1) sprite.anims.timeScale = timeScale;
}
