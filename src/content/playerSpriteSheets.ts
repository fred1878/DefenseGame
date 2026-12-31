import type Phaser from "phaser";
import type { PlayerDirection } from "./assets";

/**
 * Animated player art, taken from the 8-direction hero sheets under
 * `public/assets/sprites/hero/`. Each sheet has 8 rows (one per direction, in
 * this order: south, south-east, east, north-east, north, north-west, west,
 * south-west), and every row is registered so the hero shows diagonal art.
 *
 * Clip names match the player FSM: `idle` / `walk` from movement, `attack` for a
 * melee swing and `cast` for a spell or ranged strike. Every clip has its own
 * sheet, including the 3-frame cast clip.
 */

/** Clip names, in registration order. */
export const PLAYER_ANIM_CLIPS = [
  "idle",
  "walk",
  "run",
  "attack",
  "runAttack",
  "dash",
  "cast",
  "castInstant",
] as const;

export type PlayerAnimClip = (typeof PLAYER_ANIM_CLIPS)[number];

/** Square cell size per clip (source art px). */
export const PLAYER_SHEET_CELL_BY_CLIP: Record<PlayerAnimClip, number> = {
  idle: 96,
  walk: 92,
  run: 108,
  attack: 128,
  runAttack: 108,
  dash: 92,
  cast: 96,
  castInstant: 108,
};

/** Packed sheet row order, top to bottom; the index is the row in each sheet. */
const PLAYER_DIRECTIONS: readonly PlayerDirection[] = [
  "s",
  "se",
  "e",
  "ne",
  "n",
  "nw",
  "w",
  "sw",
];

/**
 * Foot line and head-to-foot height as fractions of the source cell, measured
 * per clip and direction from the packed sheets. Each frame's hero body is the
 * solid core (2px erosion, then 3px dilation inside the opaque pixels, alpha
 * greater than 128) so a raised blade, a sword tip or spell effects do not
 * inflate the height; the value is the median across the frames of the row.
 * `scripts/assets/validate-hero-clip-metrics.mjs` checks these tables against
 * the packed sheets.
 */
const PLAYER_CLIP_FOOT_FRACTION: Record<
  PlayerAnimClip,
  Record<PlayerDirection, number>
> = {
  idle: {
    s: 79 / 96,
    se: 80 / 96,
    e: 79 / 96,
    ne: 79 / 96,
    n: 78 / 96,
    nw: 79 / 96,
    w: 81 / 96,
    sw: 81 / 96,
  },
  walk: {
    s: 78 / 92,
    se: 77.5 / 92,
    e: 78 / 92,
    ne: 76 / 92,
    n: 76.5 / 92,
    nw: 74.5 / 92,
    w: 77 / 92,
    sw: 76.5 / 92,
  },
  run: {
    s: 87 / 108,
    se: 89.5 / 108,
    e: 90 / 108,
    ne: 84 / 108,
    n: 92 / 108,
    nw: 89 / 108,
    w: 91.5 / 108,
    sw: 89 / 108,
  },
  attack: {
    s: 99 / 128,
    se: 109 / 128,
    e: 108 / 128,
    ne: 102 / 128,
    n: 97 / 128,
    nw: 95 / 128,
    w: 106 / 128,
    sw: 106 / 128,
  },
  runAttack: {
    s: 87 / 108,
    se: 90.5 / 108,
    e: 92 / 108,
    ne: 85.5 / 108,
    n: 91 / 108,
    nw: 89 / 108,
    w: 90.5 / 108,
    sw: 92 / 108,
  },
  dash: {
    s: 79.5 / 92,
    se: 76.5 / 92,
    e: 76 / 92,
    ne: 76 / 92,
    n: 78 / 92,
    nw: 73 / 92,
    w: 77 / 92,
    sw: 79 / 92,
  },
  cast: {
    s: 79 / 96,
    se: 80 / 96,
    e: 79 / 96,
    ne: 79 / 96,
    n: 78 / 96,
    nw: 79 / 96,
    w: 79 / 96,
    sw: 80 / 96,
  },
  castInstant: {
    s: 85 / 108,
    se: 91.5 / 108,
    e: 92 / 108,
    ne: 85 / 108,
    n: 89 / 108,
    nw: 92 / 108,
    w: 92 / 108,
    sw: 91 / 108,
  },
};

