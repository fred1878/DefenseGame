/**
 * Beacon Flare sprite strips under
 * `public/assets/sprites/beacon_flare/<direction>_<clip>.png`.
 * Each strip is 32x32 px per frame. Only south (faces down into the field)
 * and north (faces up into the field) are authored. A wall has one beacon at
 * the gate center, lower row.
 */
export const BEACON_FLARE_ROOT = "assets/sprites/beacon_flare";
export const BEACON_FLARE_FRAME_SIZE = 32;

export const BEACON_FLARE_DIRECTIONS = ["south", "north"] as const;
export type BeaconFlareDirection = (typeof BEACON_FLARE_DIRECTIONS)[number];

export const BEACON_FLARE_CLIPS = [
  "idle",
  "flare",
  "cooldown",
  "broken",
] as const;
export type BeaconFlareClip = (typeof BEACON_FLARE_CLIPS)[number];

/** Idle clip: 6 frames at 5 fps, 1.2 s loop. */
export const BEACON_FLARE_IDLE_FRAMES = 6;
export const BEACON_FLARE_IDLE_FPS = 5;
/** Flare clip: 8 frames at 12 fps, one-shot. */
export const BEACON_FLARE_FLARE_FRAMES = 8;
export const BEACON_FLARE_FLARE_FPS = 12;
/** Cooldown clip: 4 frames at 6 fps; the last frame holds while the flare is spent. */
export const BEACON_FLARE_COOLDOWN_FRAMES = 4;
export const BEACON_FLARE_COOLDOWN_FPS = 6;
/** Broken clip: one static frame while wall HP is 0. */
export const BEACON_FLARE_BROKEN_FRAMES = 1;

export const beaconFlareTextureKey = (
  direction: BeaconFlareDirection,
  clip: BeaconFlareClip,
): string => `beacon_flare_${direction}_${clip}`;

/** One spritesheet per direction and clip, queued at night start. */
export const BEACON_FLARE_SHEET_ASSETS = BEACON_FLARE_DIRECTIONS.flatMap(
  (direction) =>
    BEACON_FLARE_CLIPS.map((clip) => ({
      key: beaconFlareTextureKey(direction, clip),
      file: `${direction}_${clip}.png`,
      frameWidth: BEACON_FLARE_FRAME_SIZE,
      frameHeight: BEACON_FLARE_FRAME_SIZE,
    })),
);

/**
 * North-wall sprites face down into the field (`south`); south-wall sprites
 * face up into the field (`north`). The strips are not flipped at runtime.
 */
export function beaconFlareDirectionForWall(
  southWall: boolean,
): BeaconFlareDirection {
  return southWall ? "north" : "south";
}
