import type Phaser from "phaser";

export type DarkAgesBarColors = {
  /** Fill body. */
  fill: number;
  /** Lit top rows of the fill. */
  lit: number;
};

/** Enemy nameplate red. */
export const BAR_RED: DarkAgesBarColors = { fill: 0x9f1d1d, lit: 0xe0483e };
/** Structure bars: warm amber so they never read as an enemy's HP. */
export const BAR_AMBER: DarkAgesBarColors = { fill: 0x9a6a14, lit: 0xe8b64c };
/** Ally bars: cool green so they read friendly beside enemy red. */
export const BAR_ALLY: DarkAgesBarColors = { fill: 0x2f6b3a, lit: 0x7bcf8e };

/**
 * Dark Ages-style bar shared by nameplates and structures: dark trough, tinted
 * fill with a lit top row, gold rim and end caps. `x0, y0` is the top-left of
 * the trough (the caps sit outside it).
 */
export function drawDarkAgesBar(
  g: Phaser.GameObjects.Graphics,
  x0: number,
  y0: number,
  w: number,
  h: number,
  ratio: number,
  colors: DarkAgesBarColors = BAR_RED,
): void {
  g.clear();
  g.fillStyle(0x1c0d0b, 0.95);
  g.fillRect(x0, y0, w, h);
  const fillW = Math.round(Math.max(0, Math.min(1, ratio)) * (w - 4));
  if (fillW > 0) {
    g.fillStyle(colors.fill, 1);
    g.fillRect(x0 + 2, y0 + 2, fillW, h - 4);
    g.fillStyle(colors.lit, 1);
    g.fillRect(x0 + 2, y0 + 2, fillW, 2);
  }
  g.lineStyle(1, 0x0b0806, 1);
  g.strokeRect(x0 - 1.5, y0 - 1.5, w + 3, h + 3);
  g.lineStyle(1, 0xb08a4a, 1);
  g.strokeRect(x0 + 0.5, y0 + 0.5, w - 1, h - 1);
  g.lineStyle(2, 0xd8b45c, 1);
  g.strokeRect(x0 - 3, y0 + h / 2 - 2, 3, 4);
  g.strokeRect(x0 + w, y0 + h / 2 - 2, 3, 4);
}
