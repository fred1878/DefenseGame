import type { EnemyMeleeCombat } from "../../core/enemyTuning";

/** Grunt PVFX strike peak (0-based frame in the 5-frame slash). */
const GRUNT_MELEE_FX_STRIKE_FRAME = 2;
const GRUNT_MELEE_FX_FRAME_COUNT = 5;

/** Reference swipe timing the strike frame was authored against (wall-clock anchor). */
const GRUNT_FX_REFERENCE_START_MS = 160;
const GRUNT_FX_REFERENCE_DURATION_MS = 417;

/**
 * `fxStartMs` in data is delay from swing windup start (idle→windup), not from active.
 * Required in JSON — no runtime default.
 */
export function finalizeEnemyMeleeFxTiming(
  enemyDefId: string,
  melee: EnemyMeleeCombat,
): EnemyMeleeCombat {
  const baseId = enemyDefId.replace(/_t[0-9]+$/, "");
  if (baseId !== "grunt" || melee.fxDurationMs === undefined) {
    return melee;
  }
  const fxStartMs = Math.round(
    meleeFxRetimedStartMs(
      GRUNT_FX_REFERENCE_START_MS,
      GRUNT_FX_REFERENCE_DURATION_MS,
      melee.fxDurationMs,
      GRUNT_MELEE_FX_FRAME_COUNT,
      GRUNT_MELEE_FX_STRIKE_FRAME,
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

/**
 * Delay from the swing's first active tick (when the hit registers) to the
 * grunt slash's strike frame, so hit sparks land with the blade's peak instead
 * of ~120 ms ahead of it. Never negative.
 */
export function gruntSlashHitDelayMs(
  melee: Pick<EnemyMeleeCombat, "windupMs" | "fxStartMs" | "fxDurationMs">,
): number {
  if (melee.fxDurationMs === undefined) return 0;
  const strikeMs = meleeFxStrikeWallClockMs(
    melee.fxStartMs,
    melee.fxDurationMs,
    GRUNT_MELEE_FX_FRAME_COUNT,
    GRUNT_MELEE_FX_STRIKE_FRAME,
  );
  return Math.max(0, Math.round(strikeMs - melee.windupMs));
}
