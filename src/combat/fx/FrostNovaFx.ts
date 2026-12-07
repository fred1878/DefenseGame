import { DEFENSE_RENDER_DEPTH } from "../../config";
import {
  assertFrostNovaFxReady,
  FROST_NOVA_BURST_ALPHA,
  FROST_NOVA_BURST_ORIGIN_X,
  FROST_NOVA_BURST_ORIGIN_Y,
  FROST_NOVA_BURST_TIME_SCALE,
  FROST_NOVA_FX_ANIM,
  FROST_NOVA_FX_TEXTURE,
  frostNovaBurstDisplaySize,
} from "../../content/frostNovaFxAssets";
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
  assertFrostNovaFxReady(scene, "frost_nova");
  const { width, height } = frostNovaBurstDisplaySize(blastRadiusPx);
  const sprite = spawnOneShotSpriteFx(
    scene,
    {
      texture: FROST_NOVA_FX_TEXTURE.burst,
      anim: FROST_NOVA_FX_ANIM.burst,
      x: centerX,
      y: centerY,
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
