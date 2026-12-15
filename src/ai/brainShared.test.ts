import { defenseObstacles } from "../config/defense";
import { tuning } from "../tuning/gameTuning";
import { maxNavObstacleClearancePx } from "../entities/entityPhysics";
import { describe, expect, it } from "vitest";
import {
  applyDefenseMapLayout,
  DEFENSE_MAP,
  defenseGateSpan,
  northWallApproachY,
  northWallAttackY,
  type DefenseMapArt,
} from "../config/defense";
import { playerPathClearancePx } from "../entities/entityPhysics";
import {
  buildNavGrid,
  cellBlocked,
  cellSolidBlocked,
  cellToWorldCenter,
} from "../pathfinding/grid";
import {
  createEnemyNav,
  createPlayerAggroProbe,
  nextBreachTarget,
  noteEnemyPathProgress,
  pathingPeerAgents,
  pickEnemyTarget,
  replanEnemyPath,
  resolveEnemyTarget,
  sapperTurretGoalIfShorterPath,
  sapperTurretPathBeatsBest,
  wallCombatPoint,
  wallPathingPlayerClearancePx,
  wallSpotSpacingPx,
  wallStandGoal,
  wallTargetPoint,
} from "./brainShared";
import { useDefenseMap } from "../test/defenseMapFixture";
import { createNavBreach, resolveEnemyBreachInfo } from "../structures/breach";
import type { BreachConfig } from "../structures/structureTypes";
import { mockEnemyInstance } from "../test/testEnemyInstance";

const SAPPER_BREACH_CFG: BreachConfig = {
  defaultDetourCells: 30,
  detourScale: 1,
  referenceHp: 120,
  hysteresis: 0.75,
  committedDiscount: 0.5,
  maxDetourCells: 200,
  structureDmgMul: 3,
  stallBreachMs: 1500,
  sapperTurretPathMarginCells: 4,
};

const sapperBreachInfo = () =>
  resolveEnemyBreachInfo(
    { detourCells: 4, wallDamage: 10, cycleMs: 1000 },
    SAPPER_BREACH_CFG,
  );

useDefenseMap();

describe("player aggro probe", () => {
  const grid = buildNavGrid(
    defenseObstacles(),
    16,
    maxNavObstacleClearancePx(),
  );
  const radius = tuning("enemyAi").playerAggroRadiusWu;

  it("caches the LOS raycast for both target resolutions in a tick", () => {
    const probe = createPlayerAggroProbe();
    const nav = createEnemyNav();
    const resolved = resolveEnemyTarget(
      nav,
      grid,
      40,
      0,
      0,
      0,
      16,
      radius,
      "defendWall",
      undefined,
      probe,
    );
    expect(resolved.targetKind).toBe("player");
    expect(probe.ex).toBe(40);

    expect(
      pickEnemyTarget(grid, 40, 0, 0, 0, radius, "defendWall", probe),
    ).toBe("player");
    expect(probe.ex).toBe(40);
  });

  it("recomputes after the probed positions move", () => {
    const probe = createPlayerAggroProbe();
    const nav = createEnemyNav();
    resolveEnemyTarget(
      nav,
      grid,
      40,
      0,
      0,
      0,
      16,
      radius,
      "defendWall",
      undefined,
      probe,
    );

    expect(
      pickEnemyTarget(grid, 60, 0, 0, 0, radius, "defendWall", probe),
    ).toBe("player");
    expect(probe.ex).toBe(60);
  });
});

