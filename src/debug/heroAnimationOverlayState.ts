import type Phaser from "phaser";

/** Registry key for the E2E-only hero animation debug overlay. */
export const HERO_ANIMATION_OVERLAY_KEY = "heroAnimationOverlay";

export function setHeroAnimationOverlay(
  registry: Phaser.Data.DataManager,
  on: boolean,
): void {
  if (on) registry.set(HERO_ANIMATION_OVERLAY_KEY, true);
  else registry.remove(HERO_ANIMATION_OVERLAY_KEY);
}

export function heroAnimationOverlayOn(
  registry: Phaser.Data.DataManager,
): boolean {
  return registry.get(HERO_ANIMATION_OVERLAY_KEY) === true;
}
