import { describe, expect, it, vi } from "vitest";
import { DEFENSE_MAP } from "../../config/defense";
import { maxNavObstacleClearancePx } from "../../entities/entityPhysics";
import { createStructureCastState } from "../../entities/enemyRanged/types";
import { buildNavGrid } from "../../pathfinding/grid";
import { mockEnemyInstance } from "../../test/testEnemyInstance";
import { tickDefenseEnemies } from "./DefenseEnemyTick";

const testNavGrid = buildNavGrid(
  [],
  DEFENSE_MAP.cellSize,
  maxNavObstacleClearancePx(),
);

function spriteStub(x: number, y: number) {
  const gfx = {
    scene: { registry: { get: () => undefined } },
    destroy: vi.fn(),
    clear: vi.fn(),
    fillStyle: vi.fn(),
    fillCircle: vi.fn(),
    lineStyle: vi.fn(),
    strokeCircle: vi.fn(),
    fillPoints: vi.fn(),
    lineBetween: vi.fn(),
    setDepth: vi.fn(),
  };
  gfx.setDepth.mockReturnValue(gfx);
  const stub = {
    x,
    y,
    setPosition(nx: number, ny: number) {
      stub.x = nx;
      stub.y = ny;
    },
    setVelocity: vi.fn(),
    scene: {
      registry: { get: () => undefined },
      add: { graphics: vi.fn(() => gfx) },
      tweens: { add: vi.fn() },
    },
  };
  return stub as never;
}

/** One live building the building kits can aim at, with its damage recorded. */
function structuresView() {
  const damage = vi.fn((_uid: string, _amount: number) => true);
  const building = {
    uid: "palisade-1",
    rect: { x: 120, y: 0, w: 32, h: 32 },
    alive: true,
  };
  return {
    damage,
    view: {
      solids: [building],
      get: (uid: string) => (uid === building.uid ? building : undefined),
      breachInfo: () => ({ dps: 10, hitDamage: 7 }) as never,
      beginTick: () => {},
      noteAttacker: () => {},
      endTick: () => {},
      damage,
      sapperTurretTargets: () => [],
    },
  };
}

function host(enemies: ReturnType<typeof mockEnemyInstance>[]) {
  const { damage, view } = structuresView();
  const playerDamageable = {
    id: "p",
    hp: 500,
    maxHp: 500,
    alive: true,
    team: "player" as const,
  };
  return {
    damage,
    host: {
      scene: {
        registry: { get: () => undefined },
      } as never,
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
        x: 230,
        y: 0,
        radius: 14,
        damageable: playerDamageable,
      },
      nextProjectileId: (p: string) => p,
      structures: view as never,
    },
  };
}

describe("tickDefenseEnemies building targets", () => {
  it("hands a live building to a caster and lands the spell on it", () => {
    const enemy = mockEnemyInstance({
      behavior: "caster",
      defId: "caster",
      sprite: spriteStub(0, 0),
    });
    enemy.caster = createStructureCastState();
    const { damage, host: tickHost } = host([enemy]);

    for (let i = 0; i < 40 && damage.mock.calls.length === 0; i++) {
      tickDefenseEnemies(tickHost as never, 100);
    }

    expect(damage).toHaveBeenCalled();
    expect(damage.mock.calls[0]?.[0]).toBe("palisade-1");
  });

  it("collects no targets when no building kit is on the field", () => {
    const enemy = mockEnemyInstance({
      behavior: "meleeChaser",
      defId: "grunt",
      sprite: spriteStub(0, 0),
    });
    const { damage, host: tickHost } = host([enemy]);

    tickDefenseEnemies(tickHost as never, 100);

    expect(damage).not.toHaveBeenCalled();
  });
});
