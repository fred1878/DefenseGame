import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type Phaser from "phaser";
import type { DefenseScene } from "../DefenseScene";
import { createDefenseSceneE2eHost } from "./DefenseSceneE2EHost";
import type { DefenseSceneE2eHost } from "./DefenseSceneE2EHost";
import { registerDefenseSceneE2eHostFactory } from "./defenseSceneE2eHook";
import type { SaveGame } from "../../core/save/saveTypes";
import {
  seedMathRandom,
  bootToTown,
  type TownBoot,
} from "../../test/scene/townBoot";
import { waitForDefense, tapTown } from "../../test/scene/sceneFlow";
import { structureWorldRect } from "../../structures/structureRuntime";
import { getStructuresConfig } from "../../structures/structuresConfig";
import { palisadeMaxHp } from "../../test/structuresFixture";
import { applyDefenseMapFixture } from "../../test/defenseMapFixture";
import { getDataStore } from "../../core/registryKeys";
import { isTownReachableReady } from "../loading/GameAssetLoader";
import { playerHasSight } from "./DefenseEnemyTargets";

/** One palisade block at tile (4, 13), centre (0, 160), over x -32..32, y 128..192. */
function onePalisadeSave(base: SaveGame): SaveGame {
  return {
    ...base,
    defense: {
      structures: [
        {
          uid: "p1",
          typeId: "palisade" as const,
          tileX: 4,
          tileY: 13,
          level: 1,
          hp: palisadeMaxHp(),
        },
      ],
      layouts: [],
    },
  };
}

