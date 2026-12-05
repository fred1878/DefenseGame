import type Phaser from "phaser";

/**
 * The grain a shop material lays over its tab and chip faces, copied from the
 * mockup (`mockups/shop-redesign.html`): a 32px field of 2px blocks, seven
 * percent ink and seven percent light, so a flat pixel face reads as struck
 * steel or oiled wood instead of poured paint.
 *
 * The two cell lists are the mockup's own dither, as the top-left corner of each
 * 2×2 block inside the 32px tile (`x, y, x, y, …`), so a face here has exactly
 * the tooth it has there.
 */
const DARK_CELLS = [
  8, 0, 16, 0, 24, 0, 6, 2, 14, 2, 30, 2, 12, 4, 20, 4, 28, 4, 2, 6, 10, 6, 18,
  6, 0, 8, 16, 8, 24, 8, 6, 10, 14, 10, 22, 10, 4, 12, 20, 12, 28, 12, 2, 14,
  10, 14, 18, 14, 26, 14, 0, 16, 8, 16, 24, 16, 6, 18, 14, 18, 22, 18, 30, 18,
  4, 20, 12, 20, 28, 20, 10, 22, 18, 22, 26, 22, 0, 24, 8, 24, 16, 24, 14, 26,
  22, 26, 30, 26, 4, 28, 12, 28, 20, 28, 2, 30, 18, 30, 26, 30,
];

const LIGHT_CELLS = [
  4, 0, 12, 0, 20, 0, 28, 0, 2, 2, 10, 2, 18, 2, 26, 2, 0, 4, 8, 4, 16, 4, 24,
  4, 6, 6, 14, 6, 22, 6, 30, 6, 4, 8, 12, 8, 20, 8, 28, 8, 2, 10, 10, 10, 18,
  10, 26, 10, 0, 12, 8, 12, 16, 12, 24, 12, 6, 14, 14, 14, 22, 14, 30, 14, 4,
  16, 12, 16, 20, 16, 28, 16, 2, 18, 10, 18, 18, 18, 26, 18, 0, 20, 8, 20, 16,
  20, 24, 20, 6, 22, 14, 22, 22, 22, 30, 22, 4, 24, 12, 24, 20, 24, 28, 24, 2,
  26, 10, 26, 18, 26, 26, 26, 0, 28, 8, 28, 16, 28, 24, 28, 6, 30, 14, 30, 22,
  30, 30, 30,
];

/** Side of the repeating tile, in game pixels. */
const TILE = 32;
/** Block size and inks of the two passes, as the mockup paints them. */
const BLOCK = 2;
const DARK_INK = "rgba(28, 18, 6, 0.07)";
const LIGHT_INK = "rgba(255, 237, 196, 0.07)";

/**
 * One shared sheet the faces are cut from. The grain tiles from the face's own
 * top-left corner, so a `w`×`h` face is exactly the top-left `w`×`h` of a bigger
 * sheet: every tab and chip crops the same texture instead of baking (and
 * uploading to the GPU) a canvas of its own size. A Trader open used to pay for
 * six of those, one per distinct face; now it pays for one.
 */
const SHEET_KEY = "dg-grain-sheet";
const SHEET_W = 256;
const SHEET_H = 64;

/** Pixels of the face a texture from {@link grainTexture} must be cropped to. */
export function grainCrop(
  key: string,
  w: number,
  h: number,
): { w: number; h: number } | null {
  if (key !== SHEET_KEY) return null;
  return { w: Math.max(1, Math.round(w)), h: Math.max(1, Math.round(h)) };
}

/** The dither laid over a `width`×`height` canvas, tile by tile from 0,0. */
function paintGrain(
  ctx: { fillStyle: unknown; fillRect: (...a: number[]) => void },
  width: number,
  height: number,
): void {
  const pass = (
    ink: string,
    cells: readonly number[],
    tx: number,
    ty: number,
  ): void => {
    ctx.fillStyle = ink;
    for (let i = 0; i < cells.length; i += 2) {
      ctx.fillRect(tx + cells[i]!, ty + cells[i + 1]!, BLOCK, BLOCK);
    }
  };
  // One tile per 32px step across the face; the canvas clips the last column
  // and row, so the tooth reaches both edges.
  for (let ty = 0; ty < height; ty += TILE) {
    for (let tx = 0; tx < width; tx += TILE) {
      pass(DARK_INK, DARK_CELLS, tx, ty);
      pass(LIGHT_INK, LIGHT_CELLS, tx, ty);
    }
  }
}

/**
 * The same sheet, cheaper: one tile painted block by block, then stamped across
 * the rest. No block crosses a tile edge, so a stamp is pixel-for-pixel what
 * painting that tile again would give (and the sheet costs 114 fills, not
 * thousands, on the open that bakes it).
 */
function paintGrainStamped(
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
): void {
  paintGrain(ctx, Math.min(TILE, width), Math.min(TILE, height));
  for (let ty = 0; ty < height; ty += TILE) {
    for (let tx = 0; tx < width; tx += TILE) {
      if (tx === 0 && ty === 0) continue;
      ctx.drawImage(canvas, 0, 0, TILE, TILE, tx, ty, TILE, TILE);
    }
  }
}

/** Bakes `key` at `width`×`height`; false on a scene that cannot make a canvas. */
function bake(
  scene: Phaser.Scene,
  key: string,
  width: number,
  height: number,
): boolean {
  // A canvas painted before it is handed over uploads once; `createCanvas`
  // uploads it blank and again on `refresh()`, which is a third of a Trader
  // open's texture work on its own.
  if (
    typeof scene.textures.addCanvas === "function" &&
    typeof document !== "undefined"
  ) {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    // A DOM without a real 2D context (a headless test's stub) falls through to
    // the scene's own `createCanvas`, as before.
    if (ctx && typeof ctx.fillRect === "function") {
      // A face smaller than a tile would stamp past its own edge: paint it whole.
      if (
        width >= TILE &&
        height >= TILE &&
        typeof ctx.drawImage === "function"
      ) {
        paintGrainStamped(canvas, ctx, width, height);
      } else {
        paintGrain(ctx, width, height);
      }
      if (scene.textures.addCanvas(key, canvas)) return true;
    }
  }
  if (typeof scene.textures.createCanvas !== "function") return false;
  const tex = scene.textures.createCanvas(key, width, height);
  const ctx = tex?.getContext();
  if (!tex || !ctx) return false;
  paintGrain(ctx, width, height);
  tex.refresh();
  return true;
}

/**
 * Canvas texture of the grain for a `w`×`h` face, or null on a scene without a
 * canvas (the headless test scene, a cold open): the face then stays flat rather
 * than the panel failing to build. Faces that fit the shared sheet get its key
 * (crop the image with {@link grainCrop}); a larger one gets a texture of its
 * own size.
 */
export function grainTexture(
  scene: Phaser.Scene,
  w: number,
  h: number,
): string | null {
  const width = Math.max(1, Math.round(w));
  const height = Math.max(1, Math.round(h));
  const shared = width <= SHEET_W && height <= SHEET_H;
  const key = shared ? SHEET_KEY : `dg-grain-${width}x${height}`;
  if (scene.textures.exists(key)) return key;
  const ok = shared
    ? bake(scene, key, SHEET_W, SHEET_H)
    : bake(scene, key, width, height);
  return ok ? key : null;
}
