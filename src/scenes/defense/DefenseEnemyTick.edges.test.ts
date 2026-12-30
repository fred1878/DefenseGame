import { describe, expect, it, vi } from "vitest";
import { DEFENSE_MAP } from "../../config/defense";
import type { Damageable } from "../../combat/rules/DamageSystem";
import { mockEnemyInstance } from "../../test/testEnemyInstance";
import { buildNavGrid } from "../../pathfinding/grid";
import { maxNavObstacleClearancePx } from "../../entities/entityPhysics";
import { setDebugDisablePlayerAggro } from "../../debug/debugCombat";
import { useDefenseMap } from "../../test/defenseMapFixture";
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

function damageable(team: Damageable["team"], hp = 100): Damageable {
  return { id: team, hp, maxHp: hp, alive: true, team };
}

function tickHost(
  enemies: ReturnType<typeof mockEnemyInstance>[],
  registry: {
    get: (k: string) => unknown;
    set: (k: string, v: unknown) => void;
  },
) {
  return {
    scene: { registry } as never,
    registry: registry as never,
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
      x: 40,
      y: 0,
      radius: 14,
      damageable: damageable("player"),
    },
    nextProjectileId: (p: string) => p,
  } as unknown as DefenseEnemyTickHost;
}

function registryStub() {
  const store: Record<string, unknown> = {};
  return {
    get: (k: string) => store[k],
    set: (k: string, v: unknown) => {
      store[k] = v;
    },
  };
}

function beginMeleeSwing(enemy: ReturnType<typeof mockEnemyInstance>): void {
  enemy.combat.phase = "active";
  enemy.combat.phaseMs = 5;
  enemy.combat.hitThisSwing = false;
  enemy.combat.attackTargetKind = "player";
  enemy.combat.facing = 0;
  enemy.combat.slashFxShown = true;
}

describe("tickDefenseEnemies aggro choice", () => {
  it("ignores the hero and falls back to the hero when no ally is alive", () => {
    const registry = registryStub();
    setDebugDisablePlayerAggro(registry as never, true);
    const enemy = mockEnemyInstance({
      behavior: "meleeChaser",
      defId: "grunt",
      damage: 11,
      sprite: spriteStub(0, 0),
    });
    beginMeleeSwing(enemy);
    const host = tickHost([enemy], registry);
    host.allies = [
      {
        id: "z1",
        x: 20,
        y: 0,
        radius: 10,
        damageable: { ...damageable("ally"), alive: false },
      },
    ];

    tickDefenseEnemies(host, 16);

    // The dead ally is skipped and the hero is not a target, so the swing lands
    // on the fallback hero body and is then ignored by the aggro guard.
    expect(host.playerHurtbox.damageable.hp).toBe(100);
  });
});

describe("tickDefenseEnemies ally targets", () => {
  it("lands the swing on a nearer risen ally, not the hero", () => {
    const registry = registryStub();
    const enemy = mockEnemyInstance({
      behavior: "meleeChaser",
      defId: "grunt",
      damage: 11,
      sprite: spriteStub(0, 0),
    });
    beginMeleeSwing(enemy);
    const host = tickHost([enemy], registry);
    const ally = {
      id: "z1",
      x: 20,
      y: 0,
      radius: 10,
      damageable: damageable("ally"),
    };
    host.allies = [ally];
    host.swingAllies = [ally];

    tickDefenseEnemies(host, 16);

    expect(ally.damageable.hp).toBeLessThan(100);
    expect(host.playerHurtbox.damageable.hp).toBeLessThan(100);
  });

  it("lands the arc pass on a second ally standing in the swing", () => {
    const registry = registryStub();
    const enemy = mockEnemyInstance({
      behavior: "meleeChaser",
      defId: "grunt",
      damage: 11,
      sprite: spriteStub(0, 0),
    });
    beginMeleeSwing(enemy);
    const host = tickHost([enemy], registry);
    const ally = {
      id: "z1",
      x: 20,
      y: 0,
      radius: 10,
      damageable: damageable("ally"),
    };
    const second = {
      id: "z2",
      x: 30,
      y: 0,
      radius: 10,
      damageable: damageable("ally"),
    };
    host.allies = [ally];
    host.swingAllies = [ally, second];
    const damageAlly = vi.fn();
    host.damageAlly = damageAlly;

    tickDefenseEnemies(host, 16);

    expect(damageAlly).toHaveBeenCalledWith("z2", 11, expect.anything(), "e");
  });

  it("runs the swing with no ally list to sweep", () => {
    const registry = registryStub();
    const enemy = mockEnemyInstance({
      behavior: "meleeChaser",
      defId: "grunt",
      damage: 11,
      sprite: spriteStub(0, 0),
    });
    beginMeleeSwing(enemy);
    const host = tickHost([enemy], registry);
    const damageAlly = vi.fn();
    host.damageAlly = damageAlly;

    tickDefenseEnemies(host, 16);

    expect(damageAlly).not.toHaveBeenCalled();
  });

  it("skips the target itself, a dead ally and an ally outside the arc", () => {
    const registry = registryStub();
    const enemy = mockEnemyInstance({
      behavior: "meleeChaser",
      defId: "grunt",
      damage: 11,
      sprite: spriteStub(0, 0),
    });
    beginMeleeSwing(enemy);
    const host = tickHost([enemy], registry);
    const ally = {
      id: "z1",
      x: 20,
      y: 0,
      radius: 10,
      damageable: damageable("ally"),
    };
    const dead = {
      id: "z2",
      x: 22,
      y: 0,
      radius: 10,
      damageable: { ...damageable("ally"), alive: false },
    };
    const behind = {
      id: "z3",
      x: -40,
      y: 0,
      radius: 10,
      damageable: damageable("ally"),
    };
    host.allies = [ally];
    host.swingAllies = [ally, dead, behind];
    const damageAlly = vi.fn();
    host.damageAlly = damageAlly;

    tickDefenseEnemies(host, 16);

    expect(damageAlly).not.toHaveBeenCalled();
  });
});
