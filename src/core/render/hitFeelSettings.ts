import type Phaser from "phaser";

export type HitFeelOption = "screenShake" | "hitStop";

const STORAGE_KEYS: Record<HitFeelOption, string> = {
  screenShake: "defensegame.screenShake",
  hitStop: "defensegame.hitStop",
};

const registryKey = (option: HitFeelOption): string =>
  `hitFeelSetting:${option}`;

/** The device's own accessibility preference, which overrides the game settings. */
export function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true
  );
}

/** Saved device preference; on unless the player turned it off. */
export function isHitFeelOptionEnabled(
  scene: Pick<Phaser.Scene, "registry">,
  option: HitFeelOption,
): boolean {
  const cached = scene.registry.get(registryKey(option)) as boolean | undefined;
  if (cached !== undefined) return cached;
  let enabled = true;
  try {
    if (typeof localStorage !== "undefined") {
      enabled = localStorage.getItem(STORAGE_KEYS[option]) !== "0";
    }
  } catch {
    // Storage can be blocked (private mode, sandboxed iframe): use the default.
  }
  scene.registry.set(registryKey(option), enabled);
  return enabled;
}

export function setHitFeelOption(
  scene: Pick<Phaser.Scene, "registry">,
  option: HitFeelOption,
  enabled: boolean,
): void {
  scene.registry.set(registryKey(option), enabled);
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(STORAGE_KEYS[option], enabled ? "1" : "0");
    }
  } catch {
    // Keep the in-memory choice when storage is blocked.
  }
}
