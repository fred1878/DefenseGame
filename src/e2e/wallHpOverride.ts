import type Phaser from "phaser";

/**
 * Phaser registry key holding the E2E wall HP floor. It lives in the registry
 * so it survives the night start: `DefenseScene.create` seeds the wall from it
 * and `DefenseFrameTick` never lets enemy wall damage drop `run.wallHp` below
 * it (Playwright captures of a settled crowd need a wall that holds).
 */
export const E2E_WALL_HP_OVERRIDE_KEY = "e2eWallHpOverride";

type RegistryLike = Pick<Phaser.Data.DataManager, "get">;

/** The override in world HP, or null when unset (never a negative value). */
export function e2eWallHpOverride(registry: RegistryLike): number | null {
  const value = registry.get(E2E_WALL_HP_OVERRIDE_KEY) as unknown;
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(0, Math.floor(value))
    : null;
}
