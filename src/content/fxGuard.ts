import type Phaser from "phaser";

function bucket(label: string): string {
  return label.trim() || "unknown";
}

function warnMissing(label: string, missing: readonly string[]): void {
  if (import.meta.env?.DEV !== true) return;
  // eslint-disable-next-line no-console
  console.warn(`[fx-guard] ${label}: missing ${missing.join(", ")}`);
}

/**
 * Shared guard for optional FX/audio assets. `exists` is the cache accessor
 * (`scene.textures.exists` or `scene.cache.audio.exists`). Returns true only
 * when every key exists. Callers treat `false` as "skip".
 */
function fxGuard(
  exists: ((key: string) => boolean) | null | undefined,
  keys: readonly string[],
  label = "",
): boolean {
  const name = bucket(label);
  if (!exists) {
    warnMissing(name, keys);
    return false;
  }
  const missing = keys.filter((k) => !exists(k));
  if (missing.length > 0) {
    warnMissing(name, missing);
    return false;
  }
  return true;
}

/** Guard a set of texture keys. */
export function fxTextureGuard(
  scene: Phaser.Scene | null | undefined,
  keys: readonly string[],
  label = "",
): boolean {
  const exists = scene?.textures?.exists;
  return fxGuard(
    exists ? exists.bind(scene?.textures) : undefined,
    keys,
    label,
  );
}

/** Guard a set of audio cache keys. */
export function fxAudioGuard(
  scene: Phaser.Scene | null | undefined,
  keys: readonly string[],
  label = "",
): boolean {
  const cache = scene?.cache?.audio;
  const exists = cache?.exists;
  return fxGuard(exists ? exists.bind(cache) : undefined, keys, label);
}
