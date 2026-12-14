import { describe, expect, it } from "vitest";
import {
  breachCostHp,
  buildBreachExtraCost,
  createNavBreach,
  enemyWallCycleMs,
  hpBucket,
  resolveEnemyBreachInfo,
  sapperTurretGoalIfCloser,
  structureBreachCells,
} from "./breach";
import { findPath } from "../pathfinding/astar";
import { buildNavGrid, type NavStructureRect } from "../pathfinding/grid";
import type { BreachConfig } from "./structureTypes";
import { shippedEnemyCombat } from "../test/shippedEnemyCombat";
import { resolveEnemyCombat } from "../core/enemyTuning";

const CFG: BreachConfig = {
  defaultDetourCells: 30,
  detourScale: 1,
  referenceHp: 120,
  hysteresis: 0.75,
  committedDiscount: 0.5,
  maxDetourCells: 200,
  structureDmgMul: 3,
  stallBreachMs: 1500,
};

const info = (detourCells?: number, extra = {}) =>
  resolveEnemyBreachInfo(
    { detourCells, wallDamage: 10, cycleMs: 1000, ...extra },
    CFG,
  );

describe("resolveEnemyBreachInfo", () => {
  it("uses the default threshold and scales it", () => {
    expect(info(undefined).threshold).toBe(30);
    expect(info(40).threshold).toBe(40);
    const scaled = resolveEnemyBreachInfo(
      { detourCells: 40, wallDamage: 10, cycleMs: 1000 },
      { ...CFG, detourScale: 0.5 },
    );
    expect(scaled.threshold).toBe(20);
  });

  it("clamps at maxDetourCells and never goes negative", () => {
    expect(info(900).threshold).toBe(200);
    expect(info(-5).threshold).toBe(0);
  });

  it("derives hit damage and dps from the wall damage multiplier", () => {
    expect(info(10).hitDamage).toBe(30);
    expect(info(10, { damageMul: 6 }).hitDamage).toBe(60);
    expect(info(10, { damageMul: 6, cycleMs: 500 }).dps).toBe(120);
  });
});

describe("sapperTurretGoalIfCloser", () => {
  const turret = {
    uid: "t1",
    breakId: 1,
    rect: { x: 100, y: 100, w: 32, h: 32 },
  };

  it("returns the nearest turret when it beats the wall goal distance", () => {
    const pick = sapperTurretGoalIfCloser(0, 100, 0, -500, [turret]);
    expect(pick?.uid).toBe("t1");
    expect(pick?.goalX).toBeGreaterThan(80);
    expect(pick?.goalX).toBeLessThan(120);
  });

  it("returns null when every turret is farther than the wall goal", () => {
    expect(sapperTurretGoalIfCloser(0, -400, 0, -500, [turret])).toBeNull();
  });
});

describe("breachCostHp (sappers vs turrets)", () => {
  it("counts a full-health turret like a full reference palisade", () => {
    expect(breachCostHp(90, 90, "arrow_turret", "fast_sapper", CFG)).toBe(120);
    expect(breachCostHp(90, 90, "arrow_turret", "grunt", CFG)).toBe(90);
    expect(breachCostHp(45, 90, "arrow_turret", "fast_sapper", CFG)).toBe(45);
  });

  it("raises the path bash cost of a fresh turret for sappers only", () => {
    const turret = [
      {
        uid: "t",
        alive: true,
        hp: 90,
        hpMax: 90,
        typeId: "arrow_turret" as const,
      },
    ];
    const sapperExtra = buildBreachExtraCost(
      info(4),
      turret,
      [0],
      CFG,
      undefined,
      "fast_sapper",
    );
    const gruntExtra = buildBreachExtraCost(
      info(4),
      turret,
      [0],
      CFG,
      undefined,
      "grunt",
    );
    expect(sapperExtra[1]).toBeCloseTo(4);
    expect(gruntExtra[1]).toBeCloseTo(3);
  });
});

