import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { DefenseScene } from "../DefenseScene";
import {
  createDefenseSceneE2eHost,
  type DefenseSceneE2eHost,
} from "./DefenseSceneE2EHost";
import { registerDefenseSceneE2eHostFactory } from "./defenseSceneE2eHook";
import {
  bootToTown,
  seedMathRandom,
  type TownBoot,
} from "../../test/scene/townBoot";
import { startNightFromTown } from "../../test/scene/sceneFlow";
import { defenseGateSpan, northWallApproachY } from "../../config/defense";
import { worldUnit } from "../../config/worldScale";

/**
 * Two bodies of the same kit walk to the same gate column. The wall goal must
 * send the second one to a free spot, so the pair ends on two spots instead of
 * one queue. This runs the real scene tick, so it fails if any wall-approaching
 * behaviour stops passing its peer list to the wall goal.
 */
describe("gate standing spots (real Phaser)", () => {
  let boot: TownBoot;
  let defense: DefenseScene;
  let e2e: DefenseSceneE2eHost;

  beforeAll(async () => {
    window.history.replaceState({}, "", "/?e2e=1&map=night-plaza");
    registerDefenseSceneE2eHostFactory(createDefenseSceneE2eHost);
    seedMathRandom(11);
    boot = await bootToTown();
    defense = await startNightFromTown(boot.h, boot.town);
    e2e = defense.e2e as DefenseSceneE2eHost;
    // The hero stays out of aggro range; the pair must pick the wall, not him.
    defense.registry.set("e2eGodMode", true);
  }, 120_000);

  afterAll(async () => {
    await boot?.teardown();
    registerDefenseSceneE2eHostFactory(null);
  });

  /**
   * One body holds the gate column; a second one starts right behind it. The
   * second must walk to a free spot, not push into the first one's back.
   */
  const pairSpots = (
    defId: string,
  ): {
    slotX: number | undefined;
    spots: { x: number; y: number; alive: boolean }[];
  } => {
    e2e.killAllEnemies();
    // A tall wall keeps the night alive while the pair works the gate.
    defense.run.wallHp = 1_000_000;
    e2e.setPlayerPosition(0, 520);
    boot.h.step(2);

    const approach = northWallApproachY(defense.registry);
    const before = new Set(defense.run.enemies.map((e) => e.id));
    defense.spawnEnemyAt(0, approach + 10, undefined, defId, 100_000);
    defense.spawnEnemyAt(0, approach + 70, undefined, defId, 100_000);
    const pair = defense.run.enemies.filter((e) => !before.has(e.id));
    expect(pair).toHaveLength(2);
    const follower = pair.reduce((a, b) => (a.sprite.y > b.sprite.y ? a : b));

    // Read the spot the follower picks while it is still walking in.
    boot.h.step(60 * 0.4);
    const slotX = follower.nav.wallSlotX;

    boot.h.step(60 * 2.1);
    return {
      slotX,
      spots: pair.map((e) => ({
        x: e.sprite.x,
        y: e.sprite.y,
        alive: e.damageable.alive,
      })),
    };
  };

  it.each([
    ["melee chaser", "grunt"],
    ["wall siege", "slow_siege"],
    ["charger", "charger"],
    ["ward", "ward"],
    ["ranged kite", "caster"],
  ])("%s pair takes two gate spots", (_name, defId) => {
    const { slotX, spots } = pairSpots(defId);
    const gate = defenseGateSpan(defense.registry);
    const minGap = worldUnit(30, defense.registry);

    // The follower saw the taken column and picked a spot of its own.
    expect(slotX).toBeDefined();
    expect(Math.abs(slotX!)).toBeGreaterThanOrEqual(minGap);

    expect(spots.every((s) => s.alive)).toBe(true);
    // Both stay at the gate, not on the road behind it.
    for (const spot of spots) {
      expect(Math.abs(spot.x)).toBeLessThanOrEqual(gate.rightX + minGap);
    }
    expect(Math.abs(spots[0]!.x - spots[1]!.x)).toBeGreaterThanOrEqual(minGap);
  });
});
