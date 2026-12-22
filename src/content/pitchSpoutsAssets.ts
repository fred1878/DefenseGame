/**
 * Pitch Spouts sprite strips under
 * `public/assets/sprites/pitch_spouts/<direction>_<clip>.png`.
 * Each strip is 32x32 px per frame. Only south (faces down into the field)
 * and north (faces up into the field) are authored. Both wall wings share the
 * same strips.
 */
export const PITCH_SPOUTS_ROOT = "assets/sprites/pitch_spouts";
export const PITCH_SPOUTS_FRAME_SIZE = 32;

export const PITCH_SPOUTS_DIRECTIONS = ["south", "north"] as const;
export type PitchSpoutsDirection = (typeof PITCH_SPOUTS_DIRECTIONS)[number];

export const PITCH_SPOUTS_CLIPS = ["idle", "spray"] as const;
export type PitchSpoutsClip = (typeof PITCH_SPOUTS_CLIPS)[number];

/** Idle clip: 4 frames at 4 fps, 1.0 s loop. */
export const PITCH_SPOUTS_IDLE_FRAMES = 4;
export const PITCH_SPOUTS_IDLE_FPS = 4;
/** Spray clip: 6 frames at 12 fps, one-shot. */
export const PITCH_SPOUTS_SPRAY_FRAMES = 6;
export const PITCH_SPOUTS_SPRAY_FPS = 12;

export const pitchSpoutsTextureKey = (
  direction: PitchSpoutsDirection,
  clip: PitchSpoutsClip,
): string => `pitch_spouts_${direction}_${clip}`;

/** One spritesheet per direction and clip, queued at night start. */
export const PITCH_SPOUTS_SHEET_ASSETS = PITCH_SPOUTS_DIRECTIONS.flatMap(
  (direction) =>
    PITCH_SPOUTS_CLIPS.map((clip) => ({
      key: pitchSpoutsTextureKey(direction, clip),
      file: `${direction}_${clip}.png`,
      frameWidth: PITCH_SPOUTS_FRAME_SIZE,
      frameHeight: PITCH_SPOUTS_FRAME_SIZE,
    })),
);

/**
 * North-wall sprites face down into the field (`south`); south-wall sprites
 * face up into the field (`north`). The strips are not flipped at runtime.
 */
export function pitchSpoutsDirectionForWall(
  southWall: boolean,
): PitchSpoutsDirection {
  return southWall ? "north" : "south";
}
