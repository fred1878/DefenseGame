import { describe, expect, it, vi } from "vitest";
import { asScene, fakeScene } from "../../test/fakeScene";
import { mockEnemyInstance } from "../../test/testEnemyInstance";
import {
  enemyCombatTick,
  type EnemyCombatTickContext,
} from "./enemyCombatModules";

type KitKey =
  | "arrowRain"
  | "javelineer"
  | "stationaryRanged"
  | "rangedHybrid"
  | "lobber";

/** One enemy of a kit behaviour, with the kit row removed from the instance. */
function ctx(behavior: string, kit: KitKey): EnemyCombatTickContext {
  const enemy = mockEnemyInstance({
    behavior: behavior as never,
    defId: "grunt",
  });
  delete (enemy as unknown as Record<string, unknown>)[kit];
  // The fallback runs the melee step, so the instance needs melee tuning.
  enemy.combatTuning = mockEnemyInstance({
    behavior: "meleeChaser",
    defId: "grunt",
  }).combatTuning;
  return {
    scene: asScene(fakeScene()),
    enemy,
    target: { kind: "wall", x: 200, y: 200, radius: 10 } as never,
    delta: 16,
    playerX: 0,
    playerY: 0,
    playerRadius: 10,
    onWallHit: vi.fn(),
    nextProjectileId: (prefix: string) => prefix,
    addProjectile: vi.fn(),
  };
}

describe("enemyCombatModules kit fallbacks", () => {
  it.each([
    ["arrowRainArcher", "arrowRain"],
    ["javelineer", "javelineer"],
    ["stationaryRanged", "stationaryRanged"],
    ["rangedHybrid", "rangedHybrid"],
    ["lobber", "lobber"],
  ] as const)("falls back to melee for %s without its kit", (behavior, kit) => {
    const c = ctx(behavior, kit);
    expect(
      (c.enemy as unknown as Record<string, unknown>)[kit],
    ).toBeUndefined();
    expect(() => enemyCombatTick(behavior)(c)).not.toThrow();
    expect(c.addProjectile).not.toHaveBeenCalled();
  });
});