describe("pickEnemyTarget", () => {
  const grid = buildNavGrid(
    defenseObstacles(),
    16,
    maxNavObstacleClearancePx(),
  );

  it("huntPlayer always targets the player", () => {
    expect(
      pickEnemyTarget(
        grid,
        400,
        0,
        0,
        0,
        tuning("enemyAi").playerAggroRadiusWu,
        "huntPlayer",
      ),
    ).toBe("player");
  });

  it("prefers wall when player is far", () => {
    expect(pickEnemyTarget(grid, 400, 0, 0, 0)).toBe("wall");
    // The scenario is only valid while the player sits outside aggro range.
    expect(tuning("enemyAi").playerAggroRadiusWu).toBeLessThan(400);
  });

  it("aggros player when close and LOS is clear", () => {
    expect(pickEnemyTarget(grid, 40, 0, 0, 0)).toBe("player");
    expect(tuning("enemyAi").playerAggroRadiusWu).toBeGreaterThanOrEqual(40);
  });

  it("ignores the player when ignorePlayerAggro is set", () => {
    const aggroRadius = tuning("enemyAi").playerAggroRadiusWu;
    expect(
      pickEnemyTarget(
        grid,
        40,
        0,
        0,
        0,
        aggroRadius,
        "defendWall",
        undefined,
        true,
      ),
    ).toBe("wall");
    expect(
      pickEnemyTarget(
        grid,
        40,
        0,
        0,
        0,
        aggroRadius,
        "huntPlayer",
        undefined,
        true,
      ),
    ).toBe("wall");
  });

  it("targets wall when rock blocks LOS even if close", () => {
    const rock = defenseObstacles()[0]!;
    const ex = rock.x - 30;
    const ey = rock.y;
    const px = rock.x + 30;
    const py = rock.y;
    expect(pickEnemyTarget(grid, ex, ey, px, py)).toBe("wall");
  });

  it("aggros when the player stands in the obstacle clearance band", () => {
    let clearanceCell: { col: number; row: number } | null = null;
    for (let r = 0; r < grid.rows; r++) {
      for (let c = 0; c < grid.cols; c++) {
        if (cellBlocked(grid, c, r) && !cellSolidBlocked(grid, c, r)) {
          clearanceCell = { col: c, row: r };
          break;
        }
      }
      if (clearanceCell) break;
    }
    expect(clearanceCell).not.toBeNull();
    const player = cellToWorldCenter(
      grid,
      clearanceCell!.col,
      clearanceCell!.row,
    );
    const ex = player.x + 60;
    const ey = player.y;
    expect(pickEnemyTarget(grid, ex, ey, player.x, player.y)).toBe("player");
  });
});

describe("resolveEnemyTarget", () => {
  const grid = buildNavGrid(
    defenseObstacles(),
    16,
    maxNavObstacleClearancePx(),
  );

  it("continues toward last known position after LOS breaks", () => {
    const nav = createEnemyNav();
    resolveEnemyTarget(nav, grid, 40, 0, 0, 0, 16);
    expect(nav.targetKind).toBe("player");
    expect(nav.chaseMemoryMs).toBe(tuning("enemyAi").playerChaseMemoryMs);

    const px = 500;
    const py = 200;
    const r = resolveEnemyTarget(nav, grid, 40, 0, px, py, 16);
    expect(r.targetKind).toBe("player");
    expect(r.goalX).toBe(0);
    expect(r.goalY).toBe(0);
    expect(nav.chaseMemoryMs).toBeLessThan(
      tuning("enemyAi").playerChaseMemoryMs,
    );
    expect(nav.chaseMemoryMs).toBeGreaterThan(0);
  });

  it("combat target is wall while chase memory still pursues last known player", () => {
    const nav = createEnemyNav();
    nav.lastKnownPlayerX = 120;
    nav.lastKnownPlayerY = 80;
    nav.chaseMemoryMs = tuning("enemyAi").playerChaseMemoryMs;
    nav.targetKind = "player";

    const wy = northWallAttackY();
    expect(pickEnemyTarget(grid, 0, wy + 24, 400, 300)).toBe("wall");
    expect(nav.targetKind).toBe("player");
    expect(nav.chaseMemoryMs).toBeGreaterThan(0);
  });

  it("starts wall velocity blend when chase memory expires", () => {
    const nav = createEnemyNav();
    nav.targetKind = "player";
    nav.lastKnownPlayerX = 80;
    nav.lastKnownPlayerY = 40;
    nav.chaseMemoryMs = 50;

    const r = resolveEnemyTarget(nav, grid, 400, 0, 0, 0, 100);
    expect(r.targetKind).toBe("wall");
    expect(nav.chaseMemoryMs).toBe(0);
    expect(nav.wallTransitionMs).toBe(tuning("enemyAi").wallVelocityBlendMs);
  });
});

