import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { EnemyInstance } from "../../entities/Enemy";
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
import {
  defenseGateSpan,
  defenseHalfWidth,
  defenseWallBandLayout,
  northWallAttackY,
} from "../../config/defense";
import { worldUnit } from "../../config/worldScale";
import { wallBandPieces } from "../../test/scene/wallBandPieces";

/**
 * The night plaza plays by its own rules: waves walk in from the side roads, the
 * hero starts at the gate, and only hits on the gate span take wall HP. Plays a
 * real night with the campaign wave on so the scene's own spawner is the one
 * under test.
 */
describe("night plaza gameplay (real Phaser)", () => {
  let boot: TownBoot;
  let defense: DefenseScene;
  let e2e: DefenseSceneE2eHost;

  beforeAll(async () => {
    window.history.replaceState(
      {},
      "",
      "/?e2e=1&map=night-plaza&campaignWaves=1",
    );
    registerDefenseSceneE2eHostFactory(createDefenseSceneE2eHost);
    seedMathRandom(7);
    boot = await bootToTown();
    defense = await startNightFromTown(boot.h, boot.town);
    e2e = defense.e2e as DefenseSceneE2eHost;
    // The gate start puts the hero where the fight is: keep it alive.
    defense.registry.set("e2eGodMode", true);
  }, 120_000);

  afterAll(async () => {
    await boot?.teardown();
    registerDefenseSceneE2eHostFactory(null);
  });

  it("keeps the north wall behind the bodies", () => {
    const pieces = wallBandPieces(defense);
    expect(pieces.length).toBeGreaterThan(0);
    // The field lies south of a north wall: the bodies stand in front of it.
    const heroDepth = defense.run.player.sprite.depth;
    for (const piece of pieces) expect(piece.depth).toBeLessThan(heroDepth);
  });

  it("starts the hero beside the gate", () => {
    const p = e2e.playerPosition();
    const gate = defenseGateSpan(defense.registry);
    const band = defenseWallBandLayout(defense.registry);
    const wallFoot = band.topY + band.tileSize;

    // Inside the gate span, not at the shared centre start.
    expect(p.x).toBeGreaterThan(gate.leftX);
    expect(p.x).toBeLessThan(gate.rightX);
    expect(Math.abs(p.x - gate.centerX)).toBeLessThan(2);
    // Just south of the wall foot, at the north end of the field.
    expect(p.y).toBeGreaterThan(wallFoot);
    expect(p.y - wallFoot).toBeLessThan(worldUnit(60, defense.registry));
    expect(p.y).toBeLessThan(0);
  });

  it("walks side waves in from outside the field", () => {
    const halfW = defenseHalfWidth(defense.registry);
    let body: EnemyInstance | null = null;
    for (let i = 0; i < 900 && !body; i++) {
      boot.h.step(1);
      body = defense.run.enemies.find((e) => e.damageable.alive) ?? null;
    }
    if (!body) throw new Error("no wave enemy spawned");

    // On the first frame it exists, it is past the edge the camera stops at.
    expect(Math.abs(body.sprite.x)).toBeGreaterThan(halfW);

    // The same body walks onto the field from that side.
    let entered = false;
    for (let i = 0; i < 600 && !entered; i++) {
      boot.h.step(1);
      entered = body.damageable.alive && Math.abs(body.sprite.x) < halfW;
    }
    expect(entered).toBe(true);
  });

  it("takes wall damage at the gate but not beside it", () => {
    const gate = defenseGateSpan(defense.registry);
    const halfW = defenseHalfWidth(defense.registry);
    const attackY = northWallAttackY(defense.registry);

    /** Field clear of waves, hero out of reach of the wall. */
    const quietField = (): void => {
      defense.run.wallHp = 1_000_000;
      e2e.killAllEnemies();
      e2e.setPlayerPosition(0, 300);
      boot.h.step(2);
    };

    /**
     * Stand one grunt on the wall attack plane at `x` and count the swings that
     * connect. The body is put back each frame: outside the gate span the
     * movement rules walk it toward the gate, which is not what this measures.
     */
    const swingsOnWallAt = (x: number): { swings: number; hpDrop: number } => {
      const before = defense.run.wallHp;
      const ids = new Set(defense.run.enemies.map((e) => e.id));
      defense.spawnEnemyAt(x, attackY, undefined, "grunt", 100_000);
      const body = defense.run.enemies.find((e) => !ids.has(e.id));
      if (!body) throw new Error("grunt spawn failed");
      let swings = 0;
      let was = false;
      for (let i = 0; i < 90; i++) {
        boot.h.step(1);
        if (body.combat.hitThisSwing && !was) swings++;
        was = body.combat.hitThisSwing;
        body.sprite.setPosition(x, attackY);
      }
      return { swings, hpDrop: before - defense.run.wallHp };
    };

    quietField();
    // On the wall, beside the gate.
    const beside = gate.rightX + worldUnit(90, defense.registry);
    expect(beside).toBeLessThan(halfW);
    const outside = swingsOnWallAt(beside);
    // A body beside the gate does not swing at stone: it walks to the gate.
    expect(outside.swings).toBe(0);
    expect(outside.hpDrop).toBe(0);

    quietField();
    const inside = swingsOnWallAt(gate.centerX);
    expect(inside.swings).toBeGreaterThan(0);
    // The same swing under the gate does take wall HP.
    expect(inside.hpDrop).toBeGreaterThan(0);
  });
});
