import Phaser from "phaser";
import { DEFENSE_RENDER_DEPTH } from "../../config";
import { COMBAT_FX_TEXTURE, SPRITE_DISPLAY } from "../../content/assets";
import {
  ensureMeleeFxAnimation,
  enemyMeleeFxSpec,
  enemyMeleeFxTransform,
  meleeFxAnimDurationMs,
  type EnemyMeleeFxSpec,
} from "../../content/meleeFxAssets";
import type { EnemyMeleeCombat } from "../../core/enemyTuning";
import { spawnGruntSlashEcho, styleGruntSlash } from "./GruntSlashFx";
import { acquireMeleeFxSprite, releaseMeleeFxSprite } from "./meleeFxPool";
import { meleeFxPlaybackTimeScale } from "./meleeFxTiming";
import { worldDisplayPx, worldUnit } from "../../config/worldScale";
import { emitGameEvent, hasGameEventListeners } from "../../core/gameEvents";

/** At rotation 0, `slash-arc-v2` strike bisector points west; combat facing is attack direction (+X = east). */
const SLASH_ARC_V2_ROT_OFFSET = Math.PI;

/** Peter pick: v1 `slash-arc-v2` at 48px source, scaled for on-screen melee read. */
const PLAYER_SLASH_OFFSET = 24;

/** Above entity sprites; below enemy nameplates (see `DEFENSE_RENDER_DEPTH`). */
const PLAYER_MELEE_FX_DEPTH = DEFENSE_RENDER_DEPTH.playerCombatFx;

/** Locked grunt v2 mirror at 32px source. */
const GRUNT_SLASH_OFFSET = 12;

export function showPlayerMeleeSwipe(
  scene: Phaser.Scene,
  x: number,
  y: number,
  facingRad: number,
  fxDurationMs: number | undefined,
  naturalFadeMs: number,
  registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
): void {
  spawnSlashFade(
    scene,
    x,
    y,
    facingRad,
    worldUnit(PLAYER_SLASH_OFFSET, scene.registry),
    COMBAT_FX_TEXTURE.playerMelee,
    worldDisplayPx(SPRITE_DISPLAY.playerMeleeSlash, scene.registry),
    worldDisplayPx(SPRITE_DISPLAY.playerMeleeSlash, scene.registry),
    fxDurationMs,
    naturalFadeMs,
    PLAYER_MELEE_FX_DEPTH,
    registerWorldDraw,
  );
}

export function meleeSwipeRotation(facingRad: number): number {
  return facingRad + SLASH_ARC_V2_ROT_OFFSET;
}

export type EnemyMeleeVfxSizing = Pick<
  EnemyMeleeCombat,
  "vfxDisplayW" | "vfxDisplayH" | "vfxOffsetWu"
>;

export function showEnemyMeleeSwipe(
  scene: Phaser.Scene,
  enemyDefId: string,
  x: number,
  y: number,
  facingRad: number,
  fxDurationMs: number | undefined,
  fallbackNaturalMs: number,
  vfxSize: EnemyMeleeVfxSizing,
): Phaser.GameObjects.Sprite | undefined {
  const spec = enemyMeleeFxSpec(enemyDefId);
  let sprite: Phaser.GameObjects.Sprite | undefined;
  if (spec) {
    // The swipe sheets land in the deferred FX batch, so a swing that starts
    // seconds into a night can beat its anims (or the sheets themselves on a
    // slow link). The swipe is cosmetic: register the anim on demand when the
    // sheet is cached, and skip the art when it is not — never fail the swing.
    if (ensureMeleeFxAnimation(scene, spec.clipId)) {
      sprite = spawnEnemyMeleeAnim(
        scene,
        spec,
        vfxSize,
        x,
        y,
        facingRad,
        fxDurationMs,
      );
    }
  } else {
    spawnGruntMeleeFallback(
      scene,
      x,
      y,
      facingRad,
      fxDurationMs,
      fallbackNaturalMs,
    );
  }
  emitEnemyMeleeFx(enemyDefId, facingRad);
  return sprite;
}

function emitEnemyMeleeFx(enemyDefId: string, facingRad: number): void {
  if (!hasGameEventListeners("enemyMeleeFx")) return;
  const spec = enemyMeleeFxSpec(enemyDefId);
  const pose = spec
    ? enemyMeleeFxTransform(facingRad, spec)
    : { rotation: meleeSwipeRotation(facingRad), flipX: false };
  emitGameEvent("enemyMeleeFx", {
    enemyDefId,
    facingRad,
    rotation: pose.rotation,
    flipX: pose.flipX,
  });
}

