import { describe, expect, it, vi } from "vitest";
import type Phaser from "phaser";

vi.mock("../../combat/fx/EnemyIceRootFx", () => ({
  EnemyIceRootFxController: class {},
}));
vi.mock("../../combat/fx/EnemyIceStunFx", () => ({
  EnemyIceStunFxController: class {},
}));
vi.mock("../../combat/fx/EnemyBurnFx", () => ({
  EnemyBurnFxController: class {},
}));
vi.mock("../../combat/fx/EnemyBrittleFx", () => ({
  EnemyBrittleFxController: class {},
}));
vi.mock("../../combat/fx/EnemyCurseFx", () => ({
  EnemyCurseFxController: class {},
}));

import { DefenseRunState, type DefenseServices } from "./DefenseRunState";
import type { EnemyInstance } from "../../entities/Enemy";

function services(over: Partial<DefenseServices> = {}): DefenseServices {
  return {
    wu: (n) => n,
    enemyTargets: () => [],
    resolveStrikeMode: () => "melee",
    flashNova: () => {},
    timeNow: () => 0,
    delayedCall: () => {},
    registerWorldDraw: () => {},
    beginSpellCast: () => {},
    onPendingGroundCastChanged: () => {},
    ...over,
  };
}

const scene = {} as Phaser.Scene;
const enemy = (id: string, alive: boolean) =>
  ({ id, damageable: { alive } }) as unknown as EnemyInstance;

describe("DefenseRunState", () => {
  it("filters dead enemies in place, keeping order and identity", () => {
    const run = new DefenseRunState(scene, services());
    const list = [enemy("a", true), enemy("b", false), enemy("c", true)];
    run.enemies = list;
    run.filterDeadEnemies();
    expect(run.enemies).toBe(list);
    expect(run.enemies.map((e) => e.id)).toEqual(["a", "c"]);
  });

  it("releases each dropped enemy once, as it leaves the list", () => {
    const run = new DefenseRunState(scene, services());
    const live = enemy("a", true);
    const dead = enemy("b", false);
    const released = vi.fn();
    run.onEnemyRemoved = released;
    run.enemies = [live, dead];
    run.filterDeadEnemies();
    expect(released).toHaveBeenCalledTimes(1);
    expect(released).toHaveBeenCalledWith(dead);
    expect(run.enemies).toEqual([live]);
  });

  it("notifies pending ground cast changes", () => {
    const onChange = vi.fn();
    const run = new DefenseRunState(
      scene,
      services({ onPendingGroundCastChanged: onChange }),
    );
    run.pendingGroundCast = "blizzard";
    expect(run.pendingGroundCast).toBe("blizzard");
    run.pendingGroundCast = null;
    expect(onChange.mock.calls).toEqual([["blizzard"], [null]]);
  });

  it("lets the player act through a held win but never through a loss", () => {
    const run = new DefenseRunState(scene, services());
    expect(run.playerCanAct).toBe(true);
    run.nightEndHold.outcome = { won: true };
    expect(run.playerCanAct).toBe(true);
    run.nightEndHold.reset();
    run.nightEndHold.outcome = { won: false, lossReason: "player" };
    expect(run.playerCanAct).toBe(false);
    run.nightEnded = true;
    run.nightEndHold.reset();
    expect(run.playerCanAct).toBe(false);
  });

  it("hands out sequential projectile ids from one serial", () => {
    const run = new DefenseRunState(scene, services());
    expect(run.nextPlayerProjectileId()).toBe("p_0");
    expect(run.nextProjectileId()).toBe("spell_proj_1");
  });
});