/**
 * Measured foot line per frame, in source cell px (0-based frame index), for
 * the clips whose stride moves the feet. `playerClipPlacement` uses the row
 * median; the per-frame values let the hero shift its origin on each animation
 * frame so the foot line stays fixed while the feet move underneath the body.
 * `scripts/assets/validate-hero-clip-metrics.mjs` checks every entry.
 */
const PLAYER_CLIP_FRAME_FOOT_PX: Partial<
  Record<PlayerAnimClip, Record<PlayerDirection, readonly number[]>>
> = {
  walk: {
    s: [78, 78, 77, 78, 79, 79, 78, 77],
    se: [76, 75, 77, 79, 80, 79, 78, 77],
    e: [77, 78, 78, 78, 78, 78, 78, 78],
    ne: [79, 79, 77, 74, 75, 75, 75, 77],
    n: [77, 77, 75, 76, 77, 77, 76, 75],
    nw: [77, 76, 75, 74, 73, 73, 73, 76],
    w: [77, 75, 76, 76, 77, 77, 77, 77],
    sw: [79, 78, 78, 76, 75, 75, 75, 77],
  },
  run: {
    s: [89, 85, 85, 88, 89, 87, 84, 87],
    se: [93, 91, 89, 88, 90, 89, 87, 90],
    e: [88, 89, 90, 89, 91, 91, 91, 91],
    ne: [86, 84, 84, 84, 83, 83, 85, 86],
    n: [91, 94, 93, 91, 91, 94, 93, 90],
    nw: [89, 89, 91, 91, 89, 87, 88, 87],
    w: [88, 88, 89, 92, 93, 93, 93, 91],
    sw: [90, 90, 90, 89, 89, 89, 89, 89],
  },
  runAttack: {
    s: [91, 85, 84, 89, 89, 87, 87, 92],
    se: [93, 91, 88, 88, 90, 90, 91, 93],
    e: [92, 92, 92, 92, 92, 89, 87, 91],
    ne: [86, 87, 87, 87, 84, 85, 85, 85],
    n: [91, 89, 91, 91, 90, 91, 91, 91],
    nw: [91, 89, 88, 89, 89, 89, 89, 89],
    w: [92, 92, 89, 88, 88, 89, 92, 92],
    sw: [92, 92, 92, 90, 86, 88, 93, 93],
  },
  dash: {
    s: [81, 80, 79, 77],
    se: [77, 76, 74, 79],
    e: [77, 77, 74, 75],
    ne: [74, 76, 76, 77],
    n: [78, 71, 79, 78],
    nw: [75, 72, 72, 74],
    w: [76, 77, 77, 77],
    sw: [74, 80, 80, 78],
  },
  castInstant: {
    s: [85, 91, 85, 85],
    se: [91, 93, 92, 91],
    e: [92, 92, 92, 92],
    ne: [85, 85, 85, 85],
    n: [89, 88, 89, 91],
    nw: [92, 92, 92, 92],
    w: [92, 91, 92, 92],
    sw: [91, 93, 91, 91],
  },
};

const PLAYER_CLIP_BODY_HEIGHT_FRACTION: Record<
  PlayerAnimClip,
  Record<PlayerDirection, number>
