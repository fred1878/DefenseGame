import type Phaser from "phaser";
import { enemyTextureKey, SPRITE_DISPLAY, type PlayerCardinal } from "./assets";

/**
 * Animated placeholder enemy art. Each clip is one packed sheet whose rows are
 * `n, e, s, w` (see `scripts/assets/pack-enemy-placeholder-sheets.py`), so a
 * facing is a row index and a clip is a column range. Packs that only draw one
 * direction are mirrored into the other rows by that script.
 *
 * A sheet is looked up by texture key. Every archetype expands into its tiers
 * (`grunt`, `grunt_t2`, `grunt_t3`), each with its own key and its own packed
 * sheet: the higher tiers are palette swaps of the tier-1 art, derived by
 * `scripts/assets/pack-enemy-placeholder-sheets.py --tiers`. Frame count and
 * cell size come from the packed PNG, so the catalog cannot drift from the art.
 */

/** Clip names, in registration order. */
const ENEMY_ANIM_CLIPS = ["idle", "walk", "attack"] as const;

type EnemyAnimClip = (typeof ENEMY_ANIM_CLIPS)[number];

type EnemySpriteSheet = {
  /** Enemy id: texture key `enemy_<id>`, art under `assets/sprites/enemies/<id>/`. */
  id: string;
  /**
   * Packed rows label `e`/`w` opposite combat east/west (swap sheet row on play).
   * Calciumtrice's Simple Knight (the ward) maps left/right reversed; its
   * 4-direction warrior (grunt, fast sapper) draws `e` facing right and needs no swap.
   */
  swapEastWestCardinal?: boolean;
  /** Square cell size in source art px. */
  cell: number;
  /**
   * Field size, in the units of `SPRITE_DISPLAY.enemy`: sized so the art inside
   * the cell reads at the size of the 64 wu static art it replaces.
   */
  displaySize: number;
  /** Frames per second per clip. `idle` and `walk` are required; `attack` is optional. */
  clips: { idle: number; walk: number; attack?: number };
  /**
   * Stretch the attack clip over the body's strike (windup + active) instead of
   * playing it at its authored frame rate, so its last frame lands on the hit.
   * Off unless the line's tiers swing at very different lengths from the pack.
   */
  attackSpansSwing?: boolean;
  /**
   * Attack-clip frame (0-based) that is the strike. The clip is replayed on the
   * swing's own clock so that frame appears the moment the hit registers (the
   * active phase starts, `windupMs` after the swing begins): the frames before
   * it share the windup, the strike and every frame after it share active +
   * recovery. See {@link attackFrameDurationsMs}.
   */
  attackStrikeFrame?: number;
};

/** The phases of one melee swing, in ms (the body's `combatTuning.melee`). */
export type EnemySwingTiming = {
  windupMs: number;
  activeMs: number;
  recoveryMs: number;
};

/** Packed row order, top to bottom: the index is the sheet row. */
const ENEMY_ANIM_ROWS = ["n", "e", "s", "w"] as const;

/** Tier suffixes: the base line plus the higher tiers, in art order. */
const ENEMY_TIER_SUFFIXES = ["", "_t2", "_t3", "_t4", "_t5"] as const;