describe("DefenseScene ground aim and blast cover (real Phaser)", () => {
  let boot: TownBoot;
  let defense: DefenseScene;
  let e2e: DefenseSceneE2eHost;

  const h = () => boot.h;

  const pointerAt = (worldX: number, worldY: number, id: number) => {
    const screen = e2e.worldPointToScreen(worldX, worldY);
    return {
      screen,
      down: {
        id,
        x: screen.x,
        y: screen.y,
        isDown: true,
      } as unknown as Phaser.Input.Pointer,
      up: {
        id,
        x: screen.x,
        y: screen.y,
        isDown: false,
      } as unknown as Phaser.Input.Pointer,
    };
  };

  /** Manually arm and confirm a meteor at a world point. */
  const castMeteorAt = (worldX: number, worldY: number, id: number) => {
    const { down, up } = pointerAt(worldX, worldY, id);
    defense.run.spellCaster.resetCooldowns();
    defense.onGroundCastArm("meteor", down);
    return defense.groundAimCtl.confirm(up);
  };

  const pin = (
    enemy: DefenseScene["run"]["enemies"][number],
    x: number,
    y: number,
  ) => {
    enemy.sprite.setPosition(x, y);
    enemy.sprite.setVelocity(0, 0);
  };

  const spawnPinned = (x: number, y: number) => {
    defense.spawnEnemyAt(x, y, undefined, "grunt", 500_000);
    const enemy = defense.run.enemies[defense.run.enemies.length - 1]!;
    pin(enemy, x, y);
    return enemy;
  };

  beforeAll(async () => {
    registerDefenseSceneE2eHostFactory(createDefenseSceneE2eHost);
    seedMathRandom(3);
    boot = await bootToTown({ save: onePalisadeSave });
    await boot.h.stepUntil(
      () => isTownReachableReady(boot.h.game, getDataStore(boot.town.registry)),
      { maxFrames: 3000 },
    );
    // One neutral rock slab at tile (4, 8), centre (0, -160), plus the
    // palisade at (4, 13). Rock cover cells are x -48..48, y -208..-144.
    applyDefenseMapFixture({
      obstacles: [{ tileX: 4, tileY: 8, textureKey: "obstacle_wide_slab" }],
    });
    tapTown(boot.h, boot.town, "start-night");
    defense = await waitForDefense(boot.h);
    e2e = defense.e2e as DefenseSceneE2eHost;
    defense.registry.set("e2eGodMode", true);
    defense.run.wallHp = 1_000_000;
    defense.run.spawnPlanComplete = false;
    defense.run.autoAttackEnabled = false;
  });

  afterAll(async () => {
    await boot?.teardown();
    registerDefenseSceneE2eHostFactory(null);
  });

  it("clamps a manual ground aim dragged behind the palisade to the player side", () => {
    e2e.killAllEnemies();
    h().step(2);
    e2e.setPlayerPosition(0, 18);
    h().step(2);
    const p = e2e.playerPosition();
    const rect = structureWorldRect(getStructuresConfig(), "palisade", 4, 13);
    const wallTop = rect.y - rect.h / 2;

    castMeteorAt(rect.x, rect.y + 80, 1);

    const placed = defense.run.groundAim!;
    expect(placed.y).toBeGreaterThan(p.y);
    expect(placed.y).toBeLessThanOrEqual(wallTop);
    expect(
      playerHasSight(defense.getNavGrid(), p.x, p.y, placed.x, placed.y),
    ).toBe(true);
    expect(defense.run.spellChannelArea).toEqual(placed);
    h().step(90);
  });

  it("hits a hidden enemy when the blast center sees it, even if the player cannot", () => {
    e2e.killAllEnemies();
    h().step(2);
    e2e.setPlayerPosition(110, 95);
    h().step(2);
    const p = e2e.playerPosition();
    const grid = defense.getNavGrid();
    // Enemy south-west of the wall: hidden from the player.
    const ex = -50;
    const ey = 185;
    // Blast center north-west of the wall: in player sight and in enemy sight.
    const cx = -35;
    const cy = 95;
    const enemy = spawnPinned(ex, ey);
    h().step(1);
    expect(playerHasSight(grid, p.x, p.y, ex, ey)).toBe(false);
    expect(defense.run.targeting.canSeeEnemy(enemy)).toBe(false);
    expect(playerHasSight(grid, p.x, p.y, cx, cy)).toBe(true);
    expect(playerHasSight(grid, cx, cy, ex, ey)).toBe(true);
    const before = enemy.damageable.hp;

    castMeteorAt(cx, cy, 2);
    const area = defense.run.spellChannelArea!;
    expect(Math.hypot(area.x - cx, area.y - cy)).toBeLessThan(2);
    for (let i = 0; i < 90; i++) {
      pin(enemy, ex, ey);
      h().step(1);
    }

    expect(enemy.damageable.hp).toBeLessThan(before);
  });

  it("does not hit an enemy that the wall cuts off from the blast center", () => {
    e2e.killAllEnemies();
    h().step(2);
    e2e.setPlayerPosition(0, 18);
    h().step(2);
    const p = e2e.playerPosition();
    const grid = defense.getNavGrid();
    const ex = 0;
    const ey = 218;
    // Just north of the wall, in the player's sight; the wall hides the enemy.
    const cx = 0;
    const cy = 123;
    const enemy = spawnPinned(ex, ey);
    h().step(1);
    expect(playerHasSight(grid, p.x, p.y, ex, ey)).toBe(false);
    expect(playerHasSight(grid, p.x, p.y, cx, cy)).toBe(true);
    expect(playerHasSight(grid, cx, cy, ex, ey)).toBe(false);
    const before = enemy.damageable.hp;

    castMeteorAt(cx, cy, 3);
    expect(defense.run.spellCaster.isChanneling()).toBe(true);
    const area = defense.run.spellChannelArea!;
    expect(Math.hypot(area.x - cx, area.y - cy)).toBeLessThan(2);
    for (let i = 0; i < 90; i++) {
      pin(enemy, ex, ey);
      h().step(1);
    }

    expect(enemy.damageable.hp).toBe(before);
  });

  // Neutral map obstacles (rocks, trees) follow the same rules as structures.

  it("clamps a manual ground aim dragged behind a neutral rock", () => {
    e2e.killAllEnemies();
    h().step(2);
    e2e.setPlayerPosition(0, -370);
    h().step(2);
    const p = e2e.playerPosition();

    castMeteorAt(0, -60, 4);

    const placed = defense.run.groundAim!;
    expect(placed.y).toBeGreaterThan(p.y);
    // The rock's cover cells end at y = -208.
    expect(placed.y).toBeLessThanOrEqual(-207.5);
    expect(
      playerHasSight(defense.getNavGrid(), p.x, p.y, placed.x, placed.y),
    ).toBe(true);
    expect(defense.run.spellChannelArea).toEqual(placed);
    h().step(90);
  });

  it("hits a hidden enemy when the blast center sees it past a neutral rock", () => {
    e2e.killAllEnemies();
    h().step(2);
    e2e.setPlayerPosition(0, -370);
    h().step(2);
    const p = e2e.playerPosition();
    const grid = defense.getNavGrid();
    // Enemy south of the rock: hidden from the player.
    const ex = 0;
    const ey = -120;
    // Blast center west of the rock: in player sight and in enemy sight.
    const cx = -75;
    const cy = -150;
    const enemy = spawnPinned(ex, ey);
    h().step(1);
    expect(playerHasSight(grid, p.x, p.y, ex, ey)).toBe(false);
    expect(defense.run.targeting.canSeeEnemy(enemy)).toBe(false);
    expect(playerHasSight(grid, p.x, p.y, cx, cy)).toBe(true);
    expect(playerHasSight(grid, cx, cy, ex, ey)).toBe(true);
    const before = enemy.damageable.hp;

    castMeteorAt(cx, cy, 5);
    const area = defense.run.spellChannelArea!;
    expect(Math.hypot(area.x - cx, area.y - cy)).toBeLessThan(2);
    for (let i = 0; i < 90; i++) {
      pin(enemy, ex, ey);
      h().step(1);
    }

    expect(enemy.damageable.hp).toBeLessThan(before);
  });

  it("does not hit an enemy that a neutral rock cuts off from the blast center", () => {
    e2e.killAllEnemies();
    h().step(2);
    e2e.setPlayerPosition(0, -370);
    h().step(2);
    const p = e2e.playerPosition();
    const grid = defense.getNavGrid();
    // Enemy just south of the rock, hidden from the player.
    const ex = 0;
    const ey = -120;
    // Blast center north of the rock, in the player's sight.
    const cx = 0;
    const cy = -215;
    const enemy = spawnPinned(ex, ey);
    h().step(1);
    expect(playerHasSight(grid, p.x, p.y, ex, ey)).toBe(false);
    expect(playerHasSight(grid, p.x, p.y, cx, cy)).toBe(true);
    expect(playerHasSight(grid, cx, cy, ex, ey)).toBe(false);
    const before = enemy.damageable.hp;

    castMeteorAt(cx, cy, 6);
    expect(defense.run.spellCaster.isChanneling()).toBe(true);
    const area = defense.run.spellChannelArea!;
    expect(Math.hypot(area.x - cx, area.y - cy)).toBeLessThan(2);
    for (let i = 0; i < 90; i++) {
      pin(enemy, ex, ey);
      h().step(1);
    }

    expect(enemy.damageable.hp).toBe(before);
  });
});
