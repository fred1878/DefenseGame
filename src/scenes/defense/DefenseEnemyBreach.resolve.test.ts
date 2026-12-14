import { describe, expect, it } from "vitest";
import { createEnemyNav } from "../../ai/brainShared";
import type { EnemyInstance } from "../../entities/Enemy";
import {
  type BreachStructuresView,
  resolveBreachAttack,
} from "./DefenseEnemyBreach";

const wall = {
  uid: "w",
  typeId: "palisade" as const,
  rect: { x: 100, y: 100, w: 32, h: 32 },
  alive: true,
};
const turret = {
  uid: "t",
  typeId: "arrow_turret" as const,
  rect: { x: 200, y: 100, w: 32, h: 32 },
  alive: true,
};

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

  it("a sapper bashes a turret in reach while marching, without waiting for a stall", () => {
    const noted: string[] = [];
    const v: BreachStructuresView = {
      solids: [turret],
      get: (uid) => (uid === turret.uid ? turret : undefined),
      breachInfo: () => ({ dps: 10, hitDamage: 7 }) as never,
      beginTick: () => {},
      noteAttacker: (uid) => noted.push(uid),
      endTick: () => {},
      damage: () => false,
    };
    const nav = createEnemyNav();
    nav.path = [{ x: 0, y: 0 }];
    nav.pathIndex = 0;
    const e = {
      defId: "fast_sapper",
      nav,
      sprite: {
        x: 188,
        y: 100,
        scene: { registry: { get: () => undefined } },
      },
      combat: { phase: "idle" },
      combatTuning: { wall: { triggerRangeWu: 20 } },
    } as unknown as EnemyInstance;
    const hit = resolveBreachAttack(v, e, "wall", 0, 0, 16);
    expect(hit).toMatchObject({ uid: "t", hitDamage: 7 });
    expect(noted).toEqual(["t"]);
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