/** One entry per archetype; every tier reuses its cell, clip rates and size. */
const ENEMY_BASE_ART: readonly EnemySpriteSheet[] = [
  {
    // Calciumtrice "4 Direction Animated Warrior" (CC-BY 4.0, modified): the
    // grunt is its orc recolour, 64 px cells with a 12-frame idle, 8-frame walk
    // and 6-frame sword attack. The figure stands 33 px tall, so 100 draws it at
    // the 52 wu the skeleton it replaces stood at (the hero is 61 wu). 8 frames at
    // 10 fps is the stride that suits its 77 wu/s. Attack frame 1 is the strike
    // (the longest reach in all four facings), so it is timed onto the hit.
    id: "grunt",
    cell: 64,
    displaySize: 100,
    clips: { idle: 8, walk: 10, attack: 12 },
    attackStrikeFrame: 1,
  },
  {
    // Calciumtrice "Simple Knight" (CC-BY 3.0): the ward's slow armoured guard.
    // 32 px art with a 5-frame walk. The knight stands 25 px tall in its cell,
    // so 78 draws it at the 61 wu the 64 px warrior art had. The pack has no
    // idle, so the pose that opens the walk row is held.
    // 6 fps: the stride it draws is short, so 8 fps churned the legs against the
    // 49 wu/s ground it covers; the lobber, which walks at the same 49, uses 6.
    id: "ward",
    swapEastWestCardinal: true,
    cell: 32,
    displaySize: 78,
    clips: { idle: 1, walk: 6, attack: 14 },
  },
  {
    // The same warrior pack's bandit recolour (CC-BY 4.0, modified): the sapper
    // hacks at walls and the hero with a blade, so it takes the sword attack. A
    // sapper is the grunt's smaller, faster cousin (18 wu body against 28, 103
    // wu/s against 77), so it is drawn at 88 (45 wu tall, between the grunt's
    // 52 and the fast stalkers) and its 8-frame walk runs at 12 fps.
    id: "fast_sapper",
    cell: 64,
    displaySize: 88,
    clips: { idle: 8, walk: 12, attack: 12 },
    attackStrikeFrame: 1,
  },
  {
    // CraftPix "Vampire 4-direction Pixel Sprite" (OGA-BY 3.0): the skirmisher's
    // stalker. 128 wu/s over a 6-frame walk: 12 fps keeps the stride with the
    // ground covered. The sheet's drop shadow is baked in (`_full` layers).
    id: "skirmisher",
    cell: 64,
    displaySize: 137,
    clips: { idle: 5, walk: 12, attack: 14 },
  },
  {
    // Admurin "Enemy Galore I" golem (CC-BY 4.0): the heavy bruiser. Drawn facing
    // right, so the packer mirrors it for `w` and reuses it for `n`/`s`.
    // 4 frames at 46 wu/s is a deliberate lurch: 4 fps reads heavy, not fast.
    // Its 0.4 s axe clip is much shorter than a tier's 0.66–0.69 s strike
    // window, so the clip stretches over it and the strike frame lands on the hit.
    id: "bruiser",
    cell: 64,
    displaySize: 130,
    clips: { idle: 4, walk: 4, attack: 10 },
    attackSpansSwing: true,
  },
  {
    // Admurin "Monster Pack Bovine" boar (CC-BY 4.0): the charger's lowered-head
    // lunge. A pig lies flat in its cell (a quarter as tall as it is long), so
    // its display size is set off the drawn length, not the height.
    id: "charger",
    cell: 128,
    displaySize: 221,
    clips: { idle: 5, walk: 9, attack: 8 },
  },
  {
    // Admurin "Monster Pack Skeletons" witch doctor (CC-BY 4.0): the lobber.
    // The pack has no attack clip, so its flask toss (`Skill`) is the attack.
    id: "lobber",
    cell: 128,
    displaySize: 234,
    clips: { idle: 5, walk: 6, attack: 8 },
  },
  {
    // Admurin "Pixel Art Bosses" Gollux (CC-BY 4.0): the slow siege, 60 px of
    // rock filling its cell. Drawn facing right, mirrored for `w`; 27 wu/s at
    // 8 fps for the walk, and a 17-frame swing that lands on its 1 s attack.
    id: "slow_siege",
    cell: 128,
    displaySize: 126,
    clips: { idle: 5, walk: 8, attack: 16 },
  },
  {
    // CraftPix "4-Direction Vampire Pixel Pack 2" (OGA-BY 3.0): the reaver's
    // grave revenant, the same 64 px family as the skirmisher's stalker.
    // 107 wu/s over a 6-frame walk: 12 fps keeps the stride with the ground.
    id: "reaver",
    cell: 64,
    displaySize: 128,
    clips: { idle: 4, walk: 12, attack: 14 },
  },
  {
    // wulax "[LPC] Medieval fantasy character sprites" (OGA-BY 3.0): the
    // javelineer's leather raider, spear thrust. LPC packs one transparent
    // layer per body part and clip and has no idle, so the packer composites
    // body, gear and weapon and holds the stand pose that opens the walk sheet
    // (a thrust frame is mid-move and reads as another facing at game size).
    // Only the attack clip carries a weapon: the pack draws none on its walk.
    id: "javelineer",
    cell: 64,
    displaySize: 72,
    clips: { idle: 1, walk: 12, attack: 9 },
  },
  {
    // Redshrike "Four characters, my LPC entries" mage, the Suzerain
    // (CC-BY 3.0 / OGA-BY 3.0): the caster's spell. Both sheets are one
    // flattened LPC character on the 64 px grid, and the pack has no idle, so
    // the stand pose that opens the walk sheet is held.
    // 9-frame walk at 44 wu/s: 10 fps keeps the stride with the ground covered;
    // the 7-frame cast at 8 fps fills most of the 900 ms windup.
    id: "caster",
    cell: 64,
    displaySize: 79,
    clips: { idle: 1, walk: 10, attack: 8 },
  },
  {
    // bluecarrot16 "[LPC] Siege Weapons" cannon (CC-BY 4.0): the artillery.
    // The pack draws the gun and its wheels on separate 128×256 cells so the
    // roll animates on its own; the packer crops the top square and layers
    // them. The walk holds the gun's first pose under the 6-frame wheel roll,
    // because the gun's later frames are the shot (recoil and muzzle flash).
    // 6 fps keeps the roll with the 34 wu/s ground it covers; the 5-frame
    // recoil at 5 fps fills the 1.3 s windup.
    id: "artillery",
    cell: 128,
    displaySize: 104,
    clips: { idle: 1, walk: 6, attack: 5 },
  },
  {
    // wulax LPC plate-armoured archer: the sentry's bow draw. 40 wu/s over a
    // 9-frame walk: 6 fps keeps the stride with the ground covered. Its idle is
    // the walk sheet's stand pose, which keeps each facing readable.
    id: "sentry_archer",
    cell: 64,
    displaySize: 80,
    clips: { idle: 1, walk: 6, attack: 12 },
  },
  {
    // wulax LPC skeleton archer (expansion pack 0.04 bow): the arrow-rain
    // archer. Its 13-frame draw at 12 fps lands on the 900 ms windup; its idle
    // is the skeleton walk sheet's stand pose.
    id: "arrow_rain_archer",
    cell: 64,
    displaySize: 85,
    clips: { idle: 1, walk: 6, attack: 12 },
  },
  // Drawn for this game (no third-party pack): `scripts/assets/support-enemy-src.png`
  // holds the front, side and back views, and
  // `scripts/assets/import-support-enemy-art.py` scales them into 32 px cells and
  // packs these three lines plus their `t2`-`t5` palette swaps, same row layout
  // as the sheets above.
  {
    // Crowned standard-bearer in gold, with a banner pole and crimson cape.
    // 5-frame idle (rise, lean, settle) and a 6-frame walk with a boot planted
    // on each step. Measured in a night: a wall attacker stands ~0.56 s between
    // swings, so the idle runs at 10 fps (0.5 s a cycle) to fit one full breath
    // in that gap; 12 fps keeps the old step cadence over the two extra walk
    // frames.
    id: "herald",
    cell: 32,
    displaySize: 86,
    clips: { idle: 10, walk: 12, attack: 12 },
  },
  {
    // Horned ogre with a glowing seam down its body.
    id: "splitter",
    cell: 32,
    displaySize: 88,
    clips: { idle: 10, walk: 12, attack: 12 },
  },
  {
    // Hooded shaman with a bone skull face and a skull-topped staff.
    id: "shaman",
    cell: 32,
    displaySize: 84,
    clips: { idle: 10, walk: 12, attack: 12 },
  },
];

