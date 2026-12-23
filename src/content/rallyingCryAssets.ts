/**
 * Rallying Cry sprite strips under
 * `public/assets/sprites/rallying_cry/<direction>_<clip>.png`.
 * Each strip is 32x32 px per frame. Only south (faces down into the field)
 * and north (faces up into the field) are authored. A wall has one banner at
 * the gate center.
 */
export const RALLYING_CRY_ROOT = "assets/sprites/rallying_cry";
export const RALLYING_CRY_FRAME_SIZE = 32;

export const RALLYING_CRY_DIRECTIONS = ["south", "north"] as const;
export type RallyingCryDirection = (typeof RALLYING_CRY_DIRECTIONS)[number];

export const RALLYING_CRY_CLIPS = ["idle", "rally", "spent", "broken"] as const;
export type RallyingCryClip = (typeof RALLYING_CRY_CLIPS)[number];

/** Idle clip: 6 frames at 6 fps, 1.0 s loop. */
export const RALLYING_CRY_IDLE_FRAMES = 6;
export const RALLYING_CRY_IDLE_FPS = 6;
/** Rally clip: 8 frames at 10 fps, one-shot. */
export const RALLYING_CRY_RALLY_FRAMES = 8;
export const RALLYING_CRY_RALLY_FPS = 10;
/** Spent clip: one static frame once the once-per-night rally is used. */
export const RALLYING_CRY_SPENT_FRAMES = 1;
export const RALLYING_CRY_SPENT_FPS = 1;
/** Broken clip: one static frame while wall HP is 0. */
export const RALLYING_CRY_BROKEN_FRAMES = 1;

export const rallyingCryTextureKey = (
  direction: RallyingCryDirection,
  clip: RallyingCryClip,
): string => `rallying_cry_${direction}_${clip}`;

/** One spritesheet per direction and clip, queued at night start. */
export const RALLYING_CRY_SHEET_ASSETS = RALLYING_CRY_DIRECTIONS.flatMap(
  (direction) =>
    RALLYING_CRY_CLIPS.map((clip) => ({
      key: rallyingCryTextureKey(direction, clip),
      file: `${direction}_${clip}.png`,
      frameWidth: RALLYING_CRY_FRAME_SIZE,
      frameHeight: RALLYING_CRY_FRAME_SIZE,
    })),
);

/**
 * North-wall sprites face down into the field (`south`); south-wall sprites
 * face up into the field (`north`). The strips are not flipped at runtime.
 */
export function rallyingCryDirectionForWall(
  southWall: boolean,
): RallyingCryDirection {
  return southWall ? "north" : "south";
}
