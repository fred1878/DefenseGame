import { describe, expect, it } from "vitest";
import { createEnemyNav } from "../../ai/brainShared";
import type { EnemyInstance } from "../../entities/Enemy";
import { shippedEnemyCombat } from "../../test/shippedEnemyCombat";
import {
  type BreachStructuresView,
  createEnemyBreachInfoLookup,
  resolveBreachAttack,
} from "./DefenseEnemyBreach";

type Solid = {
  uid: string;
  rect: { x: number; y: number; w: number; h: number };
  alive: boolean;
};

function solid(uid: string, x: number): Solid {
  return { uid, rect: { x, y: 100, w: 32, h: 32 }, alive: true };
}

function view(solids: Solid[]) {
  const noted: string[] = [];
  const v: BreachStructuresView = {
    solids,
    get: (uid) => solids.find((s) => s.uid === uid),
    breachInfo: () => ({ dps: 10, hitDamage: 7 }) as never,
    beginTick: () => {},
    noteAttacker: (uid) => noted.push(uid),
    endTick: () => {},
    damage: () => false,
    sapperTurretTargets: () => [],
  };
  return { v, noted };
}

/** An enemy at `x` that is heading somewhere and barely moving. */
function stalledEnemy(x = 100): EnemyInstance {
  const nav = createEnemyNav();
  nav.path = [{ x: 0, y: 0 }];
  nav.pathIndex = 0;
  return {
    defId: "zombie",
    nav,
    sprite: { x, y: 100, scene: { registry: { get: () => undefined } } },
    combat: { phase: "idle" },
    combatTuning: { wall: { triggerRangeWu: 20 } },
  } as unknown as EnemyInstance;
}

describe("resolveBreachAttack stall fallback", () => {
  it("picks the closest living structure in reach once the enemy stalls", () => {
    // Reach is 20 wu x 1.5 = 30 px from the footprint: only 120, 110 and 130
    // are inside, and 110 is the nearest of those.
    const solids = [
      solid("out", 280),
      solid("first", 120),
      solid("farther", 130),
      solid("closest", 110),
    ];
    const { v, noted } = view(solids);
    const e = stalledEnemy();
    // First tick only seeds the stuck tracker; the second one crosses 1500 ms.
    expect(resolveBreachAttack(v, e, "wall", 0, 0, 16)).toBeNull();
    const hit = resolveBreachAttack(v, e, "wall", 0, 0, 1600);
    expect(hit).toMatchObject({ uid: "closest", hitDamage: 7 });
    expect(e.nav.breach).toMatchObject({ uid: "closest", stall: true });
    expect(noted).toEqual(["closest"]);
  });

  it("throws for an enemy kind the store does not know", () => {
    const store = { enemies: {} } as never;
    const lookup = createEnemyBreachInfoLookup(store);
    expect(() => lookup("zombie")).toThrow(/No enemies.json row for "zombie"/);
  });

  it("records the catalog wall damage used for structure hits", () => {
    const combat = shippedEnemyCombat("fast_sapper");
    const store = {
      enemies: {
        sapper: {
          behavior: "wallSiege",
          combat,
          breachDetourCells: 4,
          structureDamageMul: 6,
        },
      },
    } as never;
    const info = createEnemyBreachInfoLookup(store)("sapper");
    expect(info.wallDamage).toBe(combat.wall?.damage);
    expect(info.hitDamage).toBe((combat.wall?.damage ?? 0) * 6);
  });
});
