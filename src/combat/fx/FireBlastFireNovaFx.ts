import { DEFENSE_RENDER_DEPTH } from "../../config";
import {
  assertFireBlastFxReady,
  fireBlastFxPackLoaded,
  FIRE_BLAST_BURST_ALPHA,
  FIRE_BLAST_BURST_ORIGIN_X,
  FIRE_BLAST_BURST_ORIGIN_Y,
  FIRE_BLAST_FX_ANIM,
  FIRE_BLAST_FX_TEXTURE,
  fireBlastBurstDisplaySize,
} from "../../content/fireBlastFxAssets";
import { spawnOneShotSpriteFx } from "./oneShotSpriteFx";

const DEPTH = DEFENSE_RENDER_DEPTH.playerCombatFx;

/** PVFX `explosions/fire-nova` at ground aim; no MRPG shockwave flash. */
export function playFireBlastFireNovaFx(
  scene: Phaser.Scene,
  centerX: number,
  centerY: number,
  blastRadiusPx: number,
  registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
): void {
  if (!fireBlastFxPackLoaded(scene)) return;
  assertFireBlastFxReady(scene, "fire_blast");
  const { width, height } = fireBlastBurstDisplaySize(blastRadiusPx);
  spawnOneShotSpriteFx(
    scene,
    {
      texture: FIRE_BLAST_FX_TEXTURE.burst,
      anim: FIRE_BLAST_FX_ANIM.burst,
      x: centerX,
      y: centerY,
      depth: DEPTH,
      alpha: FIRE_BLAST_BURST_ALPHA,
      width,
      height,
      originX: FIRE_BLAST_BURST_ORIGIN_X,
      originY: FIRE_BLAST_BURST_ORIGIN_Y,
    },
    registerWorldDraw,
  );
}
