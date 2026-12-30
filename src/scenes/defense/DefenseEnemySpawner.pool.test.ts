import { describe, expect, it, vi } from "vitest";
import { playerWeaponHit } from "../../combat/rules/DamageSystem";
import type { DataStore, EnemyDef } from "../../core/data/DataStore";
import { fakeGameObject } from "../../test/fakeScene";
import { enemyTally, resetEnemyTally } from "../../e2e/enemyTally";
import { shippedEnemyCombat } from "../../test/shippedEnemyCombat";
import {
  poolDefenseEnemy,
  retireDefenseEnemy,
  spawnDefenseEnemyAt,
  type DefenseEnemySpawnerHost,
} from "./DefenseEnemySpawner";

const gruntDef: EnemyDef = {
  behavior: "meleeChaser",
  hp: 20,
  speedWu: 60,
  damage: 5,
  damageType: "impact",
  weight: 100,
  challengeRating: 1,
  textureKey: "enemy_grunt",
  displayName: "Grunt",
  bodyRadiusWu: 14,
  combat: shippedEnemyCombat("grunt"),
};

function mockHost() {
  const enemies: import("../../entities/Enemy").EnemyInstance[] = [];
  const enemyGroup = { add: vi.fn(), remove: vi.fn() };
  const handlers = new Map<string, (...args: unknown[]) => void>();
  const scene = {
    registry: { get: () => undefined },
    tweens: {
      killTweensOf: vi.fn(),
      add: vi.fn((cfg: { onComplete?: () => void }) => {
        cfg.onComplete?.();
      }),
    },
    // No enemy animations registered: a sheeted spawn skips `play`.
    anims: { exists: () => false },
    physics: {
      add: {
        sprite: vi.fn(() => {
          const sprite = {
            texture: { key: "enemy_grunt_s" },
            scene,
            displayWidth: 64,
            displayHeight: 64,
            setDisplaySize: vi.fn(),
            setCircle: vi.fn(),
            setDepth: vi.fn(),
            setInteractive: vi.fn(),
            removeAllListeners: vi.fn((event: string) => {
              handlers.delete(event);
            }),
            on: vi.fn((event: string, fn: (...args: unknown[]) => void) => {
              handlers.set(event, fn);
            }),
            setTexture: vi.fn(),
            setPosition: vi.fn(),
            setVelocity: vi.fn(),
            clearTint: vi.fn(),
            setAlpha: vi.fn(),
            setBounce: vi.fn(),
            setCollideWorldBounds: vi.fn(),
            setActive: vi.fn().mockReturnThis(),
            setVisible: vi.fn().mockReturnThis(),
            body: {
              reset: vi.fn(),
              enable: true,
              pushable: true,
              setVelocity: vi.fn(),
              setFriction: vi.fn(),
              stop: vi.fn(),
            },
          };
          return sprite;
        }),
      },
    },
    add: {
      text: vi.fn(() => ({
        setOrigin: vi.fn().mockReturnThis(),
        setText: vi.fn(),
      })),
      graphics: vi.fn(() => ({
        clear: vi.fn(),
        fillStyle: vi.fn().mockReturnThis(),
        fillRect: vi.fn().mockReturnThis(),
        lineStyle: vi.fn().mockReturnThis(),
        strokeRect: vi.fn().mockReturnThis(),
      })),
      container: vi.fn(() => ({
        setDepth: vi.fn().mockReturnThis(),
        setScale: vi.fn().mockReturnThis(),
        setPosition: vi.fn().mockReturnThis(),
        setAlpha: vi.fn().mockReturnThis(),
        setVisible: vi.fn().mockReturnThis(),
      })),
    },
  } as unknown as Phaser.Scene;

  return {
    scene,
    dataStore: { enemies: { grunt: gruntDef } } as unknown as DataStore,
    enemies,
    enemyGroup: enemyGroup as unknown as Phaser.Physics.Arcade.Group,
    hooks: { onRemovedFromPlay: vi.fn(), onFocusEnemy: vi.fn() },
    handlers,
  };
}

