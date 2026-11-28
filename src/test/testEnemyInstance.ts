import { vi } from "vitest";
import { createEnemyNav } from "../ai/brainShared";
import { resolveEnemyCombat } from "../core/enemyTuning";
import { shippedEnemyCombatForBehavior } from "./shippedEnemyCombat";
import type { EnemyInstance } from "../entities/Enemy";
import { createEnemyCombat } from "../entities/EnemyCombat";

export function mockEnemyInstance(
  partial: Partial<EnemyInstance> & Pick<EnemyInstance, "behavior">,
): EnemyInstance {
  const defId = partial.defId ?? "grunt";
  const behavior = partial.behavior;
  const combatTuning =
    partial.combatTuning ??
    resolveEnemyCombat(
      behavior,
      shippedEnemyCombatForBehavior(behavior, defId),
      defId,
    );
  return {
    id: "e",
    speedWu: 60,
    damage: 8,
    weight: 100,
    textureKey: "enemy_grunt",
    cardinalFacing: "s",
    displayName: "Grunt",
    nameplate: {
      container: {} as EnemyInstance["nameplate"]["container"],
      nameText: {} as EnemyInstance["nameplate"]["nameText"],
      hpText: {} as EnemyInstance["nameplate"]["hpText"],
      barGfx: {} as EnemyInstance["nameplate"]["barGfx"],
      barW: 52,
      barH: 4,
      barY: 3,
      dying: false,
      lastRatio: -1,
      lastHpLabel: "",
    },
    sprite: {
      x: 0,
      y: 0,
      setVelocity: vi.fn(),
      scene: {
        add: { graphics: vi.fn() },
        registry: { get: () => undefined },
      },
    } as unknown as EnemyInstance["sprite"],
    damageable: {
      id: "e",
      hp: 20,
      maxHp: 20,
      alive: true,
      team: "enemy",
    },
    combat: createEnemyCombat(),
    nav: createEnemyNav(),
    statusSpeedMul: 1,
    knockbackVx: 0,
    knockbackVy: 0,
    behaviorExtra: {
      strafeSign: 1,
      strafeFlipMs: 0,
      chargeWindupMs: 0,
      chargeActiveMs: 0,
      chargeCooldownMs: 0,
      chargeAimX: 0,
      chargeAimY: 0,
      chargeDashDirX: 0,
      chargeDashDirY: 0,
      chargeHitThisDash: false,
      wardPostGraceMs: 0,
      wardPostSnapPlayerX: 0,
      wardPostSnapPlayerY: 0,
      wardPostSnapAllyX: 0,
      wardPostSnapAllyY: 0,
      wardPostAnchorGoalX: 0,
      wardPostAnchorGoalY: 0,
      wardPostWasInHoldRadius: false,
      wardPostHolding: false,
    },
    ...partial,
    defId,
    combatTuning,
  };
}
