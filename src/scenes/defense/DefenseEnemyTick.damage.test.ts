import { maxNavObstacleClearancePx } from "../../entities/entityPhysics";
import { describe, expect, it, vi } from "vitest";
import { DEFENSE_MAP } from "../../config/defense";
import type { Damageable } from "../../combat/rules/DamageSystem";
import { mockEnemyInstance } from "../../test/testEnemyInstance";
import { buildNavGrid } from "../../pathfinding/grid";
import { testChargerCombat } from "../../test/fixtures/inlineCombat";
import { setDebugInfiniteWallHp } from "../../debug/debugCombat";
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
    scene: {
      registry: { get: () => undefined },
    },
  };
  return stub as never;
}

function minimalTickHost(
  enemies: ReturnType<typeof mockEnemyInstance>[],
  playerHp = 100,
  control: { rooted?: boolean; stunned?: boolean } = {},
) {
  const playerDamageable: Damageable = {
    id: "p",
    hp: playerHp,
    maxHp: playerHp,
    alive: true,
    team: "player",
  };
  return {
    scene: {
      registry: { get: () => undefined },
    } as never,
    registry: { get: () => undefined } as never,
    navGrid: testNavGrid,
    enemies,
    enemyProjectiles: [],
    enemySpellStatus: {
      isStunned: () => control.stunned ?? false,
      isRooted: () => control.rooted ?? false,
    } as never,
    enemyPathGoals: new Map(),
    wallHp: 100,
    playerInvulnMs: 0,
    playerHurtbox: {
      x: 0,
      y: 0,
      radius: 14,
      damageable: playerDamageable,
    },
    nextProjectileId: (p: string) => p,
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

describe("tickDefenseEnemies held enemies", () => {
  it.each([
    ["rooted", { rooted: true }],
    ["stunned", { stunned: true }],
  ] as const)("drops knockback on a %s enemy", (_label, control) => {
    const enemy = mockEnemyInstance({
      behavior: "meleeChaser",
      sprite: spriteStub(0, 0),
    });
    enemy.knockbackVx = 180;
    enemy.knockbackVy = -40;

    tickDefenseEnemies(minimalTickHost([enemy], 100, control), 16);

    expect(enemy.knockbackVx).toBe(0);
    expect(enemy.knockbackVy).toBe(0);
    expect(enemy.sprite.setVelocity).toHaveBeenCalledWith(0, 0);
  });
});

describe("tickDefenseEnemies damage paths", () => {
  it("passes impact when a grunt melee arc hits the player", () => {
    const enemy = mockEnemyInstance({
      behavior: "meleeChaser",
      defId: "grunt",
      damage: 11,
      sprite: spriteStub(0, 0),
    });
    beginMeleeSwing(enemy);

    const onDamaged = vi.fn();
    const host = minimalTickHost([enemy]);
    host.playerHurtbox.x = 36;
    host.playerHurtbox.y = 0;
    host.playerHurtbox.damageable.onDamaged = onDamaged;

    tickDefenseEnemies(host, 16);

    expect(host.playerHurtbox.damageable.hp).toBeLessThan(100);
    expect(onDamaged).toHaveBeenCalledWith(
      11,
      expect.objectContaining({ type: "impact" }),
    );
  });

  it("uses a non-impact kit's authored damageType for its melee", () => {
    const enemy = mockEnemyInstance({
      behavior: "meleeChaser",
      defId: "grunt",
      damage: 11,
      damageType: "fire",
      sprite: spriteStub(0, 0),
    });
    beginMeleeSwing(enemy);

    const onDamaged = vi.fn();
    const host = minimalTickHost([enemy]);
    host.playerHurtbox.x = 36;
    host.playerHurtbox.y = 0;
    host.playerHurtbox.damageable.onDamaged = onDamaged;

    tickDefenseEnemies(host, 16);

    expect(onDamaged).toHaveBeenCalledWith(
      11,
      expect.objectContaining({ type: "fire" }),
    );
  });

  it("does not subtract wall HP when infinite-wall cheat is on", () => {
    const store: Record<string, unknown> = {};
    const reg = {
      get: (k: string) => store[k],
      set: (k: string, v: unknown) => {
        store[k] = v;
      },
    } as Phaser.Data.DataManager;
    setDebugInfiniteWallHp(reg, true);
    const enemy = mockEnemyInstance({
      behavior: "meleeChaser",
      defId: "grunt",
      sprite: spriteStub(0, 280),
    });
    enemy.combat.phase = "active";
    enemy.combat.phaseMs = 5;
    enemy.combat.hitThisSwing = false;
    enemy.combat.facing = Math.PI / 2;

    const onWallDamaged = vi.fn();
    const host = {
      ...minimalTickHost([enemy]),
      registry: reg,
      scene: { registry: reg } as Phaser.Scene,
      wallHp: 42,
      onWallDamaged,
    } as DefenseEnemyTickHost;
    host.playerHurtbox.x = 400;
    host.playerHurtbox.y = 400;

    const { wallHp } = tickDefenseEnemies(host, 16);
    expect(wallHp).toBe(42);
    expect(onWallDamaged).not.toHaveBeenCalled();
  });

  it("applies chargeDamage when charger touches player during dash", () => {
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

    const onDamaged = vi.fn();
    const host = minimalTickHost([enemy]);
    host.playerHurtbox.damageable.onDamaged = onDamaged;
    tickDefenseEnemies(host, 16);
    expect(host.playerHurtbox.damageable.hp).toBe(
      100 - testChargerCombat.chargeDamage,
    );
    expect(enemy.behaviorExtra.chargeHitThisDash).toBe(true);
    expect(onDamaged).toHaveBeenCalledWith(
      testChargerCombat.chargeDamage,
      expect.objectContaining({ type: "impact" }),
    );
  });
});
