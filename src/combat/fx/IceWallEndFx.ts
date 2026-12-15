import { DEFENSE_RENDER_DEPTH } from "../../config";
import {
  assertIceCombatFxReady,
  ICE_FX_ANIM,
  ICE_FX_ROOT_ALPHA,
  ICE_FX_ROOT_DISPLAY_PX,
  ICE_FX_TEXTURE,
} from "../../content/iceFxAssets";
import { spawnOneShotSpriteFx } from "./oneShotSpriteFx";

const DEPTH = DEFENSE_RENDER_DEPTH.obstacleBlock;

/** Ice VFX 2 Ending (from frame 6) at wall segment center — spawn and timeout share the trim. */
function playIceWallSegmentSurfaceFx(
  scene: Phaser.Scene,
  worldX: number,
  worldY: number,
  context: string,
  registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
): void {
  assertIceCombatFxReady(scene, context);
  spawnOneShotSpriteFx(
    scene,
    {
      texture: ICE_FX_TEXTURE.rootEnding,
      anim: ICE_FX_ANIM.wallEnding,
      x: worldX,
      y: worldY,
      depth: DEPTH + 0.5,
      alpha: ICE_FX_ROOT_ALPHA,
      width: ICE_FX_ROOT_DISPLAY_PX,
      height: ICE_FX_ROOT_DISPLAY_PX,
    },
    registerWorldDraw,
  );
}

/** Ice VFX 2 Ending when a new ice_wall obstacle block appears. */
export function playIceWallSegmentSpawnFx(
  scene: Phaser.Scene,
  worldX: number,
  worldY: number,
  registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
): void {
  playIceWallSegmentSurfaceFx(
    scene,
    worldX,
    worldY,
    "ice_wall segment spawn",
    registerWorldDraw,
  );
}

/** Ice VFX 2 Ending on ice_wall segment timeout (trimmed strip from frame 5). */
export function playIceWallSegmentEndFx(
  scene: Phaser.Scene,
  worldX: number,
  worldY: number,
  registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
): void {
  playIceWallSegmentSurfaceFx(
    scene,
    worldX,
    worldY,
    "ice_wall segment end",
    registerWorldDraw,
  );
}
