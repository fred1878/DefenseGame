/**
 * Ward Stones sprite strips under
 * `public/assets/sprites/ward_stones/<direction>_<clip>.png`.
 * Each strip is 32x32 px per frame. Only south (faces down into the field)
 * and north (faces up into the field) are authored. Both wall wings share the
 * same strips.
 */
export const WARD_STONES_ROOT = "assets/sprites/ward_stones";
export const WARD_STONES_FRAME_SIZE = 32;

export const WARD_STONES_DIRECTIONS = ["south", "north"] as const;
export type WardStonesDirection = (typeof WARD_STONES_DIRECTIONS)[number];

export const WARD_STONES_CLIPS = ["idle", "proc", "broken"] as const;
export type WardStonesClip = (typeof WARD_STONES_CLIPS)[number];

/** Idle clip: 4 frames at 3 fps, about 1.33 s loop. */
export const WARD_STONES_IDLE_FRAMES = 4;
export const WARD_STONES_IDLE_FPS = 3;
/** Proc clip: 5 frames at 14 fps, one-shot. */
export const WARD_STONES_PROC_FRAMES = 5;
export const WARD_STONES_PROC_FPS = 14;
/** Broken clip: one static frame while wall HP is 0. */
export const WARD_STONES_BROKEN_FRAMES = 1;

export const wardStonesTextureKey = (
  direction: WardStonesDirection,
  clip: WardStonesClip,
): string => `ward_stones_${direction}_${clip}`;

/** One spritesheet per direction and clip, queued at night start. */
export const WARD_STONES_SHEET_ASSETS = WARD_STONES_DIRECTIONS.flatMap(
  (direction) =>
    WARD_STONES_CLIPS.map((clip) => ({
      key: wardStonesTextureKey(direction, clip),
      file: `${direction}_${clip}.png`,
      frameWidth: WARD_STONES_FRAME_SIZE,
      frameHeight: WARD_STONES_FRAME_SIZE,
    })),
);

/**
 * North-wall sprites face down into the field (`south`); south-wall sprites
 * face up into the field (`north`). The strips are not flipped at runtime.
 */
export function wardStonesDirectionForWall(
  southWall: boolean,
): WardStonesDirection {
  return southWall ? "north" : "south";
}
