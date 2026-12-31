import type { WallDefensesConfig } from "./wallDefenseTypes";

let current: WallDefensesConfig | null = null;

/** Boot (and tests) install the validated `wall_defenses.json`. */
export function setWallDefensesConfig(config: WallDefensesConfig): void {
  current = config;
}

export function getWallDefensesConfig(): WallDefensesConfig {
  if (!current) {
    throw new Error(
      "wall defenses config not loaded (call setWallDefensesConfig)",
    );
  }
  return current;
}

/** Test hook: forget the installed config. */
export function resetWallDefensesConfig(): void {
  current = null;
}
