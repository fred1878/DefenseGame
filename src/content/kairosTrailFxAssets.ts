import type Phaser from "phaser";
import { createFrameAnim } from "./frameAnimations";

/**
 * Echo Step trail art: "Frozen Ground Patch Loop" by vinish.dev (CC BY 4.0),
 * 64 frames at 30 fps under `public/assets/combat/fx/vinish/`.
 * See the LICENSE-NOTE beside it.
 */
export const KAIROS_TRAIL_FX_KEY = "fx_kairos_frost_trail";
export const KAIROS_TRAIL_FX_ANIM = "kairos_frost_trail_loop";
export const KAIROS_TRAIL_FX_ROOT = "assets/combat/fx/vinish";

export const KAIROS_TRAIL_FX_FRAME_COUNT = 64;
const KAIROS_TRAIL_FX_FRAME_RATE = 30;

export const KAIROS_TRAIL_FX_ASSETS = [
  {
    key: KAIROS_TRAIL_FX_KEY,
    file: "frost-ground-loop.png",
    frameWidth: 64,
    frameHeight: 64,
  },
] as const;

/** One dot's alpha at full life; dots overlap into a trail, so it stays thin. */
export const KAIROS_TRAIL_FX_ALPHA = 0.6;
/** Cold time-blue tint: the sheet is neutral white, the talent is Kairos. */
export const KAIROS_TRAIL_FX_TINT = 0xbfe6ff;
/**
 * The frost art does not fill its 64 px cell: across all frames the opaque
 * patch spans 45×17 px (x 7-51, y 30-46).
 */
export const KAIROS_TRAIL_FX_VISIBLE_WIDTH_SHARE = 45 / 64;
/** Visible patch centre in the cell (y 30-46), so the patch can sit on a dot. */
export const KAIROS_TRAIL_FX_VISIBLE_CENTER_Y_SHARE = 38 / 64;

/**
 * Sprite size and downward shift that put the visible patch on one trail dot:
 * its width equals the slow area's diameter and its centre sits on the dot.
 */
export function kairosTrailSpriteGeometry(slowRadiusPx: number): {
  size: number;
  offsetY: number;
} {
  const size = (slowRadiusPx * 2) / KAIROS_TRAIL_FX_VISIBLE_WIDTH_SHARE;
  return {
    size,
    offsetY: (KAIROS_TRAIL_FX_VISIBLE_CENTER_Y_SHARE - 0.5) * size,
  };
}

export function registerKairosTrailFxAnimations(scene: Phaser.Scene): void {
  createFrameAnim(
    scene,
    KAIROS_TRAIL_FX_ANIM,
    KAIROS_TRAIL_FX_KEY,
    0,
    KAIROS_TRAIL_FX_FRAME_COUNT - 1,
    KAIROS_TRAIL_FX_FRAME_RATE,
    -1,
  );
}
