import type Phaser from "phaser";
import type { PlayerCardinal } from "./assets";

/**
 * Animated player art, in the same packed-sheet shape as the enemies: one file
 * per clip whose rows are `n, e, s, w` (see
 * `scripts/assets/pack-player-sheets.py`), so a facing is a row index and the
 * FSM picks the clip.
 *
 * The art is "4 Direction Animated Warrior" by Calciumtrice (CC-BY 4.0): its
 * idle, movement and attack rows, recut into this row order at their native
 * 64 px. The pack has no cast clip, so `cast.png` repeats the attack rows.
 * Frame counts and rates below are what the FSM plays. Clip names match the
 * player FSM: `idle` / `walk` from movement, `attack` for a melee swing and
 * `cast` for a ranged one.
 */

/** Clip names, in registration order. */
export const PLAYER_ANIM_CLIPS = ["idle", "walk", "attack", "cast"] as const;

export type PlayerAnimClip = (typeof PLAYER_ANIM_CLIPS)[number];

/** Square cell size in source art px: the pack's native 64 px frames. */
export const PLAYER_SHEET_CELL = 64;

/**
 * On-screen size of that cell, in `worldDisplayPx` units. The pack's art is
 * about 35 px tall inside the cell, so 112 draws the hero at the height the old
 * 64 px art had and leaves its feet ~30 wu below the body centre, where the
 * static hero stood.
 */
export const PLAYER_SPRITE_DISPLAY = 112;

/** World units from `player.sprite` centre (origin 0.5) down to the foot line. */
export const PLAYER_FEET_BELOW_CENTER_WU = 30;

/** Packed row order, top to bottom: the index is the sheet row. */
const PLAYER_ANIM_ROWS = ["n", "e", "s", "w"] as const;

type PlayerClipSpec = {
  /** Frames in the packed sheet (a clip's columns). */
  frames: number;
  frameRate: number;
  loop: boolean;
};

export const PLAYER_ANIM_SPEC: Record<PlayerAnimClip, PlayerClipSpec> = {
  idle: { frames: 12, frameRate: 6, loop: true },
  walk: { frames: 8, frameRate: 10, loop: true },
  attack: { frames: 6, frameRate: 12, loop: false },
  cast: { frames: 6, frameRate: 12, loop: false },
};

export const playerClipTexture = (clip: PlayerAnimClip): string =>
  `player_${clip}`;

export const playerAnimKey = (
  clip: PlayerAnimClip,
  card: PlayerCardinal,
): string => `${playerClipTexture(clip)}_${card}`;

/** One spritesheet per clip, queued by the loader and filtered nearest. */
export const PLAYER_SPRITE_SHEET_ASSETS = PLAYER_ANIM_CLIPS.map((clip) => ({
  key: playerClipTexture(clip),
  file: `sprites/player/${clip}.png`,
  frameWidth: PLAYER_SHEET_CELL,
  frameHeight: PLAYER_SHEET_CELL,
}));

/** Clip length at its authored frame rate, in ms. */
export function playerAnimDurationMs(clip: PlayerAnimClip): number {
  const spec = PLAYER_ANIM_SPEC[clip];
  return (spec.frames / spec.frameRate) * 1000;
}

/**
 * Play a clip for a facing, resetting the playback speed a swing may have
 * scaled. Returns false when the sheet never loaded, so callers can leave the
 * static frame in place.
 */
export function playPlayerAnim(
  sprite: Phaser.GameObjects.Sprite,
  clip: PlayerAnimClip,
  card: PlayerCardinal,
  ignoreIfPlaying = true,
): boolean {
  const key = playerAnimKey(clip, card);
  // A pooled or destroyed sprite has no scene; nothing to play on.
  if (!sprite.scene?.anims?.exists(key)) return false;
  sprite.play(key, ignoreIfPlaying);
  if (sprite.anims) sprite.anims.timeScale = 1;
  return true;
}

/** Frames in a loaded clip sheet; 0 when the texture never loaded. */
function clipFrameCount(
  scene: Phaser.Scene,
  texture: string,
  cell: number,
): number {
  if (!scene.textures.exists(texture)) return 0;
  const image = scene.textures.get(texture).getSourceImage();
  return Math.floor(image.width / cell);
}

/** Register `<clip>_<cardinal>` once per scene; skips unloaded sheets. */
export function registerPlayerSpriteSheetAnimations(scene: Phaser.Scene): void {
  for (const clip of PLAYER_ANIM_CLIPS) {
    const texture = playerClipTexture(clip);
    const frames = clipFrameCount(scene, texture, PLAYER_SHEET_CELL);
    if (frames === 0) continue;
    const spec = PLAYER_ANIM_SPEC[clip];
    for (const [row, card] of PLAYER_ANIM_ROWS.entries()) {
      const key = playerAnimKey(clip, card);
      if (scene.anims.exists(key)) continue;
      const start = row * frames;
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
