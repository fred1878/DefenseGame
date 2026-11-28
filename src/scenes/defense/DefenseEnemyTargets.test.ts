import { describe, expect, it } from "vitest";
import type { EnemyInstance } from "../../entities/Enemy";
import {
  refreshDefenseEnemyTargets,
  type EnemyTarget,
} from "./DefenseEnemyTargets";

function enemy(id: string, x: number, y: number): EnemyInstance {
  return {
    id,
    defId: "grunt",
    sprite: { x, y },
    damageable: { id, hp: 10, maxHp: 10, alive: true, team: "enemy" },
  } as unknown as EnemyInstance;
}

const wu = (atDefault2x: number): number => atDefault2x;

describe("refreshDefenseEnemyTargets", () => {
  const targets: EnemyTarget[] = [];
  const pool: EnemyTarget[] = [];

  it("rebuilds in place and skips dead enemies", () => {
    const a = enemy("a", 10, 20);
    const b = enemy("b", 30, 40);
    const dead = enemy("dead", 50, 60);
    dead.damageable.alive = false;

    refreshDefenseEnemyTargets([a, b, dead], wu, targets, pool);

    expect(targets.map((t) => t.id)).toEqual(["a", "b"]);
    expect(targets[0]!.x).toBe(10);
    expect(targets[0]!.y).toBe(20);
    expect(targets[0]!.damageable).toBe(a.damageable);
    expect(targets[0]!.enemy).toBe(a);
    expect(pool.length).toBe(0);
  });

  it("reuses target objects and pools the ones it drops", () => {
    const a = enemy("a", 10, 20);
    const b = enemy("b", 30, 40);
    refreshDefenseEnemyTargets([a, b], wu, targets, pool);
    const aTarget = targets[0]!;

    a.sprite.x = 15;
    refreshDefenseEnemyTargets([a], wu, targets, pool);

    expect(targets.length).toBe(1);
    expect(targets[0]).toBe(aTarget);
    expect(targets[0]!.x).toBe(15);
    expect(pool.length).toBe(1);
  });

  it("hands pooled targets to newly arriving enemies", () => {
    const a = enemy("a", 10, 20);
    const b = enemy("b", 30, 40);
    refreshDefenseEnemyTargets([a], wu, targets, pool);

    refreshDefenseEnemyTargets([a, b], wu, targets, pool);

    expect(targets.map((t) => t.id)).toEqual(["a", "b"]);
    expect(targets[1]!.y).toBe(40);
    expect(pool.length).toBe(0);
  });
});
