import { describe, expect, it, vi } from "vitest";
import { DEFENSE_MAP, northWallAttackY } from "../../config";
import {
  defenseWallFieldSign,
  REGISTRY_WALL_FACE_KEY,
} from "../../config/defense";
import { tuning } from "../../tuning/gameTuning";
import type { EnemyBlinkCombat } from "../../core/enemyTuning";
import type { EnemyInstance } from "../../entities/Enemy";
import { mockEnemyInstance } from "../../test/testEnemyInstance";
import { testJavelineerCombat } from "../../test/fixtures/inlineCombat";
import {
  buildNavGrid,
  cellToWorldCenter,
  type NavGrid,
} from "../../pathfinding/grid";
import { createEnemyNav } from "../brainShared";
import { blinkStalkerBehavior } from "./blinkStalker";
import { javelineerBehavior } from "./javelineer";
import { meleeChaserBehavior } from "./meleeChaser";
import { applyDirectVelocity } from "./movement";
import { applyTangentSlideAwayFromThreat } from "./retreatPathing";
import { resolveSapperWallSiegeGoal } from "./sapperWallSiegeGoal";
import { stationaryRangedBehavior } from "./stationaryRanged";
import {
  createNavBreach,
  resolveEnemyBreachInfo,
} from "../../structures/breach";
import type { BreachConfig } from "../../structures/structureTypes";

const BLINK: EnemyBlinkCombat = {
  blinkMinRangeWu: 100,
  blinkMaxRangeWu: 300,
  blinkWindupMs: 200,
  blinkCooldownMs: 2000,
  blinkLandingRangeWu: 40,
};

function openGrid(): NavGrid {
  return buildNavGrid([], DEFENSE_MAP.cellSize);
}

function stalker(): EnemyInstance {
  const enemy = mockEnemyInstance({ behavior: "rangedHybrid" });
  enemy.combatTuning = { ...enemy.combatTuning, blink: BLINK };
  (enemy as { rangedHybrid?: unknown }).rangedHybrid = {
    mode: "melee",
    meleeSwings: 0,
    shotFired: false,
    prevPhase: "idle",
  };
  return enemy;
}

function spriteAt(
  x: number,
  y: number,
  registry: { get: (key: string) => unknown } = { get: () => undefined },
) {
  const sprite = {
    x,
    y,
    setPosition: vi.fn((nx: number, ny: number) => {
      sprite.x = nx;
      sprite.y = ny;
    }),
    setVelocity: vi.fn(),
    body: { reset: vi.fn() },
    scene: {
      registry,
      textures: { exists: () => false },
      anims: { exists: () => false },
    },
  };
  return sprite as unknown as EnemyInstance["sprite"];
}

describe("blinkStalker branch closure", () => {
  it("falls through to the hybrid kit without a blink tuning", () => {
    const enemy = stalker();
    delete (enemy.combatTuning as { blink?: unknown }).blink;
    enemy.sprite = spriteAt(0, 0);

    const result = blinkStalkerBehavior({
      enemy,
      nav: enemy.nav,
      grid: openGrid(),
      playerX: 2000,
      playerY: 0,
      deltaMs: 16,
    } as never);

    expect(result.targetKind).toBeDefined();
    expect(enemy.sprite.setVelocity).toHaveBeenCalled();
  });

  it("keeps winding up while the windup timer is still positive", () => {
    const enemy = stalker();
    enemy.sprite = spriteAt(0, 0);
    enemy.behaviorExtra.blinkWindupMs = 100;

    blinkStalkerBehavior({
      enemy,
      nav: enemy.nav,
      grid: openGrid(),
      playerX: 300,
      playerY: 0,
      deltaMs: 16,
    } as never);

    expect(enemy.behaviorExtra.blinkWindupMs).toBe(84);
    expect(enemy.sprite.setPosition).not.toHaveBeenCalled();
  });

  it("lands without the wall clamp when the run has no wall face", () => {
    const enemy = stalker();
    enemy.sprite = spriteAt(0, 100, {
      get: (key) => (key === REGISTRY_WALL_FACE_KEY ? false : undefined),
    });
    enemy.behaviorExtra.blinkWindupMs = 50;

    blinkStalkerBehavior({
      enemy,
      nav: enemy.nav,
      grid: openGrid(),
      playerX: 300,
      playerY: 100,
      deltaMs: 100,
    } as never);

    expect(enemy.sprite.setPosition).toHaveBeenCalledWith(260, 100);
  });
});