> = {
  idle: {
    s: 59 / 96,
    se: 60 / 96,
    e: 61 / 96,
    ne: 63 / 96,
    n: 62 / 96,
    nw: 62 / 96,
    w: 63 / 96,
    sw: 62 / 96,
  },
  walk: {
    s: 64 / 92,
    se: 62 / 92,
    e: 63.5 / 92,
    ne: 63 / 92,
    n: 63.5 / 92,
    nw: 60.5 / 92,
    w: 61 / 92,
    sw: 63.5 / 92,
  },
  run: {
    s: 62 / 108,
    se: 72 / 108,
    e: 70.5 / 108,
    ne: 61.5 / 108,
    n: 78.5 / 108,
    nw: 74 / 108,
    w: 75.5 / 108,
    sw: 72 / 108,
  },
  attack: {
    s: 69 / 128,
    se: 79 / 128,
    e: 79 / 128,
    ne: 71.5 / 128,
    n: 70.5 / 128,
    nw: 62 / 128,
    w: 76 / 128,
    sw: 78 / 128,
  },
  runAttack: {
    s: 66 / 108,
    se: 74.5 / 108,
    e: 74.5 / 108,
    ne: 64 / 108,
    n: 74 / 108,
    nw: 73 / 108,
    w: 72 / 108,
    sw: 74 / 108,
  },
  dash: {
    s: 59 / 92,
    se: 54.5 / 92,
    e: 56 / 92,
    ne: 57 / 92,
    n: 59.5 / 92,
    nw: 54 / 92,
    w: 59 / 92,
    sw: 58.5 / 92,
  },
  cast: {
    s: 63 / 96,
    se: 64 / 96,
    e: 62 / 96,
    ne: 62 / 96,
    n: 63 / 96,
    nw: 62 / 96,
    w: 62 / 96,
    sw: 64 / 96,
  },
  castInstant: {
    s: 65 / 108,
    se: 73.5 / 108,
    e: 74.5 / 108,
    ne: 60.5 / 108,
    n: 70.5 / 108,
    nw: 73 / 108,
    w: 73.5 / 108,
    sw: 74 / 108,
  },
};

/** Shared head-to-foot display height per facing (baseline art px). */
const PLAYER_BODY_HEIGHT_DISPLAY_BY_DIRECTION: Record<PlayerDirection, number> =
  {
    s: 58.9,
    se: 58.2,
    e: 59.6,
    ne: 60.1,
    n: 60.1,
    nw: 58.6,
    w: 59.6,
    sw: 59.8,
  };

/** World units from the sprite anchor down to the foot line. */
export const PLAYER_FEET_BELOW_CENTER_WU = 30;

type PlayerClipSpec = {
  frames: number;
  frameRate: number;
  loop: boolean;
};

export const PLAYER_ANIM_SPEC: Record<PlayerAnimClip, PlayerClipSpec> = {
  idle: { frames: 3, frameRate: 1000 / 500, loop: true },
  walk: { frames: 8, frameRate: 1000 / 130, loop: true },
  run: { frames: 8, frameRate: 1000 / 100, loop: true },
  attack: { frames: 8, frameRate: 1000 / 100, loop: false },
  runAttack: { frames: 8, frameRate: 1000 / 100, loop: false },
  dash: { frames: 4, frameRate: 1000 / 50, loop: false },
  cast: { frames: 3, frameRate: 1000 / 150, loop: false },
  castInstant: { frames: 4, frameRate: 1000 / 200, loop: false },
};

/** Melee swing clips that retime their frames to the contact frame. */
export type PlayerMeleeClip = "attack" | "runAttack";

/**
 * First frame of each melee swing row where the blade reaches the strike. The
 * windup plays the frames before it and the hit window starts on this frame,
 * so the visible contact lines up with the active hitbox. The run-attack rows
 * keep the run stride and windup before the swing, so their hit lands on the
 * last frame of every row except north-west (the blade cuts down in front on
 * frame 3, then recovers low in front) and north (the sword is cut down in
 * front of the body on frame 5, then recovers with the blade hidden).
 */
export const PLAYER_MELEE_CONTACT_FRAME_BY_CLIP: Record<
  PlayerMeleeClip,
  Record<PlayerDirection, number>
> = {
  attack: {
    s: 4,
    se: 3,
    e: 4,
    ne: 3,
    n: 4,
    nw: 2,
    w: 2,
    sw: 4,
  },
  runAttack: {
    s: 7,
    se: 7,
    e: 7,
    ne: 7,
    n: 5,
    nw: 3,
    w: 7,
    sw: 7,
  },
};

/** Contact frame (0-based) for an attack clip, or null for clips with no strike. */
export function playerMeleeContactFrame(
  clip: PlayerAnimClip,
  dir: PlayerDirection,
): number | null {
  if (clip !== "attack" && clip !== "runAttack") return null;
  return PLAYER_MELEE_CONTACT_FRAME_BY_CLIP[clip][dir];
}

/**
 * Most windup frames a run-attack may show. Rows with contact on frame 7 would
 * otherwise flash all 7 frames in a 120 ms windup (about 17 ms per frame).
 */
const RUN_ATTACK_WINDUP_FRAME_LIMIT = 4;

