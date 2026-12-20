import type Phaser from "phaser";
import { describe, expect, it, vi } from "vitest";
import {
  DEFENSE_MAP,
  defenseHalfWidth,
  northWallAttackY,
} from "../../config/defense";
import { applyDefenseMaps } from "../../core/data/applyDefenseMaps";
import {
  setDebugDisablePlayerAggro,
  setDebugInfiniteWallHp,
} from "../../debug/debugCombat";
import {
  enemyCollisionBodyRadius,
  maxNavObstacleClearancePx,
} from "../../entities/entityPhysics";
import { buildNavGrid } from "../../pathfinding/grid";
import { useDefenseMap } from "../../test/defenseMapFixture";
import { testChargerCombat } from "../../test/fixtures/inlineCombat";
import { mockEnemyInstance } from "../../test/testEnemyInstance";
import {
  tickDefenseEnemies,
  type DefenseEnemyTickHost,
} from "./DefenseEnemyTick";

useDefenseMap();

const testNavGrid = buildNavGrid(
  [],
  DEFENSE_MAP.cellSize,
  maxNavObstacleClearancePx(),
);

function registry(): Phaser.Data.DataManager {
  const store: Record<string, unknown> = {};
  return {
    get: (key: string) => store[key],
    set: (key: string, value: unknown) => {
      store[key] = value;
    },
  } as unknown as Phaser.Data.DataManager;
}

function spriteStub(x: number, y: number) {
  const stub = {
    x,
    y,
    setPosition(nx: number, ny: number) {
      stub.x = nx;
      stub.y = ny;
    },
    setVelocity: vi.fn(),
    scene: { registry: { get: () => undefined } },
  };
  return stub as never;
}

function host(
  enemies: ReturnType<typeof mockEnemyInstance>[],
  over: Partial<DefenseEnemyTickHost> = {},
): DefenseEnemyTickHost {
  return {
    scene: { registry: { get: () => undefined } } as never,
    registry: { get: () => undefined } as never,
    navGrid: testNavGrid,
    enemies,
    enemyProjectiles: [],
    enemySpellStatus: {
      isStunned: () => false,
      isRooted: () => false,
    } as never,
    enemyPathGoals: new Map(),
    wallHp: 100,
    playerInvulnMs: 0,
    playerHurtbox: {
      x: 0,
      y: 0,
      radius: 14,
      damageable: {
        id: "p",
        hp: 100,
        maxHp: 100,
        alive: true,
        team: "player" as const,
      },
    },
    nextProjectileId: (p: string) => p,
    ...over,
  };
}

/** A charger mid-dash, touching whatever stands at the origin. */
function chargingEnemy() {
  const enemy = mockEnemyInstance({
    behavior: "charger",
    defId: "charger",
    damage: 12,
    sprite: spriteStub(0, 0),
  });
  enemy.combatTuning = {
    ...enemy.combatTuning,
    charger: testChargerCombat,
  };
  enemy.behaviorExtra.chargeActiveMs = 100;
  enemy.behaviorExtra.chargeHitThisDash = false;
  return enemy;
}

/** A grunt mid-swing at the north wall, standing just south of its face. */
function wallSwing(x = 0) {
  const radius = enemyCollisionBodyRadius("grunt");
  const enemy = mockEnemyInstance({
    behavior: "meleeChaser",
    defId: "grunt",
    sprite: spriteStub(x, northWallAttackY() + radius + 1),
  });
  enemy.combat.phase = "active";
  enemy.combat.phaseMs = 5;
  enemy.combat.hitThisSwing = false;
  enemy.combat.facing = -Math.PI / 2;
  return enemy;
}