function mockJavelineer(x: number, y: number) {
  return mockEnemyInstance({
    id: "j",
    defId: "javelineer",
    behavior: "javelineer",
    speedWu: testJavelineerCombat.maxRangeWu,
    textureKey: "enemy_javelineer",
    sprite: {
      x,
      y,
      setVelocity: vi.fn(),
      scene: { registry: { get: () => undefined } },
    } as unknown as EnemyInstance["sprite"],
    nav: { ...createEnemyNav(), targetKind: "player" },
    behaviorExtra: {
      strafeSign: 1,
      strafeFlipMs: 500,
      chargeWindupMs: 0,
      chargeActiveMs: 0,
      chargeCooldownMs: 0,
      chargeAimX: 0,
      chargeAimY: 0,
      chargeDashDirX: 0,
      chargeDashDirY: 0,
      chargeHitThisDash: false,
      wardPostGraceMs: 0,
      wardPostSnapPlayerX: 0,
      wardPostSnapPlayerY: 0,
      wardPostSnapAllyX: 0,
      wardPostSnapAllyY: 0,
      wardPostAnchorGoalX: 0,
      wardPostAnchorGoalY: 0,
      wardPostWasInHoldRadius: false,
      wardPostHolding: false,
      shieldBlockCooldownMs: 0,
      blinkWindupMs: 0,
      blinkCooldownMs: 0,
      healCooldownMs: 0,
    },
    javelineer: { shotFired: false },
  });
}

describe("javelineer branch closure", () => {
  const grid = openGrid();

  it("skips the untuned chase when a replan is not due", () => {
    const enemy = mockJavelineer(0, 200);
    delete (enemy.combatTuning as { javelineer?: unknown }).javelineer;
    enemy.nav.replanMs = 5000;
    enemy.nav.path = [{ x: 0, y: 200 }];

    javelineerBehavior({
      enemy,
      nav: enemy.nav,
      grid,
      playerX: 40,
      playerY: 200,
      deltaMs: 16,
    });

    expect(enemy.sprite.setVelocity).not.toHaveBeenCalled();
  });

  it("approaches a player beyond max range when hunting the player", () => {
    const enemy = mockJavelineer(0, 0);
    enemy.nav.replanMs = 0;

    javelineerBehavior({
      enemy,
      nav: enemy.nav,
      grid,
      playerX: testJavelineerCombat.maxRangeWu + 80,
      playerY: 0,
      deltaMs: 16,
      objective: "huntPlayer",
    });

    expect(enemy.sprite.setVelocity).toHaveBeenCalled();
  });

  it("turns a strafe probe that leaves the map", () => {
    const enemy = mockJavelineer(grid.minX + 1, 0);
    const ideal =
      (testJavelineerCombat.minRangeWu + testJavelineerCombat.maxRangeWu) / 2;

    javelineerBehavior({
      enemy,
      nav: enemy.nav,
      grid,
      playerX: grid.minX + 1,
      playerY: ideal,
      deltaMs: 16,
      objective: "huntPlayer",
    });

    expect(enemy.sprite.setVelocity).toHaveBeenCalled();
  });

  it("retreats from the wall when inside its minimum range", () => {
    const enemy = mockJavelineer(0, 0);
    const wallY = northWallAttackY();
    enemy.sprite.y =
      wallY + defenseWallFieldSign() * (testJavelineerCombat.minRangeWu - 10);

    javelineerBehavior({
      enemy,
      nav: enemy.nav,
      grid,
      playerX: 10_000,
      playerY: 10_000,
      deltaMs: 16,
    });

    expect(enemy.sprite.setVelocity).toHaveBeenCalled();
  });

  it("approaches the wall when beyond its maximum range", () => {
    const enemy = mockJavelineer(0, 0);
    const wallY = northWallAttackY();
    enemy.sprite.y =
      wallY + defenseWallFieldSign() * (testJavelineerCombat.maxRangeWu + 80);

    javelineerBehavior({
      enemy,
      nav: enemy.nav,
      grid,
      playerX: 10_000,
      playerY: 10_000,
      deltaMs: 16,
    });

    expect(enemy.sprite.setVelocity).toHaveBeenCalled();
  });
});

