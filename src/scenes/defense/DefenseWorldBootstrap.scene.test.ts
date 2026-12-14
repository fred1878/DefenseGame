import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { castTally, resetCombatTally } from "../../e2e/combatTally";
import {
  enemyTally,
  recordEnemySpawned,
  resetEnemyTally,
} from "../../e2e/enemyTally";
import {
  bootToTown,
  seedMathRandom,
  type TownBoot,
} from "../../test/scene/townBoot";
import { startNightFromTown } from "../../test/scene/sceneFlow";
import type { DefenseScene } from "../DefenseScene";
import { createDefenseSceneE2eHost } from "./DefenseSceneE2EHost";
import { registerDefenseSceneE2eHostFactory } from "./defenseSceneE2eHook";

/**
 * Aegis blocks cost no HP, so the player's damage path never runs for them.
 * With e2e on, the block itself has to reach the tally or a fight report reads
 * as if nothing ever hit the hero.
 */
describe("DefenseWorldBootstrap blocked hits (real Phaser)", () => {
  let boot: TownBoot;
  let defense: DefenseScene;

  beforeAll(async () => {
    registerDefenseSceneE2eHostFactory(createDefenseSceneE2eHost);
    seedMathRandom(31);
    boot = await bootToTown();
    defense = await startNightFromTown(boot.h, boot.town);
  });

  afterAll(async () => {
    await boot?.teardown();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("records an aegis block in the e2e tally, not as damage taken", () => {
    vi.stubEnv("VITE_E2E", "true");
    const player = defense.run.player.damageable;
    expect(player.onBlocked).toBeTypeOf("function");

    resetCombatTally();
    player.onBlocked?.("impact");

    expect(castTally().taken).toEqual({ damage: 0, hits: 0, blocked: 1 });
  });

  it("records a heal in the e2e tally", () => {
    vi.stubEnv("VITE_E2E", "true");
    const player = defense.run.player.damageable;
    resetCombatTally();
    player.onHealed?.(7);
    expect(castTally().healed).toBe(7);
  });

  it("attributes a player hit to the enemy that dealt it", () => {
    vi.stubEnv("VITE_E2E", "true");
    const player = defense.run.player.damageable;
    resetEnemyTally();
    recordEnemySpawned("grunt", "e1");
    player.onDamaged?.(5, { type: "impact", sourceEnemyId: "e1" } as never);
    expect(enemyTally().grunt?.playerDamage).toBe(5);
  });

  it("leaves the tally alone outside e2e", () => {
    const player = defense.run.player.damageable;
    resetCombatTally();
    player.onBlocked?.("impact");
    expect(castTally().taken.blocked).toBe(0);
  });
});
