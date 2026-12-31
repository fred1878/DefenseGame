import { describe, expect, it } from "vitest";
import type { EnemyInstance } from "../../entities/Enemy";
import { enemyHitDelivery } from "./adventureCombatStage";

describe("enemyHitDelivery", () => {
  it("uses melee for melee kits and projectile for ranged-only kits", () => {
    const withMelee = {
      combatTuning: { melee: {} },
    } as unknown as Pick<EnemyInstance, "combatTuning">;
    const rangedOnly = {
      combatTuning: {},
    } as unknown as Pick<EnemyInstance, "combatTuning">;
    expect(enemyHitDelivery(withMelee)).toBe("melee");
    expect(enemyHitDelivery(rangedOnly)).toBe("projectile");
  });
});
