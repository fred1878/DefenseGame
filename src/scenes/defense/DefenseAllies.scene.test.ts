import { mkdirSync, writeFileSync } from "node:fs";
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
import { playerTuning } from "../../config/player";
import { worldUnit } from "../../config/worldScale";
import { emptyAbilities } from "../../talents/talentAbilities";
import { setTalentAbilities } from "../../talents/talentCombat";
import { WRAITH_LEASH_WU, ZOMBIE_LEASH_WU } from "./DefenseAllies";

/**
 * A zombie's aggro radius is measured from its own body: it chases a target
 * the hero has walked away from, and walks back to the player's ring only when
 * nothing is in reach.
 */
describe("DefenseAllies movement (real Phaser)", () => {
  let boot: TownBoot;
  let defense: DefenseScene;
  let e2e: DefenseSceneE2eHost;

  beforeAll(async () => {
    registerDefenseSceneE2eHostFactory(createDefenseSceneE2eHost);
    seedMathRandom(23);
    boot = await bootToTown();
    defense = await startNightFromTown(boot.h, boot.town);
    e2e = defense.e2e as DefenseSceneE2eHost;
  });

  afterAll(async () => {
    await boot?.teardown();
  });

  /** Invulnerable player, a wall that holds, no auto swings, no enemies. */
  const quietField = (): void => {
    defense.registry.set("e2eGodMode", true);
    const d = defense.run.player.damageable;
    d.hp = d.maxHp;
    defense.run.wallHp = 1_000_000;
    defense.run.spawnPlanComplete = false;
    defense.run.autoAttackEnabled = false;
    e2e.killAllEnemies();
    defense.run.allies.killAll();
    boot.h.step(2);
  };

  /** The scene registry's world-unit scale, fixed for the whole night. */
  const wu = (n: number): number => worldUnit(n, defense.registry);

  const playerGap = (x: number, y: number): number => {
    const p = defense.run.player.sprite;
    return Math.hypot(x - p.x, y - p.y);
  };

  it("chases a target past the player leash ring", () => {
    quietField();
    const p = defense.run.player.sprite;
    const zombie = defense.run.allies.summon("zombie", p.x + wu(40), p.y);
    defense.spawnEnemyAt(p.x + wu(280), p.y, undefined, "lobber", 100_000);
    boot.h.step(1);
    const lobber = defense.run.enemies.find((e) => e.behavior === "lobber");
    if (!lobber) throw new Error("lobber spawn failed");
    const gap = (): number =>
      Math.hypot(
        lobber.sprite.x - zombie.sprite.x,
        lobber.sprite.y - zombie.sprite.y,
      );
    const startGap = gap();

    boot.h.step(120);

    // It closed the distance even though the target sat outside the ring...
    expect(gap()).toBeLessThan(startGap - wu(10));
    // ...which means it left the ring, the old stand-still behaviour.
    expect(playerGap(zombie.sprite.x, zombie.sprite.y)).toBeGreaterThan(
      wu(ZOMBIE_LEASH_WU),
    );
  });

  it("walks back to the player's ring once nothing is in reach", () => {
    quietField();
    const p = defense.run.player.sprite;
    const zombie = defense.run.allies.summon("zombie", p.x + wu(200), p.y);

    boot.h.step(240);

    expect(playerGap(zombie.sprite.x, zombie.sprite.y)).toBeLessThanOrEqual(
      wu(ZOMBIE_LEASH_WU) + 1,
    );
  });

  it("adds and removes Undying's max HP with the living roster", () => {
    quietField();
    const body = defense.run.player.damageable;
    const before = body.maxHp;
    setTalentAbilities({
      ...emptyAbilities(),
      summonedMaxHp: { pctPerAlly: 5 },
    });
    const perAlly = playerTuning().maxHp * 0.05;
    const p = defense.run.player.sprite;

    const zombie = defense.run.allies.summon("zombie", p.x + wu(30), p.y);
    expect(body.maxHp).toBeCloseTo(before + perAlly);

    zombie.damageable.alive = false;
    boot.h.step(2);
    expect(body.maxHp).toBeCloseTo(before);

    defense.run.allies.summon("zombie", p.x + wu(30), p.y);
    expect(body.maxHp).toBeCloseTo(before + perAlly);

    // Night end clears the roster with no death procs; the bonus still goes.
    defense.run.allies.killAll();
    expect(body.maxHp).toBeCloseTo(before);
    setTalentAbilities(emptyAbilities());
  });

  it("draws HP bars and leash icons above risen allies", () => {
    quietField();
    const p = defense.run.player.sprite;
    const zombie = defense.run.allies.summon(
      "zombie",
      p.x + wu(36),
      p.y + wu(24),
    );
    const wraithIdle = defense.run.allies.summon(
      "wraith",
      p.x - wu(36),
      p.y + wu(24),
    );
    const wraithFar = WRAITH_LEASH_WU + 40;
    const wraithRecall = defense.run.allies.summon(
      "wraith",
      p.x + wu(wraithFar),
      p.y,
    );
    zombie.damageable.hp = Math.max(
      1,
      Math.floor(zombie.damageable.maxHp * 0.55),
    );
    defense.spawnEnemyAt(p.x, p.y - wu(70), undefined, "grunt", 500);
    expect(defense.run.allies.dispositionFor(zombie)).toBe("attacking");
    expect(defense.run.allies.dispositionFor(wraithIdle)).toBe("idle_follow");
    expect(defense.run.allies.dispositionFor(wraithRecall)).toBe(
      "leash_recall",
    );
    boot.h.step(20);
    wraithRecall.sprite.x = p.x + wu(wraithFar);
    wraithRecall.sprite.y = p.y;
    boot.h.step(4);
    const png = boot.h.renderPng();
    const out = process.env.SCENE_SNAPSHOT_DIR;
    if (out) {
      mkdirSync(out, { recursive: true });
      writeFileSync(`${out}/ally-hp-leash-hud.png`, png);
    }
  });
});
