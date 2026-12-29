import { DEFENSE_RENDER_DEPTH } from "../../config";
import { PVFX_ANIM, PVFX_TEXTURE } from "../../content/combatPvfxAssets";
import { worldDisplayPx } from "../../config/worldScale";
import { spawnOneShotSpriteFx } from "./oneShotSpriteFx";
import { fxTextureGuard } from "../../content/fxGuard";

const DEPTH = DEFENSE_RENDER_DEPTH.playerCombatFx;

const CRIT_HIT_DISPLAY_W_PX = 96;
const CRIT_HIT_DISPLAY_H_PX = 80;
const CRIT_HIT_ALPHA = 0.95;

/**
 * PVFX `impacts/crit-hit` when bruiser melee connects with the player.
 * TODO: reuse this clip when player melee can crit (feature not shipped).
 */
export function playBruiserMeleeCritHitOnPlayerFx(
  scene: Phaser.Scene,
  worldX: number,
  worldY: number,
  registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
): void {
  if (!fxTextureGuard(scene, [PVFX_TEXTURE.critHit], "BruiserPlayerCritHitFx"))
    return;
  const reg = scene.registry;
  spawnOneShotSpriteFx(
    scene,
    {
      texture: PVFX_TEXTURE.critHit,
      anim: PVFX_ANIM.critHit,
      x: worldX,
      y: worldY,
      depth: DEPTH,
      alpha: CRIT_HIT_ALPHA,
      width: worldDisplayPx(CRIT_HIT_DISPLAY_W_PX, reg),
      height: worldDisplayPx(CRIT_HIT_DISPLAY_H_PX, reg),
    },
    registerWorldDraw,
  );
}
