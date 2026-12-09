import { beforeEach, describe, expect, it, vi } from "vitest";
import { mockEnemyInstance } from "../../test/testEnemyInstance";
import { asScene, fakeScene } from "../../test/fakeScene";

const hits = vi.hoisted(() => ({ connect: true }));
const spark = vi.hoisted(() => vi.fn());

vi.mock("../../entities/EnemyCombat", async (orig) => ({
  ...(await orig<typeof import("../../entities/EnemyCombat")>()),
  updateEnemyCombat: () => hits.connect,
}));
vi.mock("../../combat/fx/ImpactDebrisFx", () => ({
  spawnPlayerMeleeHitFx: spark,
}));

import {
  enemyCombatTick,
  type EnemyCombatTickContext,
} from "./enemyCombatModules";

function ctx(
  defId: string,
  targetKind: "player" | "wall",
  scene = fakeScene(),
): EnemyCombatTickContext {
  const enemy = mockEnemyInstance({ behavior: "meleeChaser", defId });
  enemy.combat.facing = 1.5;
  return {
    scene: asScene(scene),
    enemy,
    target: { kind: targetKind, x: 30, y: 40, radius: 10 } as never,
    delta: 16,
    playerX: 30,
    playerY: 40,
    playerRadius: 10,
    onWallHit: vi.fn(),
    nextProjectileId: () => "p",
    addProjectile: vi.fn(),
  };
}

describe("meleeCombat grunt hit sparks", () => {
  beforeEach(() => {
    spark.mockClear();
    hits.connect = true;
  });

  it("schedules sparks at the slash's strike frame when a grunt hits the hero", () => {
    const scene = fakeScene();
    const c = ctx("grunt", "player", scene);
    const hit = enemyCombatTick("meleeChaser")(c);
    expect(hit.damage).toBe(c.enemy.damage);
    expect(spark).not.toHaveBeenCalled();
    expect(scene.delayed).toHaveLength(1);
    expect(scene.delayed[0]!.delay).toBeGreaterThan(0);
    scene.delayed[0]!.fn();
    expect(spark).toHaveBeenCalledWith(c.scene, 30, 40, 1.5, undefined);
  });

  it("covers tier variants of the grunt", () => {
    const scene = fakeScene();
    enemyCombatTick("meleeChaser")(ctx("grunt_t2", "player", scene));
    expect(scene.delayed).toHaveLength(1);
  });

  it("skips sparks when the scene has no timer", () => {
    const scene = fakeScene();
    (scene as unknown as { time: unknown }).time = undefined;
    enemyCombatTick("meleeChaser")(ctx("grunt", "player", scene));
    expect(spark).not.toHaveBeenCalled();
  });

  it("adds nothing for walls, misses or other enemies", () => {
    const scene = fakeScene();
    enemyCombatTick("meleeChaser")(ctx("grunt", "wall", scene));
    hits.connect = false;
    expect(
      enemyCombatTick("meleeChaser")(ctx("grunt", "player", scene)).damage,
    ).toBe(0);
    hits.connect = true;
    enemyCombatTick("meleeChaser")(ctx("skirmisher", "player", scene));
    expect(scene.delayed).toHaveLength(0);
    expect(spark).not.toHaveBeenCalled();
  });
});
