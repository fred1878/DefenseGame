import { DEFENSE_RENDER_DEPTH } from "../../config";
import {
  assertPvfxClipReady,
  PVFX_ANIM,
  PVFX_TEXTURE,
} from "../../content/combatPvfxAssets";
import { worldDisplayPx } from "../../config/worldScale";
import { spawnOneShotSpriteFx } from "./oneShotSpriteFx";

const DEPTH = DEFENSE_RENDER_DEPTH.playerCombatFx;

/** PVFX `arcane/blink-out` source cell (manifest `source_size`). */
const BLINK_OUT_SOURCE_W = 64;
const BLINK_OUT_SOURCE_H = 80;
/** Gameplay pivot from packed manifest. */
const BLINK_OUT_ORIGIN_X = 32 / BLINK_OUT_SOURCE_W;
const BLINK_OUT_ORIGIN_Y = 72 / BLINK_OUT_SOURCE_H;

const BLINK_OUT_DISPLAY_W_PX = 80;
const BLINK_OUT_ALPHA = 0.95;

/** PVFX `arcane/blink-dash` source cell. */
const BLINK_DASH_SOURCE_W = 128;
const BLINK_DASH_SOURCE_H = 48;
const BLINK_DASH_ORIGIN_X = 64 / BLINK_DASH_SOURCE_W;
const BLINK_DASH_ORIGIN_Y = 24 / BLINK_DASH_SOURCE_H;

const BLINK_DASH_DISPLAY_W_PX = 112;
const BLINK_DASH_ALPHA = 0.95;

function blinkOutDisplaySize(registry: Phaser.Data.DataManager) {
  const w = worldDisplayPx(BLINK_OUT_DISPLAY_W_PX, registry);
  const h = w * (BLINK_OUT_SOURCE_H / BLINK_OUT_SOURCE_W);
  return { width: w, height: h };
}

function blinkDashDisplaySize(registry: Phaser.Data.DataManager) {
  const w = worldDisplayPx(BLINK_DASH_DISPLAY_W_PX, registry);
  const h = w * (BLINK_DASH_SOURCE_H / BLINK_DASH_SOURCE_W);
  return { width: w, height: h };
}

/** Fast arcane flash when blink departs (caster origin). */
export function playBlinkDepartFx(
  scene: Phaser.Scene,
  worldX: number,
  worldY: number,
  registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
): void {
  if (!scene.textures.exists(PVFX_TEXTURE.blinkOut)) return;
  assertPvfxClipReady(
    scene,
    PVFX_TEXTURE.blinkOut,
    PVFX_ANIM.blinkOut,
    "blink depart",
  );
  const size = blinkOutDisplaySize(scene.registry);
  spawnOneShotSpriteFx(
    scene,
    {
      texture: PVFX_TEXTURE.blinkOut,
      anim: PVFX_ANIM.blinkOut,
      x: worldX,
      y: worldY,
      depth: DEPTH,
      alpha: BLINK_OUT_ALPHA,
      width: size.width,
      height: size.height,
      originX: BLINK_OUT_ORIGIN_X,
      originY: BLINK_OUT_ORIGIN_Y,
    },
    registerWorldDraw,
  );
}

/** Fast arcane flash when blink lands (destination tile). */
export function playBlinkArriveFx(
  scene: Phaser.Scene,
  worldX: number,
  worldY: number,
  registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
): void {
  if (!scene.textures.exists(PVFX_TEXTURE.blinkDash)) return;
  assertPvfxClipReady(
    scene,
    PVFX_TEXTURE.blinkDash,
    PVFX_ANIM.blinkDash,
    "blink arrive",
  );
  const size = blinkDashDisplaySize(scene.registry);
  spawnOneShotSpriteFx(
    scene,
    {
      texture: PVFX_TEXTURE.blinkDash,
      anim: PVFX_ANIM.blinkDash,
      x: worldX,
      y: worldY,
      depth: DEPTH,
      alpha: BLINK_DASH_ALPHA,
      width: size.width,
      height: size.height,
      originX: BLINK_DASH_ORIGIN_X,
      originY: BLINK_DASH_ORIGIN_Y,
    },
    registerWorldDraw,
  );
}
