import { DEFENSE_RENDER_DEPTH } from "../../config";
import { worldUnit } from "../../config/worldScale";
import {
  assertFrostNovaFxReady,
  frostNovaFxPackLoaded,
  FROST_NOVA_BURST_ALPHA,
  FROST_NOVA_BURST_ORIGIN_X,
  FROST_NOVA_BURST_ORIGIN_Y,
  FROST_NOVA_BURST_TIME_SCALE,
  FROST_NOVA_FX_ANIM,
  FROST_NOVA_FX_TEXTURE,
  frostNovaBurstAnchorY,
  frostNovaBurstDisplaySize,
} from "../../content/frostNovaFxAssets";
import { PLAYER_FEET_BELOW_CENTER_WU } from "../../content/playerSpriteSheets";
import { spawnOneShotSpriteFx } from "./oneShotSpriteFx";

const DEPTH = DEFENSE_RENDER_DEPTH.playerCombatFx;

/** PVFX `ice/frost-nova` burst at blast centre (no MRPG shockwave flash). */
export function playFrostNovaBurstFx(
  scene: Phaser.Scene,
  centerX: number,
  centerY: number,
  blastRadiusPx: number,
  registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
): void {
  if (!frostNovaFxPackLoaded(scene)) return;
  assertFrostNovaFxReady(scene, "frost_nova");
  const { width, height } = frostNovaBurstDisplaySize(blastRadiusPx);
  const anchorY = frostNovaBurstAnchorY(
    centerY,
    worldUnit(PLAYER_FEET_BELOW_CENTER_WU, scene.registry),
  );
  const sprite = spawnOneShotSpriteFx(
    scene,
    {
      texture: FROST_NOVA_FX_TEXTURE.burst,
      anim: FROST_NOVA_FX_ANIM.burst,
      x: centerX,
      y: anchorY,
      depth: DEPTH,
      alpha: FROST_NOVA_BURST_ALPHA,
      width,
      height,
      originX: FROST_NOVA_BURST_ORIGIN_X,
      originY: FROST_NOVA_BURST_ORIGIN_Y,
    },
    registerWorldDraw,
  );
  sprite.anims.timeScale = FROST_NOVA_BURST_TIME_SCALE;
}
