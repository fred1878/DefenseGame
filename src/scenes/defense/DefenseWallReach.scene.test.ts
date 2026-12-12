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
import { defenseGateSpan, northWallAttackY } from "../../config/defense";
import { playerTuning } from "../../config/player";
import { worldUnit } from "../../config/worldScale";
import {
  enemyCollisionBodyRadius,
  heroWallStopY,
  northWallBodyMinY,
} from "../../entities/entityPhysics";
import type { EnemyInstance } from "../../entities/Enemy";

/**
 * The hero stops at the band's foot, so its circle sits south of the line the
 * wall crowd uses. Both attacks must still land on a body squeezed against the
 * face while the wall is broken (HP pinned to 1: the band draws its broken look
 * and the night stays open).
 */
describe("player reach at the broken wall (real Phaser)", () => {
  let boot: TownBoot;
  let defense: DefenseScene;
  let e2e: DefenseSceneE2eHost;

  beforeAll(async () => {
    window.history.replaceState({}, "", "/?e2e=1&map=night-plaza");
    registerDefenseSceneE2eHostFactory(createDefenseSceneE2eHost);
    seedMathRandom(13);
    boot = await bootToTown();
    defense = await startNightFromTown(boot.h, boot.town);
    e2e = defense.e2e as DefenseSceneE2eHost;
    defense.registry.set("e2eGodMode", true);
    // Wall pinned at 1 HP: the night stays open, the band reads broken (the
    // look follows `wallHp / wallHpStart`, so keep the start value high).
    e2e.setWallHp(1);
    defense.run.wallHpStart = 1_000_000;
    defense.run.spawnPlanComplete = false;
    defense.run.autoAttackEnabled = false;
    boot.h.step(2);
  }, 120_000);

  afterAll(async () => {
    await boot?.teardown();
    registerDefenseSceneE2eHostFactory(null);
  });

  it("draws the wall broken while the night goes on", () => {
    expect(defense.run.wallHp).toBeGreaterThan(0);
    expect(defense.run.wallBand?.look).toBe("critical");
  });

  /**
   * Hero clamped at the foot under the gate, one body pinned against the face
   * beside it, clear of the hero's own circle. Returns the body plus the gap the
   * hero has to cover with an attack.
   */
  const stage = (
    defId: string,
  ): { enemy: EnemyInstance; pin: () => void; gapWu: number } => {
    const reg = defense.registry;
    const gate = defenseGateSpan(reg);
    const face = northWallAttackY(reg);
    e2e.killAllEnemies();
    boot.h.step(2);

    // Drop the hero north of the wall: the clamp puts it back at the foot on
    // the next tick.
    e2e.setPlayerPosition(gate.centerX, face - worldUnit(20, reg));
    boot.h.step(3);
    const hero = defense.run.player.sprite;

    const radiusWu = enemyCollisionBodyRadius(defId);
    const enemyY = northWallBodyMinY(worldUnit(radiusWu, reg), reg);
    const offsetWu = playerTuning().bodyRadiusWu + radiusWu + 6;
    const enemyX = gate.centerX + worldUnit(offsetWu, reg);

    const before = new Set(defense.run.enemies.map((e) => e.id));
    defense.spawnEnemyAt(enemyX, enemyY, undefined, defId, 100_000);
    const enemy = defense.run.enemies.find((e) => !before.has(e.id));
    if (!enemy) throw new Error(`${defId} spawn failed`);

    // Hold the body on the wall face: pathing would walk it elsewhere.
    const pin = () => {
      enemy.sprite.setPosition(enemyX, enemyY);
      enemy.sprite.setVelocity(0, 0);
    };
    pin();
    boot.h.step(1);
    pin();

    return {
      enemy,
      pin,
      gapWu: Math.hypot(enemyX - hero.x, enemyY - hero.y) / worldUnit(1, reg),
    };
  };

  // The widest body (radius 38) reaches further north than any other kit.
  it.each([["grunt"], ["slow_siege"], ["bruiser_t5"]])(
    "%s at the wall takes a melee hit and a ranged hit",
    (defId) => {
      const { enemy, pin, gapWu } = stage(defId);
      const player = defense.run.player;
      const face = northWallAttackY(defense.registry);
      const heroStop = heroWallStopY(defense.registry);
      const heroY = player.sprite.y;
      expect(heroY).toBeCloseTo(heroStop, 1);
      expect(heroY).toBeGreaterThan(face);

      expect(gapWu).toBeLessThan(playerTuning().meleeStrikeRangeWu);
      // Let the previous swing finish: a new one only starts when the hero can.
      const waitReady = () => {
        for (let i = 0; i < 120 && !player.canAttack(); i++) boot.h.step(1);
        expect(player.canAttack()).toBe(true);
      };

      // Melee: the swing arc starts on the face and reaches the body.
      waitReady();
      const meleeHp = enemy.damageable.hp;
      player.setAttackMode("melee");
      player.faceToward(enemy.sprite.x, enemy.sprite.y);
      player.tryStartAttack();
      for (let i = 0; i < 40 && enemy.damageable.hp === meleeHp; i++) {
        pin();
        boot.h.step(1);
      }
      expect(enemy.damageable.hp).toBeLessThan(meleeHp);

      // Ranged: the shot crosses the same gap and lands.
      waitReady();
      pin();
      const rangedHp = enemy.damageable.hp;
      player.setAttackMode("ranged");
      player.faceToward(enemy.sprite.x, enemy.sprite.y);
      player.tryStartAttack();
      for (let i = 0; i < 90 && enemy.damageable.hp === rangedHp; i++) {
        pin();
        boot.h.step(1);
      }
      expect(enemy.damageable.hp).toBeLessThan(rangedHp);
    },
  );
});