describe("ignorePlayerAggro (debug cheat)", () => {
  const grid = buildNavGrid(
    defenseObstacles(),
    16,
    maxNavObstacleClearancePx(),
  );
  const aggroRadius = tuning("enemyAi").playerAggroRadiusWu;

  it("drops chase memory and sieges the wall while the player is in aggro range", () => {
    const nav = createEnemyNav();
    nav.targetKind = "player";
    nav.lastKnownPlayerX = 12;
    nav.lastKnownPlayerY = 8;
    nav.chaseMemoryMs = tuning("enemyAi").playerChaseMemoryMs;

    const r = resolveEnemyTarget(
      nav,
      grid,
      40,
      0,
      0,
      0,
      16,
      aggroRadius,
      "defendWall",
      undefined,
      undefined,
      undefined,
      true,
    );
    expect(r.targetKind).toBe("wall");
    expect(nav.chaseMemoryMs).toBe(0);
    expect(nav.targetKind).toBe("wall");
    expect(
      pickEnemyTarget(
        grid,
        40,
        0,
        0,
        0,
        aggroRadius,
        "defendWall",
        undefined,
        true,
      ),
    ).toBe("wall");
  });

  it("does not hunt the player when the wave objective is huntPlayer", () => {
    const nav = createEnemyNav();
    const r = resolveEnemyTarget(
      nav,
      grid,
      40,
      0,
      0,
      0,
      16,
      aggroRadius,
      "huntPlayer",
      undefined,
      undefined,
      undefined,
      true,
    );
    expect(r.targetKind).toBe("wall");
    expect(nav.chaseMemoryMs).toBe(0);
  });
});

describe("wallTargetPoint", () => {
  it("returns approach line south of the wall with enemy x", () => {
    const pt = wallTargetPoint(100, -40);
    expect(pt.x).toBe(100);
    expect(pt.y).toBe(northWallApproachY());
    expect(pt.y).toBeGreaterThan(northWallAttackY());
  });
});

describe("noteEnemyPathProgress", () => {
  it("forces replan when the enemy stalls on a waypoint", () => {
    const nav = createEnemyNav();
    nav.path = [
      { x: 0, y: 0 },
      { x: 100, y: -200 },
    ];
    nav.pathIndex = 1;
    nav.replanMs = 200;
    const stallMs = DEFENSE_MAP.pathStallMs;
    noteEnemyPathProgress(nav, 10, 10, 16, 14, stallMs, 3);
    noteEnemyPathProgress(nav, 10, 10, stallMs + 20, 14, stallMs, 3);
    expect(nav.replanMs).toBe(0);
  });
});

describe("pathingPeerAgents", () => {
  it("adds player as blocker only for wall routing", () => {
    const peers = [{ x: 1, y: 2, clearancePx: 35 }];
    expect(pathingPeerAgents(peers, "wall", 9, 9, 42)).toEqual([
      { x: 1, y: 2, clearancePx: 35 },
      { x: 9, y: 9, clearancePx: 42 },
    ]);
    expect(pathingPeerAgents(peers, "player", 9, 9, 42)).toEqual(peers);
  });
});

describe("replanEnemyPath", () => {
  it("produces a non-empty path toward goal", () => {
    const grid = buildNavGrid(
      defenseObstacles(),
      16,
      maxNavObstacleClearancePx(),
    );
    const nav = createEnemyNav();
    replanEnemyPath(nav, grid, 0, 400, 0, -500);
    expect(nav.path.length).toBeGreaterThan(0);
  });
});

