/** SFX volume for the current save. The debug menu's AUDIO row sets it. */

/** Steps the debug menu cycles through, in percent. */
export const SFX_VOLUME_STEPS = [0, 25, 50, 75, 100] as const;

let percent = 100;

/** Current SFX volume in percent (0 mutes). */
export function getSfxVolumePercent(): number {
  return percent;
}

/** Set SFX volume in percent; values are clamped and rounded. */
export function setSfxVolumePercent(value: number): void {
  if (!Number.isFinite(value)) return;
  percent = Math.max(0, Math.min(100, Math.round(value)));
}

/** Multiplier for a call's own volume (0 when muted, 1 at 100%). */
export function sfxVolumeScale(): number {
  return percent / 100;
}
