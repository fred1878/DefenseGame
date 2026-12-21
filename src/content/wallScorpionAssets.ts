/**
 * Wall Scorpion sprite strips under
 * `public/assets/sprites/wall_scorpion/<direction>_<clip>.png`.
 * Each strip is 32x32 px per frame. Only south (faces down into the field)
 * and north (faces up into the field) are authored. Both wall wings share the
 * same strips.
 */
export const WALL_SCORPION_ROOT = "assets/sprites/wall_scorpion";
export const WALL_SCORPION_FRAME_SIZE = 32;

export const WALL_SCORPION_DIRECTIONS = ["south", "north"] as const;
export type WallScorpionDirection = (typeof WALL_SCORPION_DIRECTIONS)[number];

export const WALL_SCORPION_CLIPS = ["idle", "fire"] as const;
export type WallScorpionClip = (typeof WALL_SCORPION_CLIPS)[number];

/** Idle clip: 6 frames at 6 fps, 1.0 s loop. */
export const WALL_SCORPION_IDLE_FRAMES = 6;
export const WALL_SCORPION_IDLE_FPS = 6;
/** Fire clip: 5 frames at 12 fps, one-shot. */
export const WALL_SCORPION_FIRE_FRAMES = 5;
export const WALL_SCORPION_FIRE_FPS = 12;

export const wallScorpionTextureKey = (
  direction: WallScorpionDirection,
  clip: WallScorpionClip,
): string => `wall_scorpion_${direction}_${clip}`;

/** One spritesheet per direction and clip, queued at night start. */
export const WALL_SCORPION_SHEET_ASSETS = WALL_SCORPION_DIRECTIONS.flatMap(
  (direction) =>
    WALL_SCORPION_CLIPS.map((clip) => ({
      key: wallScorpionTextureKey(direction, clip),
      file: `${direction}_${clip}.png`,
      frameWidth: WALL_SCORPION_FRAME_SIZE,
      frameHeight: WALL_SCORPION_FRAME_SIZE,
    })),
);

/**
 * North-wall sprites face down into the field (`south`); south-wall sprites
 * face up into the field (`north`). The strips are not flipped at runtime.
 */
export function wallScorpionDirectionForWall(
  southWall: boolean,
): WallScorpionDirection {
  return southWall ? "north" : "south";
}