describe("wallCombatPoint", () => {
  it("aims at the wall attack line at the enemy x", () => {
    const pt = wallCombatPoint(80);
    expect(pt.x).toBe(80);
    expect(pt.y).toBe(northWallAttackY());
  });
});

describe("wallPathingPlayerClearancePx", () => {
  it("uses the unscaled clearance when no registry is given", () => {
    expect(wallPathingPlayerClearancePx(undefined)).toBe(
      playerPathClearancePx(),
    );
  });
});

describe("gate wall target maps", () => {
  const plazaArt: DefenseMapArt = {
    layers: [
      {
        kind: "strip",
        axis: "h",
        x: 0,
        y: 8,
        lengthTiles: 15,
        widthTiles: 6,
        textureKeys: ["ground_night_road"],
      },
    ],
    gate: { textureKey: "wall_gate_night", tilesWide: 4 },
  };

  it("keeps normal hero aggro and walks to the gate when it heads for the wall", () => {
    applyDefenseMapLayout({ cols: 15, rows: 18 }, [], plazaArt, {
      wallTarget: "gate",
      gateOnlyWallDamage: true,
    });
    const grid = buildNavGrid([], 16, maxNavObstacleClearancePx());
    const radius = tuning("enemyAi").playerAggroRadiusWu;
    // The hero stands right beside the enemy: chased like on any other map.
    const chased = resolveEnemyTarget(
      createEnemyNav(),
      grid,
      300,
      300,
      290,
      300,
      16,
      radius,
    );
    expect(chased.targetKind).toBe("player");
    expect(
      pickEnemyTarget(grid, 300, 300, 290, 300, radius, "defendWall"),
    ).toBe("player");
    // With no body in aggro reach, the wall goal is the nearest gate point.
    const toWall = resolveEnemyTarget(
      createEnemyNav(),
      grid,
      300,
      300,
      300,
      4000,
      16,
      radius,
    );
    expect(toWall.targetKind).toBe("wall");
    expect(toWall.goalX).toBe(defenseGateSpan().rightX);
    // Under the gate, a body keeps its own column so the crowd spreads out.
    expect(wallTargetPoint(60, 300).x).toBe(60);
  });

  it("aims a swing beside the gate at the nearest point of the gate", () => {
    applyDefenseMapLayout({ cols: 15, rows: 18 }, [], plazaArt, {
      wallTarget: "gate",
      gateOnlyWallDamage: true,
    });
    const gate = defenseGateSpan();
    expect(wallCombatPoint(gate.rightX + 200)).toEqual({
      x: gate.rightX,
      y: northWallAttackY(),
    });
    expect(wallCombatPoint(gate.centerX).x).toBe(gate.centerX);
  });
});