describe("structureBreachCells", () => {
  it("is linear in the threshold and in remaining HP", () => {
    const a = structureBreachCells(info(10), 120, 0, CFG);
    expect(a).toBe(10);
    expect(structureBreachCells(info(20), 120, 0, CFG)).toBe(20);
    expect(structureBreachCells(info(10), 60, 0, CFG)).toBe(5);
    expect(structureBreachCells(info(10), 240, 0, CFG)).toBe(20);
    expect(structureBreachCells(info(10), 0, 0, CFG)).toBe(0);
  });

  it("falls as attackers pile on", () => {
    const own = info(10);
    const alone = structureBreachCells(own, 120, 0, CFG);
    const one = structureBreachCells(own, 120, own.dps, CFG);
    const three = structureBreachCells(own, 120, own.dps * 3, CFG);
    expect(one).toBeCloseTo(alone / 2);
    expect(three).toBeCloseTo(alone / 4);
    expect(one).toBeLessThan(alone);
    expect(three).toBeLessThan(one);
  });

  it("a crowd makes a wall cheap enough for a high-threshold enemy to join", () => {
    const reaver = info(70);
    const sapper = info(4, { damageMul: 6 });
    const alone = structureBreachCells(reaver, 120, 0, CFG);
    const crowd = structureBreachCells(reaver, 120, sapper.dps * 8, CFG);
    expect(alone).toBe(70);
    expect(crowd).toBeLessThan(25);
  });
});

describe("hpBucket", () => {
  it("buckets in quarters and treats 0 as dead", () => {
    expect(hpBucket(120, 120)).toBe(4);
    expect(hpBucket(91, 120)).toBe(4);
    expect(hpBucket(90, 120)).toBe(3);
    expect(hpBucket(1, 120)).toBe(1);
    expect(hpBucket(0, 120)).toBe(0);
    expect(hpBucket(10, 0)).toBe(0);
  });
});

describe("buildBreachExtraCost / createNavBreach", () => {
  const structures = [
    { uid: "a", alive: true, hp: 120, hpMax: 120 },
    { uid: "b", alive: false, hp: 0, hpMax: 120 },
    { uid: "c", alive: true, hp: 60, hpMax: 120 },
  ];

  it("is the whole bash effort per structure and skips fallen ones", () => {
    const extra = buildBreachExtraCost(info(14), structures, [0, 0, 0], CFG);
    expect(extra[0]).toBe(0);
    expect(extra[1]).toBeCloseTo(14);
    expect(extra[2]).toBe(0);
    expect(extra[3]).toBeCloseTo(7);
  });

  it("caches per enemy kind until invalidated and reuses its array", () => {
    let hp = 120;
    const live = [{ uid: "a", alive: true, hp }];
    const field = createNavBreach({
      cfg: CFG,
      structures: live,
      attackersDps: () => [0],
      infoFor: () => info(14),
    });
    const first = field.profileFor("grunt")!;
    expect(first.extraCost[1]).toBeCloseTo(14);
    expect(field.profileFor("grunt")).toBe(first);
    hp = 60;
    live[0]!.hp = hp;
    expect(field.profileFor("grunt")!.extraCost[1]).toBeCloseTo(14);
    field.invalidate();
    const second = field.profileFor("grunt")!;
    expect(second).toBe(first);
    expect(second.extraCost[1]).toBeCloseTo(7);
    expect(field.uids).toEqual(["a"]);
    expect(field.hysteresis).toBe(0.75);
    expect(field.committedDiscount).toBe(0.5);
  });
});

describe("enemyWallCycleMs", () => {
  it("sums the melee phases", () => {
    const combat = resolveEnemyCombat(
      "meleeChaser",
      shippedEnemyCombat("grunt"),
      "grunt",
    );
    const m = combat.melee!;
    expect(enemyWallCycleMs(combat)).toBe(
      m.windupMs + m.activeMs + m.recoveryMs + m.cooldownMs,
    );
  });
});

/** A palisade row at y=0 with a two-tile gap at columns `gapCol`..`gapCol + 1` (one tile is too narrow for the nav clearance); walking detour grows with distance. */
function row(gapCol: number): NavStructureRect[] {
  const rects: NavStructureRect[] = [];
  for (let c = 0; c < 9; c++) {
    if (c === gapCol || c === gapCol + 1) continue;
    rects.push({ x: -288 + 32 + c * 64, y: 0, w: 64, h: 64 });
  }
  return rects;
}

