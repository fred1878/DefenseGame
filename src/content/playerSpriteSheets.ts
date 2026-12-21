import type Phaser from "phaser";
import type { PlayerDirection } from "./assets";

/**
 * Animated player art, taken from the 8-direction hero sheets under
 * `public/assets/sprites/hero/`. Each sheet has 8 rows (one per direction, in
 * this order: south, south-east, east, north-east, north, north-west, west,
 * south-west), and every row is registered so the hero shows diagonal art.
 *
 * Clip names match the player FSM: `idle` / `walk` from movement, `attack` for a
 * melee swing and `cast` for a ranged one. `attack` reuses the sword-swing sheet;
 * `cast` reuses the idle sheet (the hero has no cast clip).
 */

/** Clip names, in registration order. */
export const PLAYER_ANIM_CLIPS = ["idle", "walk", "attack", "cast"] as const;

export type PlayerAnimClip = (typeof PLAYER_ANIM_CLIPS)[number];

/** Square cell size per clip (source art px). */
export const PLAYER_SHEET_CELL_BY_CLIP: Record<PlayerAnimClip, number> = {
  idle: 96,
  walk: 92,
  attack: 128,
  cast: 96,
};

/** On-screen size per clip, in `worldDisplayPx` units, so the hero body reads at ~61 wu. */
export const PLAYER_SPRITE_DISPLAY_BY_CLIP: Record<PlayerAnimClip, number> = {
  idle: 92,
  walk: 88,
  attack: 122,
  cast: 92,
};

export const PLAYER_SPRITE_DISPLAY = PLAYER_SPRITE_DISPLAY_BY_CLIP.idle;

/** World units from `player.sprite` centre (origin 0.5) down to the foot line. */
export const PLAYER_FEET_BELOW_CENTER_WU = 30;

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

type PlayerClipSpec = {
  frames: number;
  frameRate: number;
  loop: boolean;
};

export const PLAYER_ANIM_SPEC: Record<PlayerAnimClip, PlayerClipSpec> = {
  idle: { frames: 3, frameRate: 1000 / 500, loop: true },
  walk: { frames: 8, frameRate: 1000 / 130, loop: true },
  attack: { frames: 8, frameRate: 1000 / 100, loop: false },
  cast: { frames: 3, frameRate: 1000 / 500, loop: false },
};

export const playerClipTexture = (clip: PlayerAnimClip): string =>
  `player_${clip}`;

export const playerAnimKey = (
  clip: PlayerAnimClip,
  dir: PlayerDirection,
): string => `${playerClipTexture(clip)}_${dir}`;

/** One spritesheet per clip, queued by the loader and filtered nearest. */
export const PLAYER_SPRITE_SHEET_ASSETS = PLAYER_ANIM_CLIPS.map((clip) => {
  const file =
    clip === "attack"
      ? "sprites/hero/hero-sword-swing_8dir.png"
      : clip === "walk"
        ? "sprites/hero/hero-walk_8dir.png"
        : "sprites/hero/hero-idle_8dir.png";
  const cell = PLAYER_SHEET_CELL_BY_CLIP[clip];
  return {
    key: playerClipTexture(clip),
    file,
    frameWidth: cell,
    frameHeight: cell,
  };
});

/** Clip length at its authored frame rate, in ms. */
export function playerAnimDurationMs(clip: PlayerAnimClip): number {
  const spec = PLAYER_ANIM_SPEC[clip];
  return (spec.frames / spec.frameRate) * 1000;
}

export function playPlayerAnim(
  sprite: Phaser.GameObjects.Sprite,
  clip: PlayerAnimClip,
  dir: PlayerDirection,
  ignoreIfPlaying = true,
  opts?: { loop?: boolean },
): boolean {
  const key = playerAnimKey(clip, dir);
  if (!sprite.scene?.anims?.exists(key)) return false;
  if (opts?.loop) sprite.play({ key, repeat: -1 }, ignoreIfPlaying);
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
