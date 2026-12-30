import type Phaser from "phaser";
import { WALL_SENTRY_FRAME_SIZE } from "../../content/wallSentryAssets";

/**
 * Cosmetic wall-defense clips that must not block town or night loads when they
 * fail permanently (a missing broken-wall still is better than a fatal panel).
 */
const DEGRADABLE_KEY =
  /^(wall_sentry|wall_scorpion|pitch_spouts|ward_stones|witchfire_braziers)_.+_broken$/;

export function isDegradableAssetKey(key: string): boolean {
  return DEGRADABLE_KEY.test(key);
}

/** One transparent frame so sprites using the sheet still resolve a texture. */
export function applyDegradableAssetPlaceholder(
  scene: Phaser.Scene,
  key: string,
): void {
  if (scene.textures.exists(key)) return;
  const size = WALL_SENTRY_FRAME_SIZE;
  const texture = scene.textures.createCanvas(key, size, size);
  if (!texture) return;
  texture.context.clearRect(0, 0, size, size);
  texture.refresh();
}