/**
 * First frame of a melee swing. Standing attack starts at frame 0. A run-attack
 * with a late contact frame skips early run-stride frames so at most four
 * windup frames play before contact. The strike and recovery frames stay whole.
 */
export function playerAttackWindupStartFrame(
  clip: PlayerMeleeClip,
  dir: PlayerDirection,
): number {
  if (clip !== "runAttack") return 0;
  return Math.max(
    0,
    PLAYER_MELEE_CONTACT_FRAME_BY_CLIP.runAttack[dir] -
      RUN_ATTACK_WINDUP_FRAME_LIMIT,
  );
}

export const playerClipTexture = (clip: PlayerAnimClip): string =>
  `player_${clip}`;

export const playerAnimKey = (
  clip: PlayerAnimClip,
  dir: PlayerDirection,
): string => `${playerClipTexture(clip)}_${dir}`;

/** Packed sheet file per clip, under `public/assets/`. */
const PLAYER_SHEET_FILE_BY_CLIP: Record<PlayerAnimClip, string> = {
  idle: "sprites/hero/hero-idle_8dir.png",
  walk: "sprites/hero/hero-walk_8dir.png",
  run: "sprites/hero/hero-run_8dir.png",
  attack: "sprites/hero/hero-sword-swing_8dir.png",
  runAttack: "sprites/hero/hero-run-attack_8dir.png",
  dash: "sprites/hero/hero-dash_8dir.png",
  cast: "sprites/hero/hero-cast_8dir.png",
  castInstant: "sprites/hero/hero-instant-cast_8dir.png",
};

/** One spritesheet per clip, queued by the loader and filtered nearest. */
export const PLAYER_SPRITE_SHEET_ASSETS = PLAYER_ANIM_CLIPS.map((clip) => {
  const cell = PLAYER_SHEET_CELL_BY_CLIP[clip];
  return {
    key: playerClipTexture(clip),
    file: PLAYER_SHEET_FILE_BY_CLIP[clip],
    frameWidth: cell,
    frameHeight: cell,
  };
});

/** Frames in one direction row of a clip (the west attack row has 7). */
export function playerAnimFrameCount(
  clip: PlayerAnimClip,
  dir: PlayerDirection,
): number {
  if (clip === "attack" && dir === "w") return 7;
  return PLAYER_ANIM_SPEC[clip].frames;
}

/** Clip length at its authored frame rate, in ms. */
export function playerAnimDurationMs(
  clip: PlayerAnimClip,
  dir: PlayerDirection = "s",
): number {
  const spec = PLAYER_ANIM_SPEC[clip];
  return (playerAnimFrameCount(clip, dir) / spec.frameRate) * 1000;
}

/** Drawn body height as a fraction of the clip cell, for this clip and facing. */
export function playerClipBodyHeightFraction(
  clip: PlayerAnimClip,
  dir: PlayerDirection,
): number {
  return PLAYER_CLIP_BODY_HEIGHT_FRACTION[clip][dir];
}

/** Foot line for one frame (0-based), or the row median when no frame table exists. */
export function playerClipFootFractionAtFrame(
  clip: PlayerAnimClip,
  dir: PlayerDirection,
  frameIndex: number,
): number {
  const px = PLAYER_CLIP_FRAME_FOOT_PX[clip]?.[dir]?.[frameIndex];
  if (px === undefined) return PLAYER_CLIP_FOOT_FRACTION[clip][dir];
  return px / PLAYER_SHEET_CELL_BY_CLIP[clip];
}

/** Shared head-to-foot display height for a facing (baseline art px). */
export function playerBodyHeightDisplayPx(dir: PlayerDirection): number {
  return PLAYER_BODY_HEIGHT_DISPLAY_BY_DIRECTION[dir];
}

/**
 * Per-clip display size and vertical origin that put the feet on the shared
 * foot line and keep the hero body the same height across clips and facings.
 */
export function playerClipPlacement(
  clip: PlayerAnimClip,
  dir: PlayerDirection,
): { displayPx: number; originY: number; footFraction: number } {
  const displayPx =
    PLAYER_BODY_HEIGHT_DISPLAY_BY_DIRECTION[dir] /
    PLAYER_CLIP_BODY_HEIGHT_FRACTION[clip][dir];
  const footFraction = PLAYER_CLIP_FOOT_FRACTION[clip][dir];
  const originY = footFraction - PLAYER_FEET_BELOW_CENTER_WU / displayPx;
  return { displayPx, originY, footFraction };
}