/** Every archetype across its tiers: only the colours differ. */
const ENEMY_SPRITE_SHEETS: readonly EnemySpriteSheet[] = ENEMY_BASE_ART.flatMap(
  (art) =>
    ENEMY_TIER_SUFFIXES.map((tier) => ({
      ...art,
      id: `${art.id}${tier}`,
    })),
);

const sheetTextureKey = (
  sheet: EnemySpriteSheet,
  clip: EnemyAnimClip,
): string => `enemy_${sheet.id}_${clip}`;

const enemyAnimKey = (
  sheet: EnemySpriteSheet,
  clip: EnemyAnimClip,
  card: PlayerCardinal,
): string => `${sheetTextureKey(sheet, clip)}_${card}`;

const SHEETS_BY_TEXTURE_KEY = new Map(
  ENEMY_SPRITE_SHEETS.map((sheet) => [`enemy_${sheet.id}`, sheet]),
);

export function enemySpriteSheetFor(
  textureKey: string,
): EnemySpriteSheet | undefined {
  return SHEETS_BY_TEXTURE_KEY.get(textureKey);
}

/** One spritesheet per enemy clip, queued by the loader and filtered nearest. */
export const ENEMY_SPRITE_SHEET_ASSETS = ENEMY_SPRITE_SHEETS.flatMap((sheet) =>
  ENEMY_ANIM_CLIPS.filter((clip) => sheet.clips[clip] !== undefined).map(
    (clip) => ({
      key: sheetTextureKey(sheet, clip),
      file: `${sheet.id}/${clip}.png`,
      frameWidth: sheet.cell,
      frameHeight: sheet.cell,
    }),
  ),
);

