import { describe, expect, it } from "vitest";
import { setAdventureActorScale } from "../../config/worldScale";
import { resolveEnemyCombat } from "../../core/enemyTuning";
import { shippedEnemyCombat } from "../../test/shippedEnemyCombat";
import {
  testArrowRainCombat,
  testHybridCombat,
  testJavelineerCombat,
  testLobberCombat,
  testMeleeCombat,
  testStationaryRangedCombat,
} from "../../test/fixtures/inlineCombat";
import { asScene, fakeScene } from "../../test/fakeScene";
import { mockEnemyInstance } from "../../test/testEnemyInstance";
import type { EnemyInstance } from "../Enemy";
import type { EnemyAttackTarget } from "../EnemyCombat";
import { updateArrowRainCombat } from "./arrowRainCombat";
import { updateJavelineerCombat } from "./javelineerCombat";
import { updateLobberCombat } from "./lobberCombat";
import { updateRangedHybridCombat } from "./rangedHybridCombat";
import { updateStationaryRangedCombat } from "./stationaryRangedCombat";
import { updateStructureCast } from "./structureCast";
import {
  createArrowRainCombatState,
  createJavelineerCombatState,
  createLobberCombatState,
  createRangedHybridCombatState,
  createStationaryRangedCombatState,
  createStructureCastState,
} from "./types";

/** Give the mock enemy a real registry so the adventure actor scale applies. */
function scaled(enemy: EnemyInstance, scale: number): EnemyInstance {
  const scene = asScene(fakeScene());
  setAdventureActorScale(scene.registry, scale);
  (enemy.sprite as unknown as { scene: unknown }).scene = scene;
  return enemy;
}

const player = (x: number) =>
  ({
    kind: "player",
    x,
    y: 0,
    radius: 14,
    damageable: { id: "p", hp: 100, maxHp: 100, alive: true, team: "player" },
  }) as never as EnemyAttackTarget;

describe("enemy ranged engagement distances follow the adventure actor scale", () => {
  // Inline kits: trigger 200, preferred band floor 150 (javelineer 80..200).
  const stationary = {
    ...testStationaryRangedCombat,
    preferredRangeWu: 170,
    kiteBandSlackWu: 20,
    attackTriggerRangeWu: 200,
  };
  const lobber = {
    ...testLobberCombat,
    preferredRangeWu: 170,
    kiteBandSlackWu: 20,
    attackTriggerRangeWu: 200,
  };
  const arrowRain = {
    ...testArrowRainCombat,
    preferredRangeWu: 170,
    kiteBandSlackWu: 20,
    attackTriggerRangeWu: 200,
  };
  const javelineer = {
    ...testJavelineerCombat,
    minRangeWu: 80,
    maxRangeWu: 200,
  };

  it.each([
    // scale, distance, starts windup
    [1, 190, true],
    [1, 140, false],
    [0.5, 190, false],
    [0.5, 95, true],
    [0.5, 70, false],
  ])("stationary ranged at scale %s, %s px away", (scale, dist, fires) => {
    const enemy = scaled(
      mockEnemyInstance({ behavior: "stationaryRanged" }),
      scale,
    );
    enemy.combatTuning = {
      ...enemy.combatTuning,
      stationaryRanged: stationary,
    };
    enemy.stationaryRanged = createStationaryRangedCombatState();
    updateStationaryRangedCombat(
      enemy,
      player(dist),
      enemy.stationaryRanged,
      16,
    );
    expect(enemy.combat.phase === "windup").toBe(fires);
  });

  it.each([
    [1, 190, true],
    [0.5, 190, false],
    [0.5, 95, true],
    [0.5, 70, false],
  ])("lobber at scale %s, %s px away", (scale, dist, fires) => {
    const enemy = scaled(mockEnemyInstance({ behavior: "lobber" }), scale);
    enemy.combatTuning = { ...enemy.combatTuning, lobber };
    enemy.lobber = createLobberCombatState();
    updateLobberCombat(enemy, player(dist), enemy.lobber, 16);
    expect(enemy.combat.phase === "windup").toBe(fires);
  });

  it.each([
    [1, 190, true],
    [0.5, 190, false],
    [0.5, 95, true],
    [0.5, 70, false],
  ])("arrow rain at scale %s, %s px away", (scale, dist, fires) => {
    const enemy = scaled(
      mockEnemyInstance({ behavior: "arrowRainArcher" }),
      scale,
    );
    enemy.combatTuning = { ...enemy.combatTuning, arrowRain };
    enemy.arrowRain = createArrowRainCombatState();
    updateArrowRainCombat(enemy, player(dist), enemy.arrowRain, 16);
    expect(enemy.combat.phase === "windup").toBe(fires);
  });

  it.each([
    [1, 190, true],
    [1, 60, false],
    [0.5, 190, false],
    [0.5, 95, true],
    [0.5, 30, false],
  ])("javelineer at scale %s, %s px away", (scale, dist, fires) => {
    const enemy = scaled(mockEnemyInstance({ behavior: "javelineer" }), scale);
    enemy.combatTuning = { ...enemy.combatTuning, javelineer };
    enemy.javelineer = createJavelineerCombatState();
    updateJavelineerCombat(enemy, player(dist), enemy.javelineer, 16);
    expect(enemy.combat.phase === "windup").toBe(fires);
  });

  it.each([
    [1, 190, true],
    [0.5, 190, false],
    [0.5, 95, true],
  ])("structure caster at scale %s, %s px away", (scale, dist, fires) => {
    const base = resolveEnemyCombat(
      "caster",
      shippedEnemyCombat("caster"),
      "caster",
    );
    const enemy = scaled(
      mockEnemyInstance({ behavior: "caster", combatTuning: base }),
      scale,
    );
    const kit = {
      ...base.caster!,
      preferredRangeWu: 170,
      kiteBandSlackWu: 20,
      attackTriggerRangeWu: 200,
    };
    const extra = createStructureCastState();
    updateStructureCast({
      enemy,
      target: player(dist),
      extra,
      deltaMs: 16,
      kit,
      palette: {} as never,
      aim: () => null,
    });
    expect(enemy.combat.phase === "windup").toBe(fires);
  });

  it.each([
    // At half scale a hybrid 60 px away is outside the 50 px melee trigger.
    [1, 60, "melee"],
    [0.5, 60, "ranged"],
    [0.5, 20, "melee"],
  ])("hybrid at scale %s, %s px away picks %s", (scale, dist, mode) => {
    const enemy = scaled(
      mockEnemyInstance({ behavior: "rangedHybrid" }),
      scale,
    );
    enemy.combatTuning = {
      ...enemy.combatTuning,
      hybrid: { ...testHybridCombat, closeMeleeRadiusWu: 90 },
      melee: { ...testMeleeCombat, triggerRangeWu: 100 } as never,
      stationaryRanged: stationary,
    };
    const extra = createRangedHybridCombatState();
    enemy.stationaryRanged = extra;
    updateRangedHybridCombat(enemy, player(dist), extra, 16);
    expect(extra.mode).toBe(mode);
  });
});