describe("wall standing spots", () => {
  const gateArt: DefenseMapArt = {
    layers: [],
    gate: { textureKey: "wall_gate_night", tilesWide: 4 },
  };
  const openGrid = (): ReturnType<typeof buildNavGrid> =>
    buildNavGrid([], 16, 0);
  const atWall = (x: number): { x: number; y: number } => ({
    x,
    y: northWallApproachY(),
  });

  const useGateMap = (): void => {
    applyDefenseMapLayout({ cols: 15, rows: 18 }, [], gateArt, {
      wallTarget: "gate",
      gateOnlyWallDamage: true,
    });
  };
  /** Gate standing spots, the same line `wallStandGoal` walks. */
  const wallSpotXsForTest = (spacing: number): number[] => {
    const gate = defenseGateSpan();
    const xs: number[] = [];
    for (let x = gate.leftX + spacing / 2; x < gate.rightX; x += spacing) {
      xs.push(x);
    }
    return xs;
  };
  const useOpenWall = (): void => {
    applyDefenseMapLayout({ cols: 15, rows: 18 }, [], { layers: [] }, {});
  };

  it("takes its own column when nothing stands there", () => {
    useGateMap();
    expect(wallStandGoal(createEnemyNav(), 40, 200, undefined, [])).toEqual(
      atWall(40),
    );
  });

  it("steps to the nearest free gate spot when its column is taken", () => {
    useGateMap();
    const nav = createEnemyNav();
    const goal = wallStandGoal(nav, 0, 200, undefined, [atWall(0)]);
    const spacing = wallSpotSpacingPx();
    expect(goal.y).toBe(northWallApproachY());
    expect(Math.abs(goal.x)).toBe(spacing * 1.5);
    expect(nav.wallSlotX).toBe(goal.x);
  });

  it("queues on its own column when every gate spot is taken", () => {
    useGateMap();
    const nav = createEnemyNav();
    const spacing = wallSpotSpacingPx();
    const gate = defenseGateSpan();
    const taken = Array.from(
      { length: Math.floor(gate.widthPx / spacing) },
      (_, i) => atWall(gate.leftX + spacing * (i + 0.5)),
    );
    expect(wallStandGoal(nav, 0, 200, undefined, taken)).toEqual(atWall(0));
    expect(nav.wallSlotX).toBeUndefined();
  });

  it("shifts one spot sideways on a shared wall", () => {
    useOpenWall();
    const spacing = wallSpotSpacingPx();
    const goal = wallStandGoal(createEnemyNav(), 100, 200, undefined, [
      atWall(100),
    ]);
    expect(goal.x).toBe(100 - spacing);
  });

  it("frees a spot when its holder turns on the player or dies", () => {
    useGateMap();
    // A body that left the wall for the hero holds nothing, and a dead body
    // never reaches this list, so both free the spot its column wanted.
    const chasing = [{ ...atWall(0), wallBound: false }];
    expect(wallStandGoal(createEnemyNav(), 0, 200, undefined, chasing)).toEqual(
      atWall(0),
    );
  });

  it("joins the lightest column when every spot is taken", () => {
    useGateMap();
    const spacing = wallSpotSpacingPx();
    // Three bodies queue on the enemy's own column, one stands on each spot.
    const crowd = [
      ...Array.from({ length: 3 }, () => atWall(0)),
      ...wallSpotXsForTest(spacing).map((x) => atWall(x)),
    ];
    const nav = createEnemyNav();
    const goal = wallStandGoal(nav, 0, 200, undefined, crowd);
    // The two columns next to its own read as crowded by the queue, so it
    // joins the nearest light column instead of adding a fourth body here.
    expect(goal.x).toBe(-spacing * 1.5);
    expect(nav.wallSlotX).toBe(goal.x);
  });

  it("keeps the spot it picked while it stays free", () => {
    useGateMap();
    const nav = createEnemyNav();
    const spacing = wallSpotSpacingPx();
    nav.wallSlotX = spacing * 1.5;
    const goal = wallStandGoal(nav, 0, 200, undefined, [atWall(0)]);
    expect(goal.x).toBe(spacing * 1.5);
  });

  it.each([
    ["turns on a nearby player", 0, 260, undefined],
    ["hunts the player", 0, 4000, "huntPlayer"],
    ["follows a lost player", 400, 4000, undefined],
  ] as const)(
    "drops the stored spot when it %s",
    (_name, playerY, enemyY, mode) => {
      useGateMap();
      const nav = createEnemyNav();
      nav.wallSlotX = 60;
      if (playerY !== 0) {
        nav.chaseMemoryMs = 500;
        nav.lastKnownPlayerX = 0;
        nav.lastKnownPlayerY = playerY;
      }
      const resolved = resolveEnemyTarget(
        nav,
        openGrid(),
        0,
        200,
        0,
        enemyY,
        16,
        100,
        mode,
      );
      expect(resolved.targetKind).toBe("player");
      expect(nav.wallSlotX).toBeUndefined();
    },
  );

  it("reports the free spot through target resolution", () => {
    useGateMap();
    const grid = openGrid();
    const nav = createEnemyNav();
    const resolved = resolveEnemyTarget(
      nav,
      grid,
      0,
      200,
      0,
      4000,
      16,
      100,
      "defendWall",
      undefined,
      undefined,
      [atWall(0)],
    );
    expect(resolved.targetKind).toBe("wall");
    expect(Math.abs(resolved.goalX)).toBe(wallSpotSpacingPx() * 1.5);
  });
});