describe("spawnDefenseEnemyAt pool", () => {
  it("reuses pooled enemy shells after death", () => {
    const host = mockHost();
    spawnDefenseEnemyAt(host, 0, 0, gruntDef, "grunt");
    expect(host.enemies).toHaveLength(1);
    const firstSprite = host.enemies[0]!.sprite;

    const dead = host.enemies[0]!;
    dead.damageable.alive = false;
    dead.damageable.onDeath?.(playerWeaponHit(1, "impact", "melee"));
    host.enemies.length = 0;
    // Death retires the shell; leaving the live list returns it to the pool.
    poolDefenseEnemy(host, dead);
    expect(dead.sprite.setActive).toHaveBeenCalledWith(false);
    expect(dead.nameplate.container.setVisible).toHaveBeenCalledWith(false);

    spawnDefenseEnemyAt(host, 10, 10, gruntDef, "grunt");
    expect(host.enemies).toHaveLength(1);
    expect(host.enemies[0]!.sprite).toBe(firstSprite);
    expect(host.enemies[0]!.damageable.alive).toBe(true);
  });

  it("counts a wave body in the e2e tally when e2e is on", () => {
    vi.stubEnv("VITE_E2E", "true");
    try {
      const host = mockHost();
      resetEnemyTally();
      spawnDefenseEnemyAt(host, 0, 0, gruntDef, "grunt");
      expect(enemyTally().grunt?.spawned).toBe(1);
      // A splitter's child is not a body the wave paid for.
      spawnDefenseEnemyAt(
        host,
        10,
        10,
        gruntDef,
        "grunt",
        undefined,
        null,
        false,
      );
      expect(enemyTally().grunt?.spawned).toBe(1);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("pools a dead shell only after it leaves the live list", () => {
    const host = mockHost();
    spawnDefenseEnemyAt(host, 0, 0, gruntDef, "grunt");
    const first = host.enemies[0]!;
    first.damageable.alive = false;
    first.damageable.onDeath?.(playerWeaponHit(1, "impact", "melee"));

    // Still listed, so the next spawn must build a fresh shell.
    spawnDefenseEnemyAt(host, 10, 10, gruntDef, "grunt");
    expect(host.enemies[0]).toBe(first);
    expect(host.enemies[1]!.sprite).not.toBe(first.sprite);

    // Once it leaves the list and is pooled, that shell is reused.
    host.enemies.splice(0, 1);
    poolDefenseEnemy(host, first);
    spawnDefenseEnemyAt(host, 20, 20, gruntDef, "grunt");
    expect(host.enemies[1]!.sprite).toBe(first.sprite);
  });

  it("skips a pooled shell that is somehow still listed", () => {
    const host = mockHost();
    spawnDefenseEnemyAt(host, 0, 0, gruntDef, "grunt");
    const listed = host.enemies[0]!;
    // Force the state the release order is meant to prevent.
    poolDefenseEnemy(host, listed);

    spawnDefenseEnemyAt(host, 10, 10, gruntDef, "grunt");
    expect(host.enemies).toHaveLength(2);
    expect(host.enemies[1]).not.toBe(listed);
  });

  it("retires an enemy whose sprite has no physics body", () => {
    const host = mockHost();
    spawnDefenseEnemyAt(host, 0, 0, gruntDef, "grunt");
    const enemy = host.enemies[0]!;
    // A body-less sprite (a decal-only shell) must still retire cleanly.
    (enemy.sprite as unknown as { body: null }).body = null;

    expect(() => retireDefenseEnemy(host, enemy)).not.toThrow();
    expect(enemy.sprite.setActive).toHaveBeenCalledWith(false);
    expect(host.enemyGroup.remove).toHaveBeenCalledWith(enemy.sprite);
  });

  it("focuses the enemy when its sprite is tapped", () => {
    const host = mockHost();
    spawnDefenseEnemyAt(host, 0, 0, gruntDef, "grunt");
    const enemy = host.enemies[0]!;
    const onTap = host.handlers.get("pointerdown");
    expect(onTap).toBeTypeOf("function");
    const stopPropagation = vi.fn();
    onTap!({}, 0, 0, { stopPropagation });

    expect(host.hooks.onFocusEnemy).toHaveBeenCalledWith(enemy.id);
    expect(stopPropagation).toHaveBeenCalledTimes(1);
  });

  it("recycles a playing swing when a reconfigured pooled enemy dies", () => {
    const host = mockHost();
    const def: EnemyDef = {
      ...gruntDef,
      combat: {
        ...gruntDef.combat,
        melee: { ...gruntDef.combat.melee!, fxRecycleOnDeath: true },
      },
    };

    spawnDefenseEnemyAt(host, 0, 0, def, "grunt");
    const shell = host.enemies[0]!;
    shell.damageable.onDeath?.(playerWeaponHit(1, "impact", "melee"));
    host.enemies.length = 0;
    poolDefenseEnemy(host, shell);

    spawnDefenseEnemyAt(host, 10, 10, def, "grunt");
    const respawned = host.enemies[0]!;
    expect(respawned).toBe(shell);
    expect(respawned.combat.slashFxSprites.size).toBe(0);

    const fx = fakeGameObject("sprite");
    respawned.combat.slashFxSprites.add(fx as never);
    respawned.damageable.onDeath?.(playerWeaponHit(1, "impact", "melee"));

    expect(respawned.combat.slashFxSprites.size).toBe(0);
    expect(fx.last("setVisible")).toEqual([false]);
  });
});

describe("spawnDefenseEnemyAt death hooks", () => {
  const splitKit = { count: 2, hpPct: 0.25, radiusWu: 26, maxDepth: 1 };

  it("breaks a splitter into its children when it dies", () => {
    const host = mockHost();
    const splitter: EnemyDef = {
      ...gruntDef,
      behavior: "meleeChaser",
      combat: { ...gruntDef.combat, split: splitKit },
    };
    spawnDefenseEnemyAt(host, 0, 0, splitter, "splitter");
    expect(host.enemies).toHaveLength(1);

    const parent = host.enemies[0]!;
    parent.damageable.alive = false;
    parent.damageable.onDeath?.(playerWeaponHit(1, "impact", "melee"));

    // Two children join the live list around the death spot.
    expect(host.enemies).toHaveLength(3);
    for (const child of host.enemies.slice(1)) {
      expect(child.damageable.maxHp).toBe(5);
    }
  });

  it("applies the host spawn scale before the enemy is built", () => {
    const host: DefenseEnemySpawnerHost = mockHost();
    host.scaleSpawnDef = (def) => ({ ...def, damage: 1 });
    spawnDefenseEnemyAt(host, 0, 0, gruntDef, "grunt");
    expect(host.enemies[0]!.damage).toBe(1);
  });

  it("fires the elite death blast for a volatile elite", () => {
    const host = mockHost() as ReturnType<typeof mockHost> & {
      onEliteDeathBlast?: (enemy: unknown, def: EnemyDef) => void;
    };
    host.onEliteDeathBlast = vi.fn();
    const volatile: EnemyDef = { ...gruntDef, eliteModifier: "volatile" };
    spawnDefenseEnemyAt(host, 0, 0, volatile, "grunt");

    const enemy = host.enemies[0]!;
    enemy.damageable.alive = false;
    enemy.damageable.onDeath?.(playerWeaponHit(1, "impact", "melee"));

    expect(host.onEliteDeathBlast).toHaveBeenCalledTimes(1);
    expect(host.onEliteDeathBlast).toHaveBeenCalledWith(enemy, volatile);
  });
});
