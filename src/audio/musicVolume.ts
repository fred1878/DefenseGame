/** Music volume for the current device. The Settings overlay sets it. */

/** Steps the settings buttons and debug menu cycle through, in percent. */
export const MUSIC_VOLUME_STEPS = [0, 25, 50, 75, 100] as const;

/** localStorage key for the saved music level. */
export const MUSIC_VOLUME_STORAGE_KEY = "defensegame.musicVolumePercent";

const DEFAULT_PERCENT = 100;

function clampPercent(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function readStoredPercent(): number | null {
  try {
    if (typeof localStorage === "undefined") return null;
    const raw = localStorage.getItem(MUSIC_VOLUME_STORAGE_KEY);
    if (raw === null) return null;
    const n = Number(raw);
    return Number.isFinite(n) ? clampPercent(n) : null;
  } catch {
    return null;
  }
}

function writeStoredPercent(value: number): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(MUSIC_VOLUME_STORAGE_KEY, String(value));
  } catch {
    // Storage can be blocked (private mode, sandboxed iframe): keep in memory.
  }
}

let percent = readStoredPercent() ?? DEFAULT_PERCENT;

/** Current music volume in percent (0 mutes). */
export function getMusicVolumePercent(): number {
  return percent;
}

/** Set music volume in percent; values are clamped and rounded and persisted. */
export function setMusicVolumePercent(value: number): void {
  if (!Number.isFinite(value)) return;
  percent = clampPercent(value);
  writeStoredPercent(percent);
}

/** Multiplier for the music track's base volume (0 when muted, 1 at 100%). */
export function musicVolumeScale(): number {
  return percent / 100;
}

/** Re-read the saved device preference (tests and boot). */
export function resetMusicVolume(): void {
  percent = readStoredPercent() ?? DEFAULT_PERCENT;
}