function chooses(
  detourCells: number,
  gapCol: number,
  hp = 120,
): "bash" | "walk" {
  const rects = row(gapCol);
  const grid = buildNavGrid([], 16, 18, undefined, rects);
  const states = rects.map((_, i) => ({
    uid: `p${i}`,
    alive: true,
    hp,
    hpMax: 120,
  }));
  const extra = buildBreachExtraCost(info(detourCells), states, [], CFG);
  const r = findPath(grid, -250, 260, -250, -260, undefined, undefined, {
    extraCost: extra,
  });
  return r.firstBreakId ? "bash" : "walk";
}

describe("per-enemy thresholds decide bash vs walk (A* + cost model)", () => {
  // Start above column 0: a gap at column c costs roughly 4*c cells of detour.
  it("a sapper bashes where a reaver walks, until the detour is long enough", () => {
    expect(chooses(4, 2)).toBe("bash");
    expect(chooses(70, 2)).toBe("walk");
    expect(chooses(4, 7)).toBe("bash");
    expect(chooses(70, 7)).toBe("walk");
  });

  it("the choice flips as the detour grows past the threshold", () => {
    const near = chooses(20, 1);
    const far = chooses(20, 8);
    expect(near).toBe("walk");
    expect(far).toBe("bash");
  });

  it("a damaged wall tips a walker into bashing", () => {
    expect(chooses(40, 5, 120)).toBe("walk");
    expect(chooses(40, 5, 20)).toBe("bash");
  });

  it("with no gap at all everyone bashes", () => {
    const rects = row(-5);
    const grid = buildNavGrid([], 16, 18, undefined, rects);
    const states = rects.map((_, i) => ({
      uid: `p${i}`,
      alive: true,
      hp: 120,
      hpMax: 120,
    }));
    for (const t of [0, 4, 70, 200]) {
      const extra = buildBreachExtraCost(info(t), states, [], CFG);
      const r = findPath(grid, 0, 260, 0, -260, undefined, undefined, {
        extraCost: extra,
      });
      expect(r.reachedGoal).toBe(true);
      expect(r.firstBreakId).toBeGreaterThan(0);
    }
  });

  it("hysteresis keeps a committed target against a slightly cheaper alternative", () => {
    const rects = row(-5);
    const grid = buildNavGrid([], 16, 18, undefined, rects);
    const states = rects.map((_, i) => ({
      uid: `p${i}`,
      alive: true,
      hp: 120,
      hpMax: 120,
    }));
    // Column 0 is slightly more expensive than column 1; start straight above column 0.
    states[0]!.hp = 130;
    const extra = buildBreachExtraCost(info(40), states, [], CFG);
    const free = findPath(grid, -256, 260, -256, -260, undefined, undefined, {
      extraCost: extra,
    });
    const committed = findPath(
      grid,
      -256,
      260,
      -256,
      -260,
      undefined,
      undefined,
      {
        extraCost: extra,
        committedId: 1,
        committedFactor: 0.5,
      },
    );
    expect(committed.firstBreakId).toBe(1);
    expect(free.firstBreakId).toBeGreaterThan(0);
  });
});

describe("bash cost is charged once per structure (review B2)", () => {
  /**
   * Wall of two rects with a 2-tile gap at columns 4-5, `depth` px deep.
   * Start and goal sit above column 1: bash straight through, or walk to the
   * gap. Returns the smallest bash price (cells) at which the enemy walks.
   */
  function flipPrice(depth: number): number {
    const rects: NavStructureRect[] = [
      { x: -288 + 128, y: 0, w: 256, h: depth },
      { x: -288 + 6 * 64 + 96, y: 0, w: 192, h: depth },
    ];
    const grid = buildNavGrid([], 16, 18, undefined, rects);
    for (let e = 0; e <= 60; e += 0.5) {
      const r = findPath(grid, -224, 300, -224, -300, undefined, undefined, {
        extraCost: new Float32Array([0, e, e]),
      });
      if (r.firstBreakId === undefined) return e;
    }
    return Number.POSITIVE_INFINITY;
  }

  it("the walk-vs-bash flip does not depend on how many cells the crossing touches", () => {
    const thin = flipPrice(64);
    const deep = flipPrice(192);
    // The price is in walking cells: about the ~20-cell detour to the gap.
    // A per-cell charge flipped at ~2.5 (thin) and ~1.5 (deep) instead.
    expect(thin).toBeGreaterThan(15);
    expect(thin).toBeLessThan(25);
    expect(Math.abs(deep - thin)).toBeLessThanOrEqual(3);
  });
});
