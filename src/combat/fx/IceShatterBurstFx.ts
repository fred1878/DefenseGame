import type Phaser from "phaser";
import { DEFENSE_RENDER_DEPTH } from "../../config";
import {
  PVFX_ANIM,
  PVFX_ICE_SHATTER_ASPECT,
  PVFX_TEXTURE,
} from "../../content/combatPvfxAssets";
import { spawnOneShotSpriteFx } from "./oneShotSpriteFx";
import { fxTextureGuard } from "../../content/fxGuard";
import { worldDisplayPx } from "../../config/worldScale";

const ICE_SHATTER_FX_DEPTH = DEFENSE_RENDER_DEPTH.playerCombatFx;

/** Three bursts in a tight cluster, shared by the cold casts. */
const BURST_OFFSETS = [
  { dx: -14, dy: -12 },
  { dx: 16, dy: 2 },
  { dx: -6, dy: 16 },
] as const;
const BURST_SIZE_PX = 96;
const BURST_ALPHA = 0.95;

/**
 * Short ice shatter cluster in the cold cone's style: the same
 * `ice/ice-shatter` sheet and normal blend mode. Deep Freeze plays it on its
 * target; Ice Wall plays it at the caster as the wall forms.
 */
export function playIceShatterBursts(
  scene: Phaser.Scene,
  x: number,
  y: number,
  registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
): void {
  if (!fxTextureGuard(scene, [PVFX_TEXTURE.iceShatter], "IceShatterBurstFx"))
    return;
  const actor = worldDisplayPx(1, scene.registry);
  for (const { dx, dy } of BURST_OFFSETS) {
    spawnOneShotSpriteFx(
      scene,
      {
        texture: PVFX_TEXTURE.iceShatter,
        anim: PVFX_ANIM.iceShatterRelease,
        x: x + dx * actor,
        y: y + dy * actor,
        depth: ICE_SHATTER_FX_DEPTH,
        alpha: BURST_ALPHA,
        width: BURST_SIZE_PX * actor,
        height: BURST_SIZE_PX * PVFX_ICE_SHATTER_ASPECT * actor,
        blendMode: null,
      },
      registerWorldDraw,
    );
  }
}
