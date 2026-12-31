/**
 * Wall Sentry 8-direction sprite strips under
 * `public/assets/sprites/wall_sentry/<tier>/<direction>_<clip>.png`.
 * Each strip is 32x32 px per frame. Directions run clockwise from south, the
 * same order as the rotation stills. Tier 1 (wall L1-L3) uses the hooded v6
 * art; tier 2 (wall L4-L7, Hamstring Bolts) and tier 3 (wall L8+, Scatter
 * Bolts) use the horned v5 art with a cold blue or amber highlight glint.
 */
export const WALL_SENTRY_ROOT = "assets/sprites/wall_sentry";
export const WALL_SENTRY_FRAME_SIZE = 32;
export const WALL_SENTRY_TIERS = ["tier1", "tier2", "tier3"] as const;
export type WallSentryTier = (typeof WALL_SENTRY_TIERS)[number];

export const WALL_SENTRY_DIRECTIONS = [
  "south",
  "south-east",
  "east",
  "north-east",
  "north",
  "north-west",
  "west",
  "south-west",
] as const;
export type WallSentryDirection = (typeof WALL_SENTRY_DIRECTIONS)[number];

export const WALL_SENTRY_CLIPS = ["idle", "fire", "broken"] as const;
export type WallSentryClip = (typeof WALL_SENTRY_CLIPS)[number];

/** Fire clip: rest, 8 action frames, rest, 10 frames. */
export const WALL_SENTRY_FIRE_FRAMES = 10;
/**
 * Fire clip speed per art tier. Tier 1 plays at 12 fps (about 0.83 s, faster
 * than the 0.9 s cooldown); tier 2 at 14 fps (0.71 s vs 0.8 s) and tier 3 at
 * 16 fps (0.63 s vs 0.7 s) so the recoil finishes before the next shot.
 */
export const WALL_SENTRY_FIRE_FPS: Record<WallSentryTier, number> = {
  tier1: 12,
  tier2: 14,
  tier3: 16,
};
/** Broken clip: single static frame for a destroyed sentry. */
export const WALL_SENTRY_BROKEN_FRAMES = 1;
/** Idle clip loops once per second. */
export const WALL_SENTRY_IDLE_LOOP_MS = 1000;

/** Idle frame count per tier and direction (calm loop near the rest pose). */
export const WALL_SENTRY_IDLE_FRAMES: Record<
  WallSentryTier,
  Record<WallSentryDirection, number>
> = {
  tier1: {
    south: 2,
    "south-east": 2,
    east: 2,
    "north-east": 2,
    north: 4,
    "north-west": 2,
    west: 2,
    "south-west": 2,
  },
  tier2: {
    south: 2,
    "south-east": 2,
    east: 2,
    "north-east": 2,
    north: 2,
    "north-west": 2,
    west: 2,
    "south-west": 2,
  },
  tier3: {
    south: 2,
    "south-east": 2,
    east: 2,
    "north-east": 2,
    north: 2,
    "north-west": 2,
    west: 2,
    "south-west": 2,
  },
};

export const wallSentryTextureKey = (
  tier: WallSentryTier,
  direction: WallSentryDirection,
  clip: WallSentryClip,
): string => `wall_sentry_${tier}_${direction}_${clip}`;

/** One spritesheet per tier, direction and clip, queued at night start. */
export const WALL_SENTRY_SHEET_ASSETS = WALL_SENTRY_TIERS.flatMap((tier) =>
  WALL_SENTRY_DIRECTIONS.flatMap((direction) =>
    WALL_SENTRY_CLIPS.map((clip) => ({
      key: wallSentryTextureKey(tier, direction, clip),
      file: `${tier}/${direction}_${clip}.png`,
      frameWidth: WALL_SENTRY_FRAME_SIZE,
      frameHeight: WALL_SENTRY_FRAME_SIZE,
    })),
  ),
);

/**
 * Wall level 1-3 uses the hooded tier 1 art; level 4-7 the horned blue-glint
 * tier 2 set; level 8 and up the horned amber-glint tier 3 set.
 */
export function wallSentryTierForWallLevel(wallLevel: number): WallSentryTier {
  if (wallLevel >= 8) return "tier3";
  return wallLevel >= 4 ? "tier2" : "tier1";
}

/**
 * Direction index into `WALL_SENTRY_DIRECTIONS` for a target offset from the
 * sentry (screen dx right, dy down). On a south wall the sprites are drawn
 * flipped on Y, so the offset is mirrored before snapping to an octant.
 */
export function wallSentryDirectionIndex(
  dx: number,
  dy: number,
  southWall: boolean,
): number {
  if (dx === 0 && dy === 0) return 0;
  const mirroredDy = southWall ? -dy : dy;
  const octant =
    ((Math.round(Math.atan2(mirroredDy, dx) / (Math.PI / 4)) % 8) + 8) % 8;
  return (2 - octant + 8) % 8;
}
