import { describe, expect, it } from "vitest";
import { createEnemyNav } from "../../ai/brainShared";
import type { EnemyInstance } from "../../entities/Enemy";
import {
  type BreachStructuresView,
  resolveBreachAttack,
} from "./DefenseEnemyBreach";

const wall = { uid: "w", rect: { x: 100, y: 100, w: 32, h: 32 }, alive: true };

function view() {
  const noted: string[] = [];
  const v: BreachStructuresView = {
    solids: [wall],
    get: (uid) => (uid === wall.uid ? wall : undefined),
    breachInfo: () => ({ dps: 10, hitDamage: 7 }) as never,
    beginTick: () => {},
    noteAttacker: (uid) => noted.push(uid),
    endTick: () => {},
    damage: () => false,
    sapperTurretTargets: () => [],
  };
  return { v, noted };
}

function enemy(x: number, phase: string): EnemyInstance {
  const nav = createEnemyNav();
  nav.breach = { uid: "w", breakId: 1 };
  return {
    defId: "zombie",
    nav,
    sprite: { x, y: 100, scene: { registry: { get: () => undefined } } },
    combat: { phase },
    combatTuning: { wall: { triggerRangeWu: 20 } },
  } as unknown as EnemyInstance;
}

describe("resolveBreachAttack", () => {
  it("B4: counts the attacker mid-swing too, so the wall's dps stays steady", () => {
    for (const phase of ["idle", "windup", "recover"]) {
      const { v, noted } = view();
      const hit = resolveBreachAttack(v, enemy(80, phase), "wall", 0, 0, 16);
      expect(hit).toMatchObject({ uid: "w", hitDamage: 7 });
      expect(noted).toEqual(["w"]);
    }
  });

  it("scales structure hits from the spawned wall damage", () => {
    const noted: number[] = [];
    const v: BreachStructuresView = {
      solids: [wall],
      get: (uid) => (uid === wall.uid ? wall : undefined),
      breachInfo: () => ({
        threshold: 0,
        dps: 10,
        hitDamage: 20,
        wallDamage: 10,
      }),
      beginTick: () => {},
      noteAttacker: (_uid, dps) => noted.push(dps),
      endTick: () => {},
      damage: () => false,
      sapperTurretTargets: () => [],
    };
    const weakened = enemy(80, "idle");
    weakened.combatTuning.wall.damage = 8;
    expect(resolveBreachAttack(v, weakened, "wall", 0, 0, 16)).toMatchObject({
      hitDamage: 16,
    });
    expect(noted).toEqual([8]);

    const same = enemy(80, "idle");
    same.combatTuning.wall.damage = 10;
    expect(resolveBreachAttack(v, same, "wall", 0, 0, 16)?.hitDamage).toBe(20);

    const zero = enemy(80, "idle");
    zero.combatTuning.wall.damage = 4;
    v.breachInfo = () => ({
      threshold: 0,
      dps: 10,
      hitDamage: 20,
      wallDamage: 0,
    });
    expect(resolveBreachAttack(v, zero, "wall", 0, 0, 16)?.hitDamage).toBe(20);
  });

  it("B3: a stall target is released only once the enemy is well away", () => {
    const { v } = view();
    const e = enemy(40, "idle");
    e.nav.breach = { uid: "w", breakId: 1, stall: true };
    // 44 px from the footprint: past reach (30) but inside 2x reach.
    expect(resolveBreachAttack(v, e, "wall", 0, 0, 16)).toBeNull();
    expect(e.nav.breach).not.toBeNull();
    e.sprite.x = 0; // 84 px: past 2x reach
    expect(resolveBreachAttack(v, e, "wall", 0, 0, 16)).toBeNull();
    expect(e.nav.breach).toBeNull();
  });
});
