import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { DefenseScene } from "./DefenseScene";
import { createDefenseSceneE2eHost } from "./defense/DefenseSceneE2EHost";
import type { DefenseSceneE2eHost } from "./defense/DefenseSceneE2EHost";
import { registerDefenseSceneE2eHostFactory } from "./defense/defenseSceneE2eHook";
import {
  bootToTown,
  seedMathRandom,
  type TownBoot,
} from "../test/scene/townBoot";
import { applyPlayerTuning, playerTuning } from "../config/player";

async function startNight(boot: TownBoot): Promise<DefenseScene> {
  const { h, town } = boot;
  const target = town.e2eGetUiTapTargets()["start-night"];
  if (!target) throw new Error("no start-night building");
  h.tap(target.x, target.y);
  await h.stepUntil(
    () => {
      const d = h.game.scene.getScene("Defense") as DefenseScene | null;
      return Boolean(d && h.game.scene.isActive("Defense") && d.e2e?.isReady());
    },
    { maxFrames: 3000 },
  );
  return h.game.scene.getScene("Defense") as DefenseScene;
}

describe("Defense hit-stop full freeze", () => {
  let boot: TownBoot;
  let defense: DefenseScene;
  let e2e: DefenseSceneE2eHost;
  const originalSearch = window.location.search;

  beforeAll(async () => {
    window.history.replaceState(null, "", "?hitStop=1");
    registerDefenseSceneE2eHostFactory(createDefenseSceneE2eHost);
    seedMathRandom(1);
    boot = await bootToTown();
    defense = await startNight(boot);
    e2e = defense.e2e as DefenseSceneE2eHost;
    applyPlayerTuning({ ...playerTuning(), critChancePct: 100 });
  });

  afterAll(async () => {
    window.history.replaceState(null, "", originalSearch || "/");
    await boot?.teardown();
    registerDefenseSceneE2eHostFactory(null);
  });

  it("holds gameplay during a melee crit and resumes afterwards", () => {
    e2e.killAllEnemies();
    boot.h.step(45);
    e2e.killAllEnemies();
    e2e.spawnEnemy(40, 0);
    e2e.setAttackMode("melee");
    let sawFrozen = false;
    for (let i = 0; i < 180; i++) {
      e2e.tapMelee();
      boot.h.step(1);
      if (defense.run.hitFeel?.frozen) {
        sawFrozen = true;
        const before = e2e.playerPosition();
        const time = defense.time.now;
        boot.h.step(1);
        if (defense.run.hitFeel?.frozen) {
          const after = e2e.playerPosition();
          expect(after.x).toBeCloseTo(before.x, 3);
          expect(after.y).toBeCloseTo(before.y, 3);
          expect(defense.time.now).toBeCloseTo(time, 3);
        }
        break;
      }
    }
    expect(sawFrozen).toBe(true);
    boot.h.step(20);
    expect(defense.run.hitFeel?.frozen).toBe(false);
  });
});
