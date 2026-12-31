import type Phaser from "phaser";

/** Fortify enemy route display: full preview, hidden, or breach markers only. */
export type FortifyRouteMode = "on" | "off" | "targets";

export const FORTIFY_ROUTE_MODE_STORAGE_KEY = "defensegame.fortifyRoutePreview";
const REGISTRY_KEY = "fortifyRoutePreviewMode";

export const FORTIFY_ROUTE_MODE_LABEL: Record<FortifyRouteMode, string> = {
  on: "Routes: On",
  off: "Routes: Off",
  targets: "Targets only",
};

const NEXT: Record<FortifyRouteMode, FortifyRouteMode> = {
  on: "off",
  off: "targets",
  targets: "on",
};

type RegistryScene = Pick<Phaser.Scene, "registry">;

/** Saved device preference; the full preview unless another mode was chosen. */
export function readFortifyRouteMode(scene: RegistryScene): FortifyRouteMode {
  const cached = scene.registry.get(REGISTRY_KEY) as
    | FortifyRouteMode
    | undefined;
  if (cached !== undefined) return cached;
  let mode: FortifyRouteMode = "on";
  try {
    if (typeof localStorage !== "undefined") {
      const stored = localStorage.getItem(FORTIFY_ROUTE_MODE_STORAGE_KEY);
      if (stored === "off" || stored === "targets") mode = stored;
    }
  } catch {
    // Storage can be blocked (private mode, sandboxed iframe): use the default.
  }
  scene.registry.set(REGISTRY_KEY, mode);
  return mode;
}

/** Cycle On → Off → Targets only → On and remember the choice. */
export function cycleFortifyRouteMode(scene: RegistryScene): FortifyRouteMode {
  const mode = NEXT[readFortifyRouteMode(scene)];
  scene.registry.set(REGISTRY_KEY, mode);
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(FORTIFY_ROUTE_MODE_STORAGE_KEY, mode);
    }
  } catch {
    // Keep the in-memory choice when storage is blocked.
  }
  return mode;
}
