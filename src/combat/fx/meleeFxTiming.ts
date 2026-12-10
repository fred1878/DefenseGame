import type { EnemyMeleeCombat } from "../../core/enemyTuning";

/** Grunt PVFX strike peak (0-based frame in the 5-frame slash). */
const GRUNT_MELEE_FX_STRIKE_FRAME = 2;
const GRUNT_MELEE_FX_FRAME_COUNT = 5;

/**
 * The grunt's hit should land on the slash's strike frame. The grunt's damage
 * registers on the first active tick, `windupMs` after the swing starts, so
 * `fxStartMs` is set per grunt row (each tier has its own windup) such that the
 * strike frame starts exactly there. The JSON `fxStartMs` is ignored for grunts.
 */
export function finalizeEnemyMeleeFxTiming(
  enemyDefId: string,
  melee: EnemyMeleeCombat,
): EnemyMeleeCombat {
  const baseId = enemyDefId.replace(/_t[0-9]+$/, "");
  if (baseId !== "grunt" || melee.fxDurationMs === undefined) {
    return melee;
  }
  const fxStartMs = Math.max(
    0,
    Math.round(
      melee.windupMs -
        (GRUNT_MELEE_FX_STRIKE_FRAME / GRUNT_MELEE_FX_FRAME_COUNT) *
          melee.fxDurationMs,
    ),
  );
  return { ...melee, fxStartMs };
}

/** Wall-clock ms from windup start when a swipe reaches `strikeFrameIndex`. */
export function meleeFxStrikeWallClockMs(
  fxStartMs: number,
  fxDurationMs: number,
  frameCount: number,
  strikeFrameIndex: number,
): number {
  return fxStartMs + (strikeFrameIndex / frameCount) * fxDurationMs;
}

/** `fxStartMs` that preserves strike-frame wall-clock after changing `fxDurationMs`. */
export function meleeFxRetimedStartMs(
  priorFxStartMs: number,
  priorFxDurationMs: number,
  nextFxDurationMs: number,
  frameCount: number,
  strikeFrameIndex: number,
): number {
  const strikeWallMs = meleeFxStrikeWallClockMs(
    priorFxStartMs,
    priorFxDurationMs,
    frameCount,
    strikeFrameIndex,
  );
  return strikeWallMs - (strikeFrameIndex / frameCount) * nextFxDurationMs;
}

/**
 * Phaser `anims.timeScale` for enemy sheets.
 * Omit target → 1 (natural speed). Shorter target → speed up; longer → slow/stretch.
 */
export function meleeFxPlaybackTimeScale(
  naturalDurationMs: number,
  targetDurationMs: number | undefined,
): number {
  if (
    targetDurationMs === undefined ||
    targetDurationMs <= 0 ||
    naturalDurationMs <= 0
  ) {
    return 1;
  }
  return naturalDurationMs / targetDurationMs;
}