describe("tickDefenseEnemies coverage edges", () => {
  it("rescues a body the field edge pins into a standing ally", () => {
    const halfW = defenseHalfWidth();
    const radius = enemyCollisionBodyRadius("grunt");
    const allyDamageable = {
      id: "zombie",
      hp: 50,
      maxHp: 50,
      alive: true,
      team: "ally" as const,
    };
    const enemy = mockEnemyInstance({
      behavior: "meleeChaser",
      defId: "grunt",
      sprite: spriteStub(-halfW - 40, 0),
    });
    const onBodyRescue = vi.fn();
    const h = host([enemy], {
      allies: [
        {
          id: "zombie",
          x: -halfW + radius + 5,
          y: 0,
          radius: 20,
          damageable: allyDamageable,
        },
      ],
      enemySpellStatus: {
        isStunned: () => true,
        isRooted: () => false,
      } as never,
      onBodyRescue,
    });

    tickDefenseEnemies(h, 16);

    expect(onBodyRescue).toHaveBeenCalledTimes(1);
    expect(enemy.sprite.x).toBeGreaterThanOrEqual(-halfW + radius - 1e-6);
  });

  it("a wall hit that deals no damage shakes nothing", () => {
    const enemy = wallSwing();
    enemy.combatTuning = {
      ...enemy.combatTuning,
      wall: { ...enemy.combatTuning.wall, damage: 0 },
    };
    const onWallImpact = vi.fn();
    const h = host([enemy], { wallHp: 42, onWallImpact });
    h.playerHurtbox.x = 400;
    h.playerHurtbox.y = 400;

    const { wallHp } = tickDefenseEnemies(h, 16);

    expect(wallHp).toBe(42);
    expect(onWallImpact).not.toHaveBeenCalled();
  });

  it("a gate-only map ignores a hit beside the gate", () => {
    applyDefenseMaps({
      defaultMapId: "gate",
      maps: [
        {
          id: "gate",
          field: { cols: 9, rows: 22 },
          obstacles: [],
          gameplay: { gateOnlyWallDamage: true },
        },
      ],
    });
    const enemy = wallSwing(-defenseHalfWidth() + 60);
    const onWallImpact = vi.fn();
    const h = host([enemy], { wallHp: 42, onWallImpact });
    h.playerHurtbox.x = 400;
    h.playerHurtbox.y = 400;

    const { wallHp } = tickDefenseEnemies(h, 16);

    expect(wallHp).toBe(42);
    expect(onWallImpact).not.toHaveBeenCalled();
  });

  it("infinite wall HP keeps the wall at full but still shakes it", () => {
    const reg = registry();
    setDebugInfiniteWallHp(reg, true);
    const enemy = wallSwing();
    const onWallImpact = vi.fn();
    const onWallDamaged = vi.fn();
    const h = host([enemy], {
      registry: reg,
      scene: { registry: reg } as never,
      wallHp: 42,
      onWallImpact,
      onWallDamaged,
    });
    h.playerHurtbox.x = 400;
    h.playerHurtbox.y = 400;

    const { wallHp } = tickDefenseEnemies(h, 16);

    expect(wallHp).toBe(42);
    expect(onWallDamaged).not.toHaveBeenCalled();
    expect(onWallImpact).toHaveBeenCalled();
  });

  it("god-mode aggro skips the player swing", () => {
    const reg = registry();
    setDebugDisablePlayerAggro(reg, true);
    const enemy = chargingEnemy();
    const onPlayerHit = vi.fn();
    const h = host([enemy], {
      registry: reg,
      scene: { registry: reg } as never,
      onPlayerHit,
    });

    tickDefenseEnemies(h, 16);

    expect(h.playerHurtbox.damageable.hp).toBe(100);
    expect(onPlayerHit).not.toHaveBeenCalled();
  });

  it("god-mode aggro sends the enemy at the wall instead", () => {
    const reg = registry();
    setDebugDisablePlayerAggro(reg, true);
    const enemy = wallSwing();
    const onWallImpact = vi.fn();
    const h = host([enemy], {
      registry: reg,
      scene: { registry: reg } as never,
      wallHp: 42,
      onWallImpact,
    });
    h.playerHurtbox.x = 0;
    h.playerHurtbox.y = northWallAttackY() + 40;

    tickDefenseEnemies(h, 16);

    expect(onWallImpact).toHaveBeenCalled();
  });
});
