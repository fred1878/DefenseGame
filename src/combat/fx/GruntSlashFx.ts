import Phaser from "phaser";
import { acquireMeleeFxSprite, releaseMeleeFxSprite } from "./meleeFxPool";

/**
 * Grunt slash dressing on top of the 5-frame `grunt-slash-128x128-s3-c1`
 * sheet. The sheet is flat, normal-blended and stays one size for the whole
 * swing, so it read as a thin sticker. Here every frame gets its own size and
 * opacity (the crescent opens up and thins out as the blade passes), the
 * sprite blends additively so the white core glows against the dirt, and a
 * bigger, fainter echo of the same clip trails the main swipe.
 *
 * All of it is driven from the sprite's own animation-update event with one
 * shared listener per role, and both sprites come from the swipe pool, so a
 * swing allocates nothing beyond the two pooled sprites.
 */
/** The part of Phaser's `AnimationFrame` the swipe reads (sheet frame number). */
type AnimFrameLike = { readonly textureFrame: string | number };

type FrameLook = { readonly scale: number; readonly alpha: number };

/** Per sheet frame, relative to the configured display size. */
export const GRUNT_SLASH_LOOK: readonly FrameLook[] = [
  { scale: 0.8, alpha: 0.6 },
  { scale: 0.98, alpha: 1 },
  { scale: 1.08, alpha: 1 },
  { scale: 1.14, alpha: 0.85 },
  { scale: 1.16, alpha: 0.4 },
];

/** The trailing echo: wider and fainter, so it reads as the blade's wake. */
export const GRUNT_SLASH_ECHO_LOOK: readonly FrameLook[] = [
  { scale: 1, alpha: 0.2 },
  { scale: 1.12, alpha: 0.4 },
  { scale: 1.2, alpha: 0.42 },
  { scale: 1.26, alpha: 0.28 },
  { scale: 1.3, alpha: 0.1 },
];

/** How long the echo lags the main swipe (clip time, before retiming). */
export const GRUNT_SLASH_ECHO_DELAY_MS = 45;

/** Echo sits just under the main swipe so the bright core stays on top. */
const ECHO_DEPTH_OFFSET = 0.01;

/** Display size the swipe was given, kept so each frame can rescale from it. */
const baseSizes = new WeakMap<
  Phaser.GameObjects.Sprite,
  { w: number; h: number }
>();

function applyLook(
  sprite: Phaser.GameObjects.Sprite,
  look: readonly FrameLook[],
  frame: AnimFrameLike,
): void {
  const base = baseSizes.get(sprite);
  const entry = look[Number(frame.textureFrame)];
  if (!base || !entry) return;
  sprite.setDisplaySize(base.w * entry.scale, base.h * entry.scale);
  sprite.setAlpha(entry.alpha);
}

function onMainFrame(
  _anim: unknown,
  frame: AnimFrameLike,
  sprite: Phaser.GameObjects.Sprite,
): void {
  applyLook(sprite, GRUNT_SLASH_LOOK, frame);
}

function onEchoFrame(
  _anim: unknown,
  frame: AnimFrameLike,
  sprite: Phaser.GameObjects.Sprite,
): void {
  applyLook(sprite, GRUNT_SLASH_ECHO_LOOK, frame);
}

function onEchoStart(
  _anim: unknown,
  _frame: AnimFrameLike,
  sprite: Phaser.GameObjects.Sprite,
): void {
  sprite.setVisible(true);
}

/** Style an acquired grunt swipe sprite; call before `play`. */
export function styleGruntSlash(
  sprite: Phaser.GameObjects.Sprite,
  displayW: number,
  displayH: number,
): void {
  baseSizes.set(sprite, { w: displayW, h: displayH });
  sprite.setBlendMode(Phaser.BlendModes.ADD);
  sprite.on(Phaser.Animations.Events.ANIMATION_UPDATE, onMainFrame);
  const first = GRUNT_SLASH_LOOK[0]!;
  sprite.setDisplaySize(displayW * first.scale, displayH * first.scale);
  sprite.setAlpha(first.alpha);
}

/**
 * Start the trailing echo for a grunt swipe: a second pooled sprite with the
 * same pose, hidden until its delayed clip starts. It is not tracked by the
 * enemy, so it simply plays out if the swing is interrupted.
 */
export function spawnGruntSlashEcho(
  scene: Phaser.Scene,
  main: Phaser.GameObjects.Sprite,
  animKey: string,
  timeScale: number,
  w: number,
  h: number,
): Phaser.GameObjects.Sprite {
  const echo = acquireMeleeFxSprite(scene, main.x, main.y, main.texture.key);
  baseSizes.set(echo, { w, h });
  const first = GRUNT_SLASH_ECHO_LOOK[0]!;
  echo.setOrigin(0.5, 0.5);
  echo.setFlipX(main.flipX);
  echo.setRotation(main.rotation);
  echo.setDepth(main.depth - ECHO_DEPTH_OFFSET);
  echo.setBlendMode(Phaser.BlendModes.ADD);
  echo.setDisplaySize(w * first.scale, h * first.scale);
  echo.setAlpha(first.alpha);
  echo.setVisible(false);
  echo.anims.timeScale = timeScale;
  echo.on(Phaser.Animations.Events.ANIMATION_START, onEchoStart);
  echo.on(Phaser.Animations.Events.ANIMATION_UPDATE, onEchoFrame);
  echo.once(Phaser.Animations.Events.ANIMATION_COMPLETE, () => {
    releaseMeleeFxSprite(scene, echo);
  });
  echo.playAfterDelay(animKey, GRUNT_SLASH_ECHO_DELAY_MS / timeScale);
  return echo;
}
