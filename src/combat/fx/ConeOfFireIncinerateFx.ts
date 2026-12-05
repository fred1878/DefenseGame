import Phaser from "phaser";
import { DEFENSE_RENDER_DEPTH } from "../../config";
import {
  assertPvfxClipReady,
  PVFX_ANIM,
  PVFX_TEXTURE,
} from "../../content/combatPvfxAssets";
import { worldUnit } from "../../config/worldScale";
import { meleeFxPlaybackTimeScale } from "./meleeFxTiming";
import { spawnOneShotSpriteFx } from "./oneShotSpriteFx";

const DEPTH = DEFENSE_RENDER_DEPTH.playerCombatFx;

/** PVFX `fire/incinerate` lit — pivot in 64×64 source space. */
export const INCINERATE_SOURCE_SIZE = 64;
export const INCINERATE_ORIGIN_X = 22 / INCINERATE_SOURCE_SIZE;
export const INCINERATE_ORIGIN_Y = 60 / INCINERATE_SOURCE_SIZE;

/** Fan offset from center aim (25° each side). */
export const CONE_OF_FIRE_FAN_STEP_RAD = Phaser.Math.DegToRad(25);

/**
 * Incinerate art travels toward the top of the sheet (+local Y = screen up at rotation 0).
 * Map world aim (from `atan2`) to sprite rotation without flipX.
 */
export const PVFX_INCINERATE_UP_ROT_OFFSET = Math.PI / 2;

export function incinerateRotationRad(facingRad: number): number {
  return facingRad + PVFX_INCINERATE_UP_ROT_OFFSET;
}

export function coneOfFireFanAngles(
  facingRad: number,
): [number, number, number] {
  const step = CONE_OF_FIRE_FAN_STEP_RAD;
  return [facingRad - step, facingRad, facingRad + step];
}

/**
 * Retimed incinerate playback (natural clip ~1.26 s at 18×70 ms) so the flame front
 * reads active during the channeled cone damage window, not after it.
 */
export const CONE_OF_FIRE_INCINERATE_PLAYBACK_MS = 500;

/** Three fanning `fire/incinerate` PVFX at the caster on the first cone tick. */
export function playConeOfFireIncinerateFx(
  scene: Phaser.Scene,
  originX: number,
  originY: number,
  facingRad: number,
  coneRangeWu: number,
  registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
  playbackMs: number = CONE_OF_FIRE_INCINERATE_PLAYBACK_MS,
): void {
  assertPvfxClipReady(
    scene,
    PVFX_TEXTURE.incinerate,
    PVFX_ANIM.incinerate,
    "cone_of_fire",
  );
  const rangePx = worldUnit(coneRangeWu, scene.registry);
  const display = Math.max(rangePx, INCINERATE_SOURCE_SIZE);
  const animMs = scene.anims.get(PVFX_ANIM.incinerate)?.duration ?? 0;
  const timeScale = meleeFxPlaybackTimeScale(animMs, playbackMs);
  for (const aim of coneOfFireFanAngles(facingRad)) {
    const sprite = spawnOneShotSpriteFx(
      scene,
      {
        texture: PVFX_TEXTURE.incinerate,
        anim: PVFX_ANIM.incinerate,
        x: originX,
        y: originY,
        depth: DEPTH,
        alpha: 0.95,
        width: display,
        height: display,
        originX: INCINERATE_ORIGIN_X,
        originY: INCINERATE_ORIGIN_Y,
        rotationRad: incinerateRotationRad(aim),
      },
      registerWorldDraw,
    );
    if (timeScale !== 1) sprite.anims.timeScale = timeScale;
  }
}