const BREACH_CFG: BreachConfig = {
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
    BREACH_CFG,
  );

function sapperGrid() {
  const rock = { x: 80, y: 0, w: 64, h: 160 };
  const turretRect = { x: 200, y: 0, w: 32, h: 32 };
  const grid = buildNavGrid([rock], 16, 18, undefined, [turretRect]);
  grid.breach = createNavBreach({
    cfg: BREACH_CFG,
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
  return { grid, turretRect };
}

describe("sapper wall siege branch closure", () => {
  it("keeps the wall goal when no breach is committed", () => {
    const { grid, turretRect } = sapperGrid();
    const nav = createEnemyNav();
    nav.replanMs = 0;
    const enemy = mockEnemyInstance({
      behavior: "wallSiege",
      defId: "fast_sapper",
    });

    const out = resolveSapperWallSiegeGoal(
      nav,
      grid,
      enemy,
      0,
      0,
      0,
      -160,
      "wall",
      false,
      [{ uid: "t", breakId: 1, rect: turretRect }],
      [],
    );

    expect(out.sapperTurretPick).toBeNull();
    expect(nav.breach).toBeNull();
  });

  it("keeps a committed breach that is not one of the turrets", () => {
    const { grid, turretRect } = sapperGrid();
    const nav = createEnemyNav();
    nav.replanMs = 0;
    nav.breach = { uid: "other", breakId: 2 };
    const enemy = mockEnemyInstance({
      behavior: "wallSiege",
      defId: "fast_sapper",
    });

    const out = resolveSapperWallSiegeGoal(
      nav,
      grid,
      enemy,
      0,
      0,
      0,
      -160,
      "wall",
      false,
      [{ uid: "t", breakId: 1, rect: turretRect }],
      [],
    );

    expect(out.sapperTurretPick).toBeNull();
    expect(nav.breach).toEqual({ uid: "other", breakId: 2 });
  });

  it("returns the wall goal between replans with no breach", () => {
    const { grid, turretRect } = sapperGrid();
    const nav = createEnemyNav();
    nav.replanMs = 500;
    nav.path = [{ x: 0, y: 0 }];
    const enemy = mockEnemyInstance({
      behavior: "wallSiege",
      defId: "fast_sapper",
    });

    const out = resolveSapperWallSiegeGoal(
      nav,
      grid,
      enemy,
      0,
      0,
      0,
      -160,
      "wall",
      false,
      [{ uid: "t", breakId: 1, rect: turretRect }],
      [],
    );

    expect(out).toEqual({ goalX: 0, goalY: -160, sapperTurretPick: null });
  });

  it("returns the wall goal when the committed uid is gone", () => {
    const { grid, turretRect } = sapperGrid();
    const nav = createEnemyNav();
    nav.replanMs = 500;
    nav.path = [{ x: 0, y: 0 }];
    nav.breach = { uid: "missing", breakId: 1 };
    const enemy = mockEnemyInstance({
      behavior: "wallSiege",
      defId: "fast_sapper",
    });

    const out = resolveSapperWallSiegeGoal(
      nav,
      grid,
      enemy,
      0,
      0,
      0,
      -160,
      "wall",
      false,
      [{ uid: "t", breakId: 1, rect: turretRect }],
      [],
    );

    expect(out).toEqual({ goalX: 0, goalY: -160, sapperTurretPick: null });
  });
});

describe("retreat and movement branch closure", () => {
  it("takes the second tangent when the first is blocked", () => {
    const grid = buildNavGrid([], 10, 0);
    const enemy = mockEnemyInstance({
      behavior: "arrowRainArcher",
      defId: "arrow_rain_archer",
      sprite: {
        x: 0,
        y: 0,
        setVelocity: vi.fn(),
        scene: { registry: { get: () => undefined } },
      } as unknown as EnemyInstance["sprite"],
    });
    const probe = tuning("enemyAi").retreat.probeDistPx;
    const direct = cellToWorldCenter(
      grid,
      Math.floor((0 - probe - grid.minX) / grid.cellSize),
      Math.floor((0 - grid.minY) / grid.cellSize),
    );
    const t1 = cellToWorldCenter(
      grid,
      Math.floor((0 - grid.minX) / grid.cellSize),
      Math.floor((0 - probe - grid.minY) / grid.cellSize),
    );
    const block = (p: { x: number; y: number }) => {
      const col = Math.floor((p.x - grid.minX) / grid.cellSize);
      const row = Math.floor((p.y - grid.minY) / grid.cellSize);
      grid.blocked[row * grid.cols + col] = 1;
    };
    block(direct);
    block(t1);

    expect(applyTangentSlideAwayFromThreat(enemy, grid, 100, 0)).toBe(true);
    expect(enemy.sprite.setVelocity).toHaveBeenCalled();
  });

  it("uses 1 for a missing aura speed multiplier", () => {
    const enemy = mockEnemyInstance({
      behavior: "meleeChaser",
      defId: "grunt",
      speedWu: 100,
    });
    delete (enemy as { auraSpeedMul?: number }).auraSpeedMul;
    enemy.combat.phase = "idle";

    applyDirectVelocity(enemy, 1, 0, 1);

    const setVelocity = enemy.sprite.setVelocity as ReturnType<typeof vi.fn>;
    expect(setVelocity.mock.calls.at(-1)?.[0]).toBeCloseTo(100, 1);
  });

  it("holds at the player when an unreachable path has no tail", () => {
    const enemy = mockEnemyInstance({
      behavior: "meleeChaser",
      defId: "grunt",
      speedWu: 80,
    });
    enemy.sprite.x = 0;
    enemy.sprite.y = 0;
    enemy.nav = {
      ...createEnemyNav(),
      targetKind: "player",
      path: [undefined as never],
      pathIndex: 1,
      replanMs: 5000,
      pathGoalReached: false,
    };

    meleeChaserBehavior({
      enemy,
      nav: enemy.nav,
      grid: openGrid(),
      playerX: 200,
      playerY: 0,
      deltaMs: 16,
      objective: "huntPlayer",
    });

    expect(enemy.sprite.setVelocity).toHaveBeenCalled();
  });

  it("chases when the stationary kit is missing", () => {
    const enemy = mockEnemyInstance({
      behavior: "stationaryRanged",
      defId: "sentry_archer",
      sprite: {
        x: 0,
        y: 0,
        setVelocity: vi.fn(),
        scene: { registry: { get: () => undefined } },
      } as unknown as EnemyInstance["sprite"],
      nav: { ...createEnemyNav(), targetKind: "player" },
    });
    delete (enemy.combatTuning as { stationaryRanged?: unknown })
      .stationaryRanged;

    stationaryRangedBehavior({
      enemy,
      nav: enemy.nav,
      grid: openGrid(),
      playerX: 400,
      playerY: 0,
      deltaMs: 16,
    });

    expect(enemy.sprite.setVelocity).toHaveBeenCalled();
  });
});
