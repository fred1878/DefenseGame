/**
 * Wall Scorpion sprite strips under
 * `public/assets/sprites/wall_scorpion/<tier>/<direction>_<clip>.png`.
 * Each strip is 32x32 px per frame. Only south (faces down into the field)
 * and north (faces up into the field) are authored. Both wall wings share the
 * same strips. Tier 1 is the base art; tier 2 (Stake Bolt, wall L6-L9) is a
 * twin-bow ballista with green-fletched stake bolts, and tier 3 (Shatter Bolt,
 * L10+) is a wide iron-plated ballista with a split red-hot bolt. The broken
 * clip is one static dimmed frame while the wall is down.
 */
export const WALL_SCORPION_ROOT = "assets/sprites/wall_scorpion";
export const WALL_SCORPION_FRAME_SIZE = 32;
export const WALL_SCORPION_TIERS = ["tier1", "tier2", "tier3"] as const;
export type WallScorpionTier = (typeof WALL_SCORPION_TIERS)[number];

export const WALL_SCORPION_DIRECTIONS = ["south", "north"] as const;
export type WallScorpionDirection = (typeof WALL_SCORPION_DIRECTIONS)[number];

export const WALL_SCORPION_CLIPS = ["idle", "fire", "broken"] as const;
export type WallScorpionClip = (typeof WALL_SCORPION_CLIPS)[number];

/** Idle clip: 6 frames at 6 fps, 1.0 s loop. */
export const WALL_SCORPION_IDLE_FRAMES = 6;
export const WALL_SCORPION_IDLE_FPS = 6;
/** Fire clip: 5 frames at 12 fps, one-shot. */
export const WALL_SCORPION_FIRE_FRAMES = 5;
export const WALL_SCORPION_FIRE_FPS = 12;
/** Broken clip: one static frame while wall HP is 0. */
export const WALL_SCORPION_BROKEN_FRAMES = 1;

export const wallScorpionTextureKey = (
  tier: WallScorpionTier,
  direction: WallScorpionDirection,
  clip: WallScorpionClip,
): string => `wall_scorpion_${tier}_${direction}_${clip}`;

/** One spritesheet per tier, direction and clip, queued at night start. */
export const WALL_SCORPION_SHEET_ASSETS = WALL_SCORPION_TIERS.flatMap((tier) =>
  WALL_SCORPION_DIRECTIONS.flatMap((direction) =>
    WALL_SCORPION_CLIPS.map((clip) => ({
      key: wallScorpionTextureKey(tier, direction, clip),
      file: `${tier}/${direction}_${clip}.png`,
      frameWidth: WALL_SCORPION_FRAME_SIZE,
      frameHeight: WALL_SCORPION_FRAME_SIZE,
    })),
  ),
);

/**
 * Wall level 3-5 uses tier 1, level 6-9 the green tier 2 set, level 10 and up
 * the red-hot tier 3 set. Pass an active tier's unlock level to get the art
 * for a tier picked in `save.wallDefenseChoices`.
 */
export function wallScorpionTierForWallLevel(
  wallLevel: number,
): WallScorpionTier {
  if (wallLevel >= 10) return "tier3";
  return wallLevel >= 6 ? "tier2" : "tier1";
}

/**
 * North-wall sprites face down into the field (`south`); south-wall sprites
 * face up into the field (`north`). The strips are not flipped at runtime.
 */
export function wallScorpionDirectionForWall(
  southWall: boolean,
): WallScorpionDirection {
  return southWall ? "north" : "south";
}
