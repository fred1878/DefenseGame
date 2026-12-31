import type Phaser from "phaser";
import { describe, expect, it, vi } from "vitest";
import type { Damageable } from "../../combat/rules/DamageSystem";
import { EnemySpellStatusMap } from "../../combat/rules/enemySpellStatus";
import type { EnemyInstance } from "../../entities/Enemy";
import type { PlayerProjectile } from "../../entities/Projectile";
import type { Player } from "../../entities/Player";
import {
  type DefenseProjectileEnemyTarget,
  type DefenseProjectileTickHost,
  tickDefenseProjectiles,
} from "./DefenseProjectileTick";

/** A shield bearer target at `x` with the given block state. */
function bearer(
  x: number,
  over: { cooldownMs?: number; alive?: boolean; behavior?: string } = {},
): {
  target: DefenseProjectileEnemyTarget;
  extra: { shieldBlockCooldownMs: number };
} {
  const extra = { shieldBlockCooldownMs: over.cooldownMs ?? 0 };
  const damageable: Damageable = {
    id: "ward",
    hp: 20,
    maxHp: 20,
    alive: over.alive ?? true,
    team: "enemy",
  };
  const enemy = {
    behavior: over.behavior ?? "shieldBearer",
    damageable,
    combatTuning: { shield: { blockRadiusWu: 20, blockCooldownMs: 1300 } },
    behaviorExtra: extra,
    sprite: { x, y: 0 },
  } as unknown as EnemyInstance;
  return {
    target: {
      id: "ward",
      x,
      y: 0,
      radius: 20,
      damageable,
      sprite: { x, y: 0 } as Phaser.Physics.Arcade.Sprite,
      enemy,
    },
    extra,
  };
}

function shot(
  x: number,
  traveled = 10,
): { p: PlayerProjectile; destroy: ReturnType<typeof vi.fn> } {
  const scene = { registry: {}, time: { now: 0 } };
  const destroy = vi.fn();
  const sprite = {
    active: true,
    x,
    y: 0,
    texture: { key: "auto_shot" },
    scene,
    setActive: vi.fn().mockReturnThis(),
    setVisible: vi.fn().mockReturnThis(),
    setRotation: vi.fn(),
    destroy,
    body: {
      velocity: { x: 400, y: 0 },
      enable: true,
      stop: vi.fn(),
      setVelocity: vi.fn(),
    },
  };
  const p = {
    id: "pp",
    sprite,
    damage: 5,
    damageType: "physical",
    maxTravel: 1000,
    traveled,
    prevX: x - 10,
    prevY: 0,
  } as unknown as PlayerProjectile;
  return { p, destroy };
}

function mockHost(
  projectiles: PlayerProjectile[],
  targets: DefenseProjectileEnemyTarget[],
): DefenseProjectileTickHost & { flashNova: ReturnType<typeof vi.fn> } {
  const scene = { registry: {}, time: { now: 0 } } as unknown as Phaser.Scene;
  const flashNova = vi.fn();
  return {
    scene,
    registry: scene.registry,
    player: { sprite: { x: 0, y: 0 } } as unknown as Player,
    playerInvulnMs: 0,
    projectiles,
    enemyProjectiles: [],
    enemyTargets: () => targets,
    spellDamageMult: () => 1,
    wu: (n: number) => n,
    findEnemy: () => undefined,
    enemySpellStatus: new EnemySpellStatusMap(),
    flashNova,
  };
}

describe("shield bearer blocks player shots", () => {
  it("stops a shot on its path, sparks, and starts the block cooldown", () => {
    const { target, extra } = bearer(40);
    const { p, destroy } = shot(60);
    const host = mockHost([p], [target]);

    const result = tickDefenseProjectiles(host, 16);

    expect(destroy).toHaveBeenCalled();
    expect(extra.shieldBlockCooldownMs).toBe(1300);
    expect(host.flashNova).toHaveBeenCalledWith(60, 0, 20, {
      blastTextureKey: expect.any(String),
    });
    expect(result.projectiles).toHaveLength(0);
  });

  it("lets a shot through while its cooldown is running", () => {
    const { target } = bearer(40, { cooldownMs: 500 });
    const { p, destroy } = shot(60);
    const host = mockHost([p], [target]);

    const result = tickDefenseProjectiles(host, 16);

    expect(destroy).not.toHaveBeenCalled();
    expect(result.projectiles).toHaveLength(1);
  });

  it("ignores a shot whose path misses the radius, a dead bearer and another kind", () => {
    const far = bearer(400);
    const dead = bearer(40, { alive: false });
    const other = bearer(40, { behavior: "ward" });
    const { p, destroy } = shot(60);
    const host = mockHost([p], [far.target, dead.target, other.target]);

    const result = tickDefenseProjectiles(host, 16);

    expect(destroy).not.toHaveBeenCalled();
    expect(result.projectiles).toHaveLength(1);
  });

  it("ignores a bearer with no shield kit", () => {
    const { target } = bearer(40);
    (
      target.enemy as unknown as { combatTuning: { shield?: unknown } }
    ).combatTuning.shield = undefined;
    const { p, destroy } = shot(60);
    const host = mockHost([p], [target]);

    const result = tickDefenseProjectiles(host, 16);

    expect(destroy).not.toHaveBeenCalled();
    expect(result.projectiles).toHaveLength(1);
  });

  it("checks the bearer against a shot that has not moved yet", () => {
    const { target } = bearer(60);
    const { p, destroy } = shot(60, 0);
    const host = mockHost([p], [target]);

    tickDefenseProjectiles(host, 16);

    expect(destroy).toHaveBeenCalled();
  });
});

describe("shield block flash actor scale", () => {
  it.each([
    { scale: 0.5, blockRadiusWu: 20, expected: 10 },
    { scale: 0.75, blockRadiusWu: 20, expected: 15 },
    { scale: 1, blockRadiusWu: 20, expected: 20 },
    { scale: 0.5, blockRadiusWu: 2, expected: 3 },
    { scale: 0.75, blockRadiusWu: 2, expected: 4.5 },
    { scale: 1, blockRadiusWu: 2, expected: 6 },
  ])(
    "draws a $blockRadiusWu WU shield flash at scale $scale",
    ({ scale, blockRadiusWu, expected }) => {
      const { target } = bearer(60);
      (
        target.enemy as unknown as {
          combatTuning: { shield: { blockRadiusWu: number } };
        }
      ).combatTuning.shield.blockRadiusWu = blockRadiusWu;
      const { p } = shot(60, 0);
      const host = mockHost([p], [target]);
      host.wu = (n: number) => n * scale;

      tickDefenseProjectiles(host, 16);

      expect(host.flashNova).toHaveBeenCalledWith(60, 0, expected, {
        blastTextureKey: expect.any(String),
      });
    },
  );
});
