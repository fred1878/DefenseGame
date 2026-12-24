/**
 * Pitch Spouts sprite strips under
 * `public/assets/sprites/pitch_spouts/<tier>/<direction>_<clip>.png`.
 * Each strip is 32x32 px per frame. Only south (faces down into the field)
 * and north (faces up into the field) are authored. Both wall wings share the
 * same strips. Tier 1 is the base art; tier 2 (Burning Spray, wall L5-L8) is
 * a wide three-hole trough with hot orange pitch, and tier 3 (Boiling Pitch,
 * L9+) is a tall blue-steel manifold with pale blue-white steam and pitch.
 * The broken clip is one static dimmed frame while the wall is down.
 */
export const PITCH_SPOUTS_ROOT = "assets/sprites/pitch_spouts";
export const PITCH_SPOUTS_FRAME_SIZE = 32;
export const PITCH_SPOUTS_TIERS = ["tier1", "tier2", "tier3"] as const;
export type PitchSpoutsTier = (typeof PITCH_SPOUTS_TIERS)[number];

export const PITCH_SPOUTS_DIRECTIONS = ["south", "north"] as const;
export type PitchSpoutsDirection = (typeof PITCH_SPOUTS_DIRECTIONS)[number];

export const PITCH_SPOUTS_CLIPS = ["idle", "spray", "broken"] as const;
export type PitchSpoutsClip = (typeof PITCH_SPOUTS_CLIPS)[number];

/** Idle clip: 4 frames at 4 fps, 1.0 s loop. */
export const PITCH_SPOUTS_IDLE_FRAMES = 4;
export const PITCH_SPOUTS_IDLE_FPS = 4;
/** Spray clip: 6 frames at 12 fps, one-shot. */
export const PITCH_SPOUTS_SPRAY_FRAMES = 6;
export const PITCH_SPOUTS_SPRAY_FPS = 12;
/** Broken clip: one static frame while wall HP is 0. */
export const PITCH_SPOUTS_BROKEN_FRAMES = 1;

export const pitchSpoutsTextureKey = (
  tier: PitchSpoutsTier,
  direction: PitchSpoutsDirection,
  clip: PitchSpoutsClip,
): string => `pitch_spouts_${tier}_${direction}_${clip}`;

/** One spritesheet per tier, direction and clip, queued at night start. */
export const PITCH_SPOUTS_SHEET_ASSETS = PITCH_SPOUTS_TIERS.flatMap((tier) =>
  PITCH_SPOUTS_DIRECTIONS.flatMap((direction) =>
    PITCH_SPOUTS_CLIPS.map((clip) => ({
      key: pitchSpoutsTextureKey(tier, direction, clip),
      file: `${tier}/${direction}_${clip}.png`,
      frameWidth: PITCH_SPOUTS_FRAME_SIZE,
      frameHeight: PITCH_SPOUTS_FRAME_SIZE,
    })),
  ),
);

/**
 * Wall level 2-4 uses tier 1, level 5-8 the orange tier 2 set, level 9 and
 * up the blue-white tier 3 set. Pass an active tier's unlock level to get the
 * art for a tier picked in `save.wallDefenseChoices`.
 */
export function pitchSpoutsTierForWallLevel(
  wallLevel: number,
): PitchSpoutsTier {
  if (wallLevel >= 9) return "tier3";
  return wallLevel >= 5 ? "tier2" : "tier1";
}

/**
 * North-wall sprites face down into the field (`south`); south-wall sprites
 * face up into the field (`north`). The strips are not flipped at runtime.
 */
export function pitchSpoutsDirectionForWall(
  southWall: boolean,
): PitchSpoutsDirection {
  return southWall ? "north" : "south";
}
