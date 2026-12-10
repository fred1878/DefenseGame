import { DEFENSE_RENDER_DEPTH } from "../../config";
import {
  registerSmokeFxAnimations,
  SMOKE_FX_A_ALPHA,
  SMOKE_FX_A_DISPLAY_H_PX,
  SMOKE_FX_A_DISPLAY_W_PX,
  SMOKE_FX_ANIM,
  SMOKE_FX_TEXTURE,
  smokeFxPackLoaded,
} from "../../content/smokeFxAssets";
import { worldDisplayPx } from "../../config/worldScale";
import { spawnOneShotSpriteFx } from "./oneShotSpriteFx";

const DEPTH = DEFENSE_RENDER_DEPTH.enemyCombatFx;

/**
 * One-shot Smoke A at the world position where the charger begins its dash windup.
 * Stays fixed (not parented). `flipX` when charge heads left; no rotation.
 */
export function spawnChargerChargeStartSmokeFx(
  scene: Phaser.Scene,
  worldX: number,
  worldY: number,
  flipX: boolean,
  registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
): void {
  // The smoke sheets are deferred art: a dash can start before they land.
  // The kickoff dust is cosmetic, so a missing pack skips it, never throws.
  if (!smokeFxPackLoaded(scene)) return;
  registerSmokeFxAnimations(scene);
  if (!scene.anims.exists(SMOKE_FX_ANIM.chargeStart)) return;

  const reg = scene.registry;
  spawnOneShotSpriteFx(
    scene,
    {
      texture: SMOKE_FX_TEXTURE.smokeA,
      anim: SMOKE_FX_ANIM.chargeStart,
      x: worldX,
      y: worldY,
      depth: DEPTH,
      alpha: SMOKE_FX_A_ALPHA,
      width: worldDisplayPx(SMOKE_FX_A_DISPLAY_W_PX, reg),
      height: worldDisplayPx(SMOKE_FX_A_DISPLAY_H_PX, reg),
      flipX,
      blendMode: null,
    },
    registerWorldDraw,
  );
}
