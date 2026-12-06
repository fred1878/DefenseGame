import { DEFENSE_RENDER_DEPTH } from "../../config";
import {
  assertFrostNovaFxReady,
  FROST_NOVA_BURST_ALPHA,
  FROST_NOVA_FX_ANIM,
  FROST_NOVA_FX_TEXTURE,
  frostNovaBurstDisplaySize,
} from "../../content/frostNovaFxAssets";
import { spawnOneShotSpriteFx } from "./oneShotSpriteFx";

const DEPTH = DEFENSE_RENDER_DEPTH.playerCombatFx;

/** Autosprite frost nova burst at blast centre (replaces MRPG shockwave flash). */
export function playFrostNovaBurstFx(
  scene: Phaser.Scene,
  centerX: number,
  centerY: number,
  blastRadiusPx: number,
  registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
): void {
  assertFrostNovaFxReady(scene, "frost_nova");
  const { width, height } = frostNovaBurstDisplaySize(blastRadiusPx);
  spawnOneShotSpriteFx(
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
      originX: 0.5,
      originY: 0.5,
    },
    registerWorldDraw,
  );
}