/**
 * Placement for one frame: same body size, origin shifted so that frame's
 * measured foot stays on the shared foot line. Clips without a frame table
 * return the row-median placement unchanged.
 */
export function playerClipPlacementAtFrame(
  clip: PlayerAnimClip,
  dir: PlayerDirection,
  frameIndex: number,
): { displayPx: number; originY: number; footFraction: number } {
  const placement = playerClipPlacement(clip, dir);
  const footFraction = playerClipFootFractionAtFrame(clip, dir, frameIndex);
  return {
    displayPx: placement.displayPx,
    originY: placement.originY + (footFraction - placement.footFraction),
    footFraction,
  };
}

/**
 * Playback speed for a melee swing (standing `attack` or moving `runAttack`).
 * During windup the frames before the clip's contact frame span the windup;
 * from the active phase on, contact and the remaining frames span the active
 * and recovery windows. `timeScale` 1 when a window is empty.
 */
export function playerAttackPlaybackTimeScale(
  clip: PlayerMeleeClip,
  dir: PlayerDirection,
  phase: "windup" | "strike",
  timings: { windupMs: number; activeMs: number; recoveryMs: number },
): number {
  const frameMs = 1000 / PLAYER_ANIM_SPEC[clip].frameRate;
  const frames = playerAnimFrameCount(clip, dir);
  const contact = PLAYER_MELEE_CONTACT_FRAME_BY_CLIP[clip][dir];
  const windowMs =
    phase === "windup"
      ? timings.windupMs
      : timings.activeMs + timings.recoveryMs;
  const windupFrames = contact - playerAttackWindupStartFrame(clip, dir);
  const clipMs =
    (phase === "windup" ? windupFrames : frames - contact) * frameMs;
  if (windowMs <= 0) return 1;
  return clipMs / windowMs;
}

export function playPlayerAnim(
  sprite: Phaser.GameObjects.Sprite,
  clip: PlayerAnimClip,
  dir: PlayerDirection,
  ignoreIfPlaying = true,
  opts?: { loop?: boolean; startFrame?: number },
): boolean {
  const key = playerAnimKey(clip, dir);
  if (!sprite.scene?.anims?.exists(key)) return false;
  const startFrame = opts?.startFrame ?? 0;
  if (opts?.loop) sprite.play({ key, repeat: -1 }, ignoreIfPlaying);
  else if (startFrame > 0) sprite.play({ key, startFrame }, ignoreIfPlaying);
  else sprite.play(key, ignoreIfPlaying);
  if (sprite.anims) sprite.anims.timeScale = 1;
  return true;
}

function clipFrameCount(
  scene: Phaser.Scene,
  texture: string,
  cell: number,
): number {
  if (!scene.textures.exists(texture)) return 0;
  const image = scene.textures.get(texture).getSourceImage();
  return Math.floor(image.width / cell);
}

/** Frames in a given direction row of a hero sheet. */
function directionFrameCount(
  clip: PlayerAnimClip,
  dir: PlayerDirection,
  columns: number,
): number {
  if (clip === "attack" && dir === "w") return 7;
  return columns;
}

export function registerPlayerSpriteSheetAnimations(scene: Phaser.Scene): void {
  for (const clip of PLAYER_ANIM_CLIPS) {
    const texture = playerClipTexture(clip);
    const cell = PLAYER_SHEET_CELL_BY_CLIP[clip];
    const columns = clipFrameCount(scene, texture, cell);
    if (columns === 0) continue;
    const spec = PLAYER_ANIM_SPEC[clip];
    for (const [rowIndex, dir] of PLAYER_DIRECTIONS.entries()) {
      const key = playerAnimKey(clip, dir);
      if (scene.anims.exists(key)) continue;
      const frames = directionFrameCount(clip, dir, columns);
      const start = rowIndex * columns;
      scene.anims.create({
        key,
        frames: scene.anims.generateFrameNumbers(texture, {
          start,
          end: start + frames - 1,
        }),
        frameRate: spec.frameRate,
        repeat: spec.loop ? -1 : 0,
      });
    }
  }
}
