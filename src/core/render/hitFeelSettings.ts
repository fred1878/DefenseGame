import type Phaser from "phaser";

const STORAGE_KEY = "defensegame.hitStop";
const REGISTRY_KEY = "hitFeelSetting:hitStop";

/** The device's own accessibility preference, which overrides the game settings. */
export function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true
  );
}

/** Saved device preference; on unless the player turned it off. */
export function isHitStopEnabled(
  scene: Pick<Phaser.Scene, "registry">,
): boolean {
  const cached = scene.registry.get(REGISTRY_KEY) as boolean | undefined;
  if (cached !== undefined) return cached;
  let enabled = true;
  try {
    if (typeof localStorage !== "undefined") {
      enabled = localStorage.getItem(STORAGE_KEY) !== "0";
    }
  } catch {
    // Storage can be blocked (private mode, sandboxed iframe): use the default.
  }
  scene.registry.set(REGISTRY_KEY, enabled);
  return enabled;
}

export function setHitStopEnabled(
  scene: Pick<Phaser.Scene, "registry">,
  enabled: boolean,
): void {
  scene.registry.set(REGISTRY_KEY, enabled);
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(STORAGE_KEY, enabled ? "1" : "0");
    }
  } catch {
    // Keep the in-memory choice when storage is blocked.
  }
}
