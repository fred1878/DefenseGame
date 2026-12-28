import { DEFENSE_RENDER_DEPTH } from "../../config";
import {
  registerSmokeFxAnimations,
  SMOKE_FX_ANIM,
  SMOKE_FX_B_ALPHA,
  SMOKE_FX_B_DISPLAY_PX,
  SMOKE_FX_TEXTURE,
} from "../../content/smokeFxAssets";
import { worldDisplayPx, worldUnit } from "../../config/worldScale";
import { spawnOneShotSpriteFx } from "./oneShotSpriteFx";

const DEPTH = DEFENSE_RENDER_DEPTH.enemyCombatFx;

/** One-shot Smoke B at lobber payload ground impact; sized to authored blast radius. */
export function spawnLobberGroundImpactSmokeFx(
  scene: Phaser.Scene,
  worldX: number,
  worldY: number,
  blastRadiusWu: number,
  impactVfxBlastMul: number,
  registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
): void {
  if (!scene.textures.exists(SMOKE_FX_TEXTURE.smokeB)) return;
  registerSmokeFxAnimations(scene);
  if (!scene.anims.exists(SMOKE_FX_ANIM.lobImpact)) {
    throw new Error(
      `Lobber impact smoke: animation ${SMOKE_FX_ANIM.lobImpact} not registered`,
    );
  }

  const reg = scene.registry;
  const blastRadiusPx = worldUnit(blastRadiusWu, reg);
  const display = Math.max(
    blastRadiusPx * impactVfxBlastMul,
    worldDisplayPx(SMOKE_FX_B_DISPLAY_PX, reg),
  );
  spawnOneShotSpriteFx(
    scene,
    {
      texture: SMOKE_FX_TEXTURE.smokeB,
      anim: SMOKE_FX_ANIM.lobImpact,
      x: worldX,
      y: worldY,
      depth: DEPTH,
      alpha: SMOKE_FX_B_ALPHA,
      width: display,
      height: display,
      blendMode: null,
    },
    registerWorldDraw,
  );
}