function spawnGruntMeleeFallback(
  scene: Phaser.Scene,
  x: number,
  y: number,
  facingRad: number,
  fxDurationMs: number | undefined,
  naturalFadeMs: number,
): void {
  spawnSlashFade(
    scene,
    x,
    y,
    facingRad,
    worldUnit(GRUNT_SLASH_OFFSET, scene.registry),
    COMBAT_FX_TEXTURE.gruntMelee,
    worldDisplayPx(SPRITE_DISPLAY.gruntMeleeSlash, scene.registry),
    worldDisplayPx(SPRITE_DISPLAY.gruntMeleeSlash, scene.registry),
    fxDurationMs,
    naturalFadeMs,
    DEFENSE_RENDER_DEPTH.enemyCombatFx,
  );
}

function spawnEnemyMeleeAnim(
  scene: Phaser.Scene,
  spec: EnemyMeleeFxSpec,
  vfxSize: EnemyMeleeVfxSizing,
  x: number,
  y: number,
  facingRad: number,
  fxDurationMs: number | undefined,
): Phaser.GameObjects.Sprite {
  const offset = worldUnit(vfxSize.vfxOffsetWu, scene.registry);
  const ox = x + Math.cos(facingRad) * offset;
  const oy = y + Math.sin(facingRad) * offset;
  const sprite = acquireMeleeFxSprite(scene, ox, oy, spec.textureKey);
  const reg = scene.registry;
  sprite.setDisplaySize(
    worldDisplayPx(vfxSize.vfxDisplayW, reg),
    worldDisplayPx(vfxSize.vfxDisplayH, reg),
  );
  sprite.setOrigin(0.5, 0.5);
  const { rotation, flipX } = enemyMeleeFxTransform(facingRad, spec);
  sprite.setFlipX(flipX);
  sprite.setRotation(rotation);
  const grunt = spec.clipId === "grunt";
  sprite.setDepth(DEFENSE_RENDER_DEPTH.enemyCombatFx);
  sprite.setAlpha(0.92);
  const naturalMs = meleeFxAnimDurationMs(spec.clipId);
  const timeScale = meleeFxPlaybackTimeScale(naturalMs, fxDurationMs);
  sprite.anims.timeScale = timeScale;
  if (grunt) {
    const w = worldDisplayPx(vfxSize.vfxDisplayW, reg);
    const h = worldDisplayPx(vfxSize.vfxDisplayH, reg);
    styleGruntSlash(sprite, w, h);
    spawnGruntSlashEcho(scene, sprite, spec.animKey, timeScale, w, h);
  }
  sprite.play(spec.animKey);
  sprite.once(Phaser.Animations.Events.ANIMATION_COMPLETE, () => {
    releaseMeleeFxSprite(scene, sprite);
  });
  return sprite;
}

function spawnSlashFade(
  scene: Phaser.Scene,
  x: number,
  y: number,
  facingRad: number,
  offset: number,
  textureKey: string,
  displayW: number,
  displayH: number,
  targetDurationMs: number | undefined,
  naturalDurationMs: number,
  depth: number,
  registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
): void {
  const ox = x + Math.cos(facingRad) * offset;
  const oy = y + Math.sin(facingRad) * offset;
  const img = scene.add.image(ox, oy, textureKey);
  img.setDisplaySize(displayW, displayH);
  img.setOrigin(0.5, 0.5);
  img.setRotation(meleeSwipeRotation(facingRad));
  img.setDepth(depth);
  img.setAlpha(0.92);
  registerWorldDraw?.(img);
  if (textureKey === COMBAT_FX_TEXTURE.playerMelee) {
    emitGameEvent("playerMeleeFx", {});
  }
  let fadeMs: number;
  let delayMs: number;
  if (targetDurationMs === undefined) {
    fadeMs = Math.max(80, naturalDurationMs - 40);
    delayMs = Math.min(40, naturalDurationMs * 0.25);
  } else {
    fadeMs = targetDurationMs;
    delayMs = 0;
  }
  scene.tweens.add({
    targets: img,
    alpha: 0,
    duration: fadeMs,
    delay: delayMs,
    ease: "Quad.easeOut",
    onComplete: () => img.destroy(),
  });
}
