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
  if (!smokeFxPackLoaded(scene)) {
    throw new Error(
      "Charger charge smoke: Smoke A texture missing (fx_smoke_vfx_a)",
    );
  }
  registerSmokeFxAnimations(scene);
  if (!scene.anims.exists(SMOKE_FX_ANIM.chargeStart)) {
    throw new Error(
      `Charger charge smoke: animation ${SMOKE_FX_ANIM.chargeStart} not registered`,
    );
  }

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
