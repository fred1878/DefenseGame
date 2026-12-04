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
 * Canvas texture of the grain tiled over a `w`×`h` face, or null on a scene
 * without a canvas (the headless test scene, a cold open): the face then stays
 * flat rather than the panel failing to build.
 */
export function grainTexture(
  scene: Phaser.Scene,
  w: number,
  h: number,
): string | null {
  const width = Math.max(1, Math.round(w));
  const height = Math.max(1, Math.round(h));
  const key = `dg-grain-${width}x${height}`;
  if (scene.textures.exists(key)) return key;
  if (typeof scene.textures.createCanvas !== "function") return null;
  const tex = scene.textures.createCanvas(key, width, height);
  const ctx = tex?.getContext();
  if (!tex || !ctx) return null;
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
  tex.refresh();
  return key;
}
