import { describe, expect, it } from "vitest";
import { ALLY_BODY_RADIUS_WU } from "../../entities/Ally";
import { enemyCollisionBodyRadius } from "../../entities/entityPhysics";
import type { EnemyInstance } from "../../entities/Enemy";
import { worldUnit } from "../../config/worldScale";
import { mockEnemyInstance } from "../../test/testEnemyInstance";
import { tickDefenseEnemies, type EnemyAggroAlly } from "./DefenseEnemyTick";

const registry = { get: () => undefined } as never;

function spriteStub(x: number, y: number) {
  let vx = 0;
  let vy = 0;
  const stub = {
    x,
    y,
    setPosition(nx: number, ny: number) {
      stub.x = nx;
      stub.y = ny;
    },
    setVelocity(nx: number, ny: number) {
      vx = nx;
      vy = ny;
    },
    get body() {
      return { velocity: { x: vx, y: vy } };
    },
    scene: {
      registry: { get: () => undefined },
    },
  };
  return stub as unknown as EnemyInstance["sprite"];
}

function zombieAt(x: number, y: number): EnemyAggroAlly {
  return {
    id: "ally_zombie_0",
    x,
    y,
    radius: worldUnit(ALLY_BODY_RADIUS_WU, registry),
    damageable: {
      id: "ally_zombie_0",
      hp: 50,
      maxHp: 50,
      alive: true,
      team: "ally",
    },
  };
}

function tickHost(
  enemies: ReturnType<typeof mockEnemyInstance>[],
  stunnedIds: Set<string>,
  allies?: EnemyAggroAlly[],
) {
  return {
    scene: {} as never,
    registry,
    navGrid: {} as never,
    enemies,
    enemyProjectiles: [],
    enemySpellStatus: {
      isStunned: (id: string) => stunnedIds.has(id),
      isRooted: () => false,
    } as never,
    enemyPathGoals: new Map(),
    wallHp: 100,
    playerInvulnMs: 0,
    playerHurtbox: {
      x: 0,
      y: 400,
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
    ...(allies ? { allies } : {}),
  };
}

/** Radius sum at which an enemy body just touches the zombie body. */
const contactPx = (): number =>
  worldUnit(enemyCollisionBodyRadius("grunt"), registry) +
  worldUnit(ALLY_BODY_RADIUS_WU, registry);

describe("tickDefenseEnemies zombie blocking", () => {
  it("pushes the enemy out of a standing zombie and never the zombie", () => {
    const zombie = zombieAt(100, 0);
    const enemy = mockEnemyInstance({
      defId: "grunt",
      behavior: "meleeChaser",
      sprite: spriteStub(100, 0),
    });

    tickDefenseEnemies(tickHost([enemy], new Set([enemy.id]), [zombie]), 16);

    expect(
      Math.hypot(enemy.sprite.x - zombie.x, enemy.sprite.y - zombie.y),
    ).toBeGreaterThanOrEqual(contactPx() - 0.01);
    expect(zombie.x).toBe(100);
    expect(zombie.y).toBe(0);
  });

  it("leaves an enemy that already stands clear where it is", () => {
    const zombie = zombieAt(100, 0);
    const enemy = mockEnemyInstance({
      defId: "grunt",
      behavior: "meleeChaser",
      sprite: spriteStub(150, 0),
    });

    tickDefenseEnemies(tickHost([enemy], new Set([enemy.id]), [zombie]), 16);

    expect(enemy.sprite.x).toBe(150);
    expect(enemy.sprite.y).toBe(0);
  });

  it("keeps an enemy clear of a rock it was pushed toward", () => {
    const enemy = mockEnemyInstance({
      defId: "grunt",
      behavior: "meleeChaser",
      sprite: spriteStub(100, 0),
    });
    const rock = { x: 130, y: 0, w: 40, h: 40 };

    tickDefenseEnemies(
      {
        ...tickHost([enemy], new Set([enemy.id])),
        obstacleBlockers: [rock],
      },
      16,
    );

    expect(Math.abs(enemy.sprite.x - rock.x)).toBeGreaterThanOrEqual(
      rock.w / 2 +
        worldUnit(enemyCollisionBodyRadius("grunt"), registry) -
        0.01,
    );
  });

  it("does nothing on a field with no standing zombie", () => {
    const enemy = mockEnemyInstance({
      defId: "grunt",
      behavior: "meleeChaser",
      sprite: spriteStub(100, 0),
    });

    tickDefenseEnemies(tickHost([enemy], new Set([enemy.id])), 16);

    expect(enemy.sprite.x).toBe(100);
    expect(enemy.sprite.y).toBe(0);
  });
});