describe("nextBreachTarget (B3)", () => {
  const grid = (uids: (string | null)[]) =>
    ({ breach: { uids } }) as unknown as Parameters<typeof nextBreachTarget>[1];

  it("targets the first structure on the new path", () => {
    expect(nextBreachTarget(null, grid(["a", "b"]), 2)).toEqual({
      uid: "b",
      breakId: 2,
    });
  });

  it("keeps a stall target while its structure stands", () => {
    const stall = { uid: "a", breakId: 1, stall: true as const };
    expect(nextBreachTarget(stall, grid(["a"]), undefined)).toBe(stall);
    expect(nextBreachTarget(stall, grid([null]), undefined)).toBeNull();
  });

  it("drops a path-chosen target once the path no longer crosses it", () => {
    expect(
      nextBreachTarget({ uid: "a", breakId: 1 }, grid(["a"]), undefined),
    ).toBeNull();
  });
});

describe("sapperTurretGoalIfShorterPath", () => {
  it("keeps the wall goal when a rock makes the turret path longer", () => {
    const rock = { x: 80, y: 0, w: 64, h: 160 };
    const turretRect = { x: 200, y: 0, w: 32, h: 32 };
    const grid = buildNavGrid([rock], 16, 18, undefined, [turretRect]);
    grid.breach = createNavBreach({
      cfg: SAPPER_BREACH_CFG,
      structures: [
        {
          uid: "t",
          alive: true,
          hp: 90,
          hpMax: 90,
          typeId: "arrow_turret",
        },
      ],
      attackersDps: () => [0],
      infoFor: sapperBreachInfo,
    });
    const nav = createEnemyNav();
    const enemy = mockEnemyInstance({
      defId: "fast_sapper",
      behavior: "wallSiege",
    });
    enemy.sprite.x = 0;
    enemy.sprite.y = 0;
    expect(
      sapperTurretGoalIfShorterPath(nav, grid, enemy, 0, 0, 0, -160, [
        { uid: "t", breakId: 1, rect: turretRect },
      ]),
    ).toBeNull();
  });

  it("redirects to a turret when its path cost beats the wall on open ground", () => {
    const turretRect = { x: 0, y: 50, w: 32, h: 32 };
    const grid = buildNavGrid([], 16, 18, undefined, [turretRect]);
    grid.breach = createNavBreach({
      cfg: SAPPER_BREACH_CFG,
      structures: [
        {
          uid: "t",
          alive: true,
          hp: 90,
          hpMax: 90,
          typeId: "arrow_turret",
        },
      ],
      attackersDps: () => [0],
      infoFor: sapperBreachInfo,
    });
    const nav = createEnemyNav();
    const enemy = mockEnemyInstance({
      defId: "fast_sapper",
      behavior: "wallSiege",
    });
    enemy.sprite.x = 0;
    enemy.sprite.y = 200;
    const pick = sapperTurretGoalIfShorterPath(
      nav,
      grid,
      enemy,
      0,
      200,
      0,
      -500,
      [{ uid: "t", breakId: 1, rect: turretRect }],
    );
    expect(pick?.uid).toBe("t");
  });

  it("sapperTurretPathBeatsBest applies the path margin", () => {
    expect(sapperTurretPathBeatsBest(95, 100, 10)).toBe(false);
    expect(sapperTurretPathBeatsBest(89, 100, 10)).toBe(true);
    expect(sapperTurretPathBeatsBest(100, 106, 0)).toBe(true);
  });
});
