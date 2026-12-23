/**
 * Witchfire Braziers sprite strips under
 * `public/assets/sprites/witchfire_braziers/<direction>_<clip>.png`.
 * Each strip is 32x32 px per frame. Only south (faces down into the field)
 * and north (faces up into the field) are authored. Both wall wings share the
 * same strips.
 */
export const WITCHFIRE_BRAZIERS_ROOT = "assets/sprites/witchfire_braziers";
export const WITCHFIRE_BRAZIERS_FRAME_SIZE = 32;

export const WITCHFIRE_BRAZIERS_DIRECTIONS = ["south", "north"] as const;
export type WitchfireBraziersDirection =
  (typeof WITCHFIRE_BRAZIERS_DIRECTIONS)[number];

export const WITCHFIRE_BRAZIERS_CLIPS = ["idle", "burst", "broken"] as const;
export type WitchfireBraziersClip = (typeof WITCHFIRE_BRAZIERS_CLIPS)[number];

/** Idle clip: 6 frames at 8 fps, 0.75 s loop. */
export const WITCHFIRE_BRAZIERS_IDLE_FRAMES = 6;
export const WITCHFIRE_BRAZIERS_IDLE_FPS = 8;
/** Burst clip: 6 frames at 12 fps, one-shot. */
export const WITCHFIRE_BRAZIERS_BURST_FRAMES = 6;
export const WITCHFIRE_BRAZIERS_BURST_FPS = 12;
/** Broken clip: one static frame while wall HP is 0. */
export const WITCHFIRE_BRAZIERS_BROKEN_FRAMES = 1;

export const witchfireBraziersTextureKey = (
  direction: WitchfireBraziersDirection,
  clip: WitchfireBraziersClip,
): string => `witchfire_braziers_${direction}_${clip}`;

/** One spritesheet per direction and clip, queued at night start. */
export const WITCHFIRE_BRAZIERS_SHEET_ASSETS =
  WITCHFIRE_BRAZIERS_DIRECTIONS.flatMap((direction) =>
    WITCHFIRE_BRAZIERS_CLIPS.map((clip) => ({
      key: witchfireBraziersTextureKey(direction, clip),
      file: `${direction}_${clip}.png`,
      frameWidth: WITCHFIRE_BRAZIERS_FRAME_SIZE,
      frameHeight: WITCHFIRE_BRAZIERS_FRAME_SIZE,
    })),
  );

/**
 * North-wall sprites face down into the field (`south`); south-wall sprites
 * face up into the field (`north`). The strips are not flipped at runtime.
 */
export function witchfireBraziersDirectionForWall(
  southWall: boolean,
): WitchfireBraziersDirection {
  return southWall ? "north" : "south";
}
