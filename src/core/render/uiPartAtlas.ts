import type Phaser from "phaser";
import { UI_PART_ATLAS_KEY, uiPartKey } from "../../content/uiParts";
import { UI_PART_FRAME_LIST } from "../../content/uiPartsAtlas";
import { configurePixelArtTexture } from "./pixelArtTextures";

/** Makes an offscreen canvas; injectable so the node tests need no DOM. */
export type UiPartCanvasFactory = (
  width: number,
  height: number,
) => HTMLCanvasElement;

function domCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

/**
 * Cut the parts out of the one UI sheet into their own textures, so every
 * caller keeps `uiPartKey(name)` and no draw code changes. The boot requests
 * 41 tiny PNGs otherwise; this costs one file and a canvas each, the same 41
 * textures the game already drew from.
 *
 * A no-op before the sheet loads (tests, early boot), so callers need no guard.
 */
export function sliceUiPartAtlas(
  scene: Phaser.Scene,
  makeCanvas: UiPartCanvasFactory = domCanvas,
): void {
  const textures = scene.textures;
  if (!textures?.exists?.(UI_PART_ATLAS_KEY)) return;
  // `loader.image` loads an HTMLImageElement; the cast keeps the other
  // source kinds Phaser allows out of the drawImage call.
  const atlas = textures
    .get(UI_PART_ATLAS_KEY)
    .getSourceImage() as unknown as CanvasImageSource;
  for (const [name, x, y, w, h] of UI_PART_FRAME_LIST) {
    const key = uiPartKey(name);
    if (textures.exists(key)) continue;
    const canvas = makeCanvas(w, h);
    const ctx = canvas.getContext("2d");
    // No 2D context means no crop; the caller's vector fallback still draws.
    if (!ctx) continue;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(atlas, x, y, w, h, 0, 0, w, h);
    textures.addCanvas(key, canvas);
    configurePixelArtTexture(scene, key);
  }
}
