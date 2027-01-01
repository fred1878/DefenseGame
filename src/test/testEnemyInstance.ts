import { BAR_RED } from "../ui/hud/darkAgesBar";
import { vi } from "vitest";
import { createEnemyNav } from "../ai/brainShared";
import {
  type ResolvedEnemyCombat,
  resolveEnemyCombat,
} from "../core/enemyTuning";
import { shippedEnemyCombatForBehavior } from "./shippedEnemyCombat";
import type { EnemyInstance } from "../entities/Enemy";
import { createEnemyCombat } from "../entities/EnemyCombat";

/** Chainable Graphics stand-in: FX code draws, tests never read the art. */
function stubGraphics(): Record<string, (...args: unknown[]) => unknown> {
  const gfx: Record<string, (...args: unknown[]) => unknown> = {};
  for (const method of [
    "clear",
    "fillStyle",
    "fillCircle",
    "lineStyle",
    "strokeCircle",
    "lineBetween",
    "fillPoints",
    "setDepth",
    "destroy",
  ]) {
    gfx[method] = () => gfx;
  }
  return gfx;
}

/**
 * Kits ship crit chances and the roll is `Math.random`, so an enemy built from
 * the shipped row would crit at random and make damage and digest assertions
 * flaky. Mocked enemies do not crit; a test that wants a crit passes its own
 * `combatTuning` (see the enemy-crit cases in `DamageSystem.test.ts`).
 */
function withoutEnemyCrits(combat: ResolvedEnemyCombat): ResolvedEnemyCombat {
  return {
    ...combat,
    ...(combat.melee
      ? { melee: { ...combat.melee, critChancePct: 0, critDamagePct: 0 } }
      : {}),
    ...(combat.charger
      ? { charger: { ...combat.charger, critChancePct: 0, critDamagePct: 0 } }
      : {}),
    ...(combat.arrowRain
      ? {
          arrowRain: {
            ...combat.arrowRain,
            critChancePct: 0,
            critDamagePct: 0,
          },
        }
      : {}),
    ...(combat.javelineer
      ? {
          javelineer: {
            ...combat.javelineer,
            critChancePct: 0,
            critDamagePct: 0,
          },
        }
      : {}),
    ...(combat.stationaryRanged
      ? {
          stationaryRanged: {
            ...combat.stationaryRanged,
            critChancePct: 0,
            critDamagePct: 0,
          },
        }
      : {}),
    ...(combat.lobber
      ? { lobber: { ...combat.lobber, critChancePct: 0, critDamagePct: 0 } }
      : {}),
  };
}

export function mockEnemyInstance(
  partial: Partial<EnemyInstance> & Pick<EnemyInstance, "behavior">,
): EnemyInstance {
  const defId = partial.defId ?? "grunt";
  const behavior = partial.behavior;
  const combatTuning =
    partial.combatTuning ??
    withoutEnemyCrits(
      resolveEnemyCombat(
        behavior,
        shippedEnemyCombatForBehavior(behavior, defId),
        defId,
      ),
    );
  return {
    id: "e",
    speedWu: 60,
    damage: 8,
    damageType: "impact",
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
      lastColors: BAR_RED,
      lastHpLabel: "",
    },
    sprite: {
      x: 0,
      y: 0,
      setVelocity: vi.fn(),
      scene: {
        add: {
          graphics: vi.fn(() =>
            Object.assign(stubGraphics(), {
              scene: { registry: { get: () => undefined } },
            }),
          ),
        },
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
    auraSpeedMul: 1,
    terrainSlowPct: 0,
    elite: false,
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
      shieldBlockCooldownMs: 0,
      blinkWindupMs: 0,
      blinkCooldownMs: 0,
      healCooldownMs: 0,
    },
    ...partial,
    defId,
    combatTuning,
  };
}
