import type Phaser from "phaser";

/**
 * Shared guard for optional FX/audio assets.
 *
 * Production callers use this instead of open-coding `scene.textures.exists(...)`
 * so that every bail-out is counted (telemetry) and, in development, warned
 * about (dev warnings). The asset may be missing because a deferred load failed
 * or a pack was never queued; the caller must treat a `false` result as "skip".
 */

const BAILOUTS = new Map<string, number>();

function bucket(label: string): string {
  return label.trim() || "unknown";
}

function warnMissing(label: string, missing: readonly string[]): void {
  if (import.meta.env?.DEV !== true) return;
  // eslint-disable-next-line no-console
  console.warn(`[fx-guard] ${bucket(label)}: missing ${missing.join(", ")}`);
}

function record(label: string): void {
  const key = bucket(label);
  BAILOUTS.set(key, (BAILOUTS.get(key) ?? 0) + 1);
}

/** Reset telemetry counters (tests). */
export function resetFxGuardTelemetry(): void {
  BAILOUTS.clear();
}

/** Snapshot of bail-out counts keyed by guard label. */
export function fxGuardBailoutCounts(): Record<string, number> {
  return Object.fromEntries(BAILOUTS);
}

/** Total bail-outs across all labels. */
export function fxGuardBailoutTotal(): number {
  let total = 0;
  for (const n of BAILOUTS.values()) total += n;
  return total;
}

/** Guard a set of texture keys. Returns true only when all exist. */
export function fxTextureGuard(
  scene: Phaser.Scene | null | undefined,
  keys: readonly string[],
  label = "",
): boolean {
  if (!scene?.textures?.exists) {
    record(label || keys.join(","));
    warnMissing(label || keys.join(","), keys);
    return false;
  }
  const missing = keys.filter((k) => !scene.textures.exists(k));
  if (missing.length > 0) {
    record(label || keys.join(","));
    warnMissing(label || keys.join(","), missing);
    return false;
  }
  return true;
}

/** Guard a set of audio cache keys. Returns true only when all exist. */
export function fxAudioGuard(
  scene: Phaser.Scene | null | undefined,
  keys: readonly string[],
  label = "",
): boolean {
  if (!scene?.cache?.audio?.exists) {
    record(label || keys.join(","));
    warnMissing(label || keys.join(","), keys);
    return false;
  }
  const missing = keys.filter((k) => !scene.cache.audio.exists(k));
  if (missing.length > 0) {
    record(label || keys.join(","));
    warnMissing(label || keys.join(","), missing);
    return false;
  }
  return true;
}

/** Convenience: guard a single texture key. */
export function fxTextureExists(
  scene: Phaser.Scene | null | undefined,
  key: string,
  label = "",
): boolean {
  return fxTextureGuard(scene, [key], label || key);
}