/** Movement speed (wu/s) above which the walk cycle plays instead of idle. */
export const ENEMY_ANIM_MOVE_MIN_SPEED_WU = 6;

/**
 * Texture a spawn starts on: the sheet's idle clip, else the static art (every
 * spawn faces south first).
 */
export function enemySpriteTexture(textureKey: string): string {
  const sheet = enemySpriteSheetFor(textureKey);
  return sheet
    ? sheetTextureKey(sheet, "idle")
    : enemyTextureKey(textureKey, "s");
}

/** Field size (source px, before world scaling) for an enemy texture key. */
export function enemySpriteDisplaySize(textureKey: string): number {
  return enemySpriteSheetFor(textureKey)?.displaySize ?? SPRITE_DISPLAY.enemy;
}

/** Map combat east/west to the sheet row when pack east/west labels are reversed. */
export function enemySheetAnimCardinal(
  sheet: EnemySpriteSheet,
  card: PlayerCardinal,
): PlayerCardinal {
  if (!sheet.swapEastWestCardinal) return card;
  if (card === "e") return "w";
  if (card === "w") return "e";
  return card;
}

/**
 * Frame times (ms) that put `strikeFrame` on screen from the moment the hit
 * registers. The frames before it share `windupMs`; it and every frame after it
 * share the active and recovery phases. Each lasts at least 1 ms: Phaser reads
 * a 0 as "use the clip's frame rate".
 */
export function attackFrameDurationsMs(
  frameCount: number,
  strikeFrame: number,
  swing: EnemySwingTiming,
): number[] {
  const strike = Math.min(Math.max(strikeFrame, 0), frameCount - 1);
  const split = (frames: number, ms: number): number[] =>
    Array.from({ length: frames }, (_, i) =>
      Math.max(
        1,
        Math.round(((i + 1) * ms) / frames) - Math.round((i * ms) / frames),
      ),
    );
  return [
    ...split(strike, swing.windupMs),
    ...split(frameCount - strike, swing.activeMs + swing.recoveryMs),
  ];
}

/** The part of a registered animation frame needed to replay it. */
type AnimFrameRef = { textureKey: string; textureFrame: string | number };

/**
 * The attack animation for this swing: the registered clip replayed with
 * {@link attackFrameDurationsMs}, created on first use and kept per timing (the
 * tiers of one line share a sheet id's timing only when their swings match).
 * `undefined` when the registered clip cannot be read (a scene without
 * animations).
 */
function timedAttackAnimKey(
  scene: Phaser.Scene,
  baseKey: string,
  strikeFrame: number,
  swing: EnemySwingTiming,
): string | undefined {
  const timedKey = `${baseKey}@${swing.windupMs}/${swing.activeMs}/${swing.recoveryMs}`;
  if (scene.anims.exists(timedKey)) return timedKey;
  const base = scene.anims.get?.(baseKey);
  const frames = base?.frames as readonly AnimFrameRef[] | undefined;
  if (!base || !frames?.length) return undefined;
  const durations = attackFrameDurationsMs(frames.length, strikeFrame, swing);
  scene.anims.create({
    key: timedKey,
    frames: frames.map((frame, i) => ({
      key: frame.textureKey,
      frame: frame.textureFrame,
      duration: durations[i]!,
    })),
    frameRate: base.frameRate,
    repeat: 0,
  });
  return timedKey;
}

