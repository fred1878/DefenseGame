import { DEFENSE_RENDER_DEPTH } from "../../config";
import { PVFX_ANIM, PVFX_TEXTURE } from "../../content/combatPvfxAssets";
import { worldDisplayPx } from "../../config/worldScale";
import { spawnOneShotSpriteFx } from "./oneShotSpriteFx";
import { fxTextureGuard } from "../../content/fxGuard";

const DEPTH = DEFENSE_RENDER_DEPTH.playerCombatFx;

const SHADOW_CAST_DISPLAY_PX = 72;
const SHADOW_CAST_ALPHA = 0.92;

/** PVFX `shadow/shadow-cast` when the player enters shadowform. */
export function playShadowformCastFx(
  scene: Phaser.Scene,
  worldX: number,
  worldY: number,
  registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
): void {
  if (!fxTextureGuard(scene, [PVFX_TEXTURE.shadowCast], "ShadowformCastFx"))
    return;
  const display = worldDisplayPx(SHADOW_CAST_DISPLAY_PX, scene.registry);
  spawnOneShotSpriteFx(
    scene,
    {
      texture: PVFX_TEXTURE.shadowCast,
      anim: PVFX_ANIM.shadowCast,
      x: worldX,
      y: worldY,
      depth: DEPTH,
      alpha: SHADOW_CAST_ALPHA,
      width: display,
      height: display,
    },
    registerWorldDraw,
  );
}