/**
 * Play the clip for a facing; a pack without attack art keeps walking. The
 * attack clip is a one-shot (registered with `repeat: 0`), so a finished attack
 * holds its last frame for the rest of the swing instead of restarting; looping
 * clips are left to `ignoreIfPlaying`.
 *
 * With `swing`, the attack clip follows the swing's clock so the strike lands
 * with the hit: a sheet with `attackStrikeFrame` replays its clip with that
 * frame starting at the hit; one with `attackSpansSwing` stretches the whole
 * clip over windup + active (`timeScale = clip duration / swing`). Other clips
 * play at their authored rate.
 */
export function playEnemyAnim(
  sprite: Phaser.GameObjects.Sprite,
  sheet: EnemySpriteSheet,
  clip: EnemyAnimClip,
  card: PlayerCardinal,
  swing?: EnemySwingTiming,
): void {
  const playedClip = sheet.clips[clip] ? clip : "walk";
  const rowCard = enemySheetAnimCardinal(sheet, card);
  const baseKey = enemyAnimKey(sheet, playedClip, rowCard);
  const scene = sprite.scene;
  // A pooled or destroyed sprite has no scene; nothing to play on.
  if (!scene?.anims.exists(baseKey)) return;
  const attacking = playedClip === "attack" && swing !== undefined;
  const key =
    attacking && sheet.attackStrikeFrame !== undefined
      ? (timedAttackAnimKey(scene, baseKey, sheet.attackStrikeFrame, swing) ??
        baseKey)
      : baseKey;
  // Completion stops playback but keeps `currentAnim`, so a finished one-shot
  // reads as the current animation while not playing.
  const anims = sprite.anims;
  if (
    playedClip === "attack" &&
    !anims.isPlaying &&
    anims.currentAnim?.key === key
  ) {
    return;
  }
  // A scene without animations (tests) has no duration to read: play at rate 1.
  const clipMs =
    attacking && sheet.attackSpansSwing
      ? (scene.anims.get?.(key)?.duration ?? 0)
      : 0;
  const spanMs = swing ? swing.windupMs + swing.activeMs : 0;
  anims.timeScale = clipMs > 0 && spanMs > 0 ? clipMs / spanMs : 1;
  const restarting = !(anims.isPlaying && anims.currentAnim?.key === key);
  sprite.play(key, true);
  // The swing's clock already counted the step it began in, but a clip only
  // starts accumulating on the next one: credit it that step, or the strike
  // frame would show one frame after the hit.
  if (attacking && sheet.attackStrikeFrame !== undefined && restarting) {
    anims.accumulator = scene.game?.loop?.delta ?? 0;
  }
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

/** One clip's four facing rows, in sheet order; existing animations are kept. */
function registerClipRows(
  scene: Phaser.Scene,
  sheet: EnemySpriteSheet,
  clip: EnemyAnimClip,
  texture: string,
  frameRate: number,
  frames: number,
): void {
  for (const [row, card] of ENEMY_ANIM_ROWS.entries()) {
    const key = enemyAnimKey(sheet, clip, card);
    if (scene.anims.exists(key)) continue;
    const start = row * frames;
    scene.anims.create({
      key,
      frames: scene.anims.generateFrameNumbers(texture, {
        start,
        end: start + frames - 1,
      }),
      frameRate,
      repeat: clip === "attack" ? 0 : -1,
    });
  }
}

/** Register `<textureKey>_<clip>_<cardinal>` once per scene; skips unloaded sheets. */
export function registerEnemySpriteSheetAnimations(
  scene: Phaser.Scene,
  sheets: readonly EnemySpriteSheet[] = ENEMY_SPRITE_SHEETS,
): void {
  for (const sheet of sheets) {
    for (const clip of ENEMY_ANIM_CLIPS) {
      const frameRate = sheet.clips[clip];
      if (frameRate === undefined) continue;
      const texture = sheetTextureKey(sheet, clip);
      const frames = clipFrameCount(scene, texture, sheet.cell);
      if (frames === 0) continue;
      registerClipRows(scene, sheet, clip, texture, frameRate, frames);
    }
  }
}
