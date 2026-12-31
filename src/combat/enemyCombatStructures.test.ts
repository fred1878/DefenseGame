import { describe, expect, it, vi } from "vitest";
import { createStructureCastState } from "../entities/enemyRanged/types";
import { mockEnemyInstance } from "../test/testEnemyInstance";
import { type EnemyCombatTick, enemyCombatTick } from "./enemyCombatModules";

function sceneStub() {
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
  return {
    add: { graphics: vi.fn(() => gfx) },
    registry: { get: () => undefined },
    tweens: { add: vi.fn() },
  };
}

function playerTarget(x: number) {
  return {
    kind: "player" as const,
    x,
    y: 0,
    radius: 12,
    damageable: {
      id: "p",
      hp: 500,
      maxHp: 500,
      alive: true,
      team: "player" as const,
    },
  };
}

function contextFor(
  enemy: ReturnType<typeof mockEnemyInstance>,
  targetX: number,
  structureTargets: { uid: string; x: number; y: number; radius: number }[],
  damageStructure: (uid: string, amount: number) => void,
) {
  return {
    scene: enemy.sprite.scene,
    enemy,
    target: playerTarget(targetX),
    delta: 16,
    playerX: targetX,
    playerY: 0,
    playerRadius: 12,
    onWallHit: vi.fn(),
    nextProjectileId: (p: string) => p,
    addProjectile: vi.fn(),
    structureTargets,
    damageStructure,
  };
}

function buildingKitEnemy(kind: "caster" | "artillery") {
  const enemy = mockEnemyInstance({
    behavior: kind,
    defId: kind,
    sprite: {
      x: 0,
      y: 0,
      setVelocity: vi.fn(),
      scene: sceneStub(),
    } as never,
  });
  if (kind === "caster") enemy.caster = createStructureCastState();
  else enemy.artillery = createStructureCastState();
  return enemy;
}

describe("building kit combat modules", () => {
  it("lands a caster blast on the cluster and reports no player hit", () => {
    const tick: EnemyCombatTick = enemyCombatTick("caster");
    const enemy = buildingKitEnemy("caster");
    const kit = enemy.combatTuning.caster!;
    const damageStructure = vi.fn();
    // Standing at the edge of the gun's range keeps the player clear of the
    // zone, which lands on the buildings.
    const ctx = contextFor(
      enemy,
      300,
      [
        { uid: "a", x: 120, y: 0, radius: 20 },
        { uid: "b", x: 150, y: 10, radius: 20 },
      ],
      damageStructure,
    );

    expect(tick(ctx).damage).toBe(0);
    expect(enemy.combat.phase).toBe("windup");
    const hit = tick({ ...ctx, delta: kit.windupMs });
    expect(damageStructure).toHaveBeenCalledTimes(2);
    expect(hit.damage).toBe(0);
    expect(hit.critChancePct).toBe(kit.critChancePct);
  });

  it("reports the caster's spell damage when the player stands in the zone", () => {
    const tick = enemyCombatTick("caster");
    const enemy = buildingKitEnemy("caster");
    const kit = enemy.combatTuning.caster!;
    const ctx = contextFor(enemy, 230, [], vi.fn());
    tick(ctx);
    const hit = tick({ ...ctx, delta: kit.windupMs });
    expect(hit.damage).toBe(kit.damage);
  });

  it("skips the buildings outside the caster's zone", () => {
    const tick = enemyCombatTick("caster");
    const enemy = buildingKitEnemy("caster");
    const kit = enemy.combatTuning.caster!;
    const damageStructure = vi.fn();
    const ctx = contextFor(
      enemy,
      230,
      [
        { uid: "near", x: 120, y: 0, radius: 20 },
        { uid: "far", x: -300, y: 0, radius: 20 },
      ],
      damageStructure,
    );
    tick(ctx);
    tick({ ...ctx, delta: kit.windupMs });
    expect(damageStructure).toHaveBeenCalledTimes(1);
    expect(damageStructure).toHaveBeenCalledWith("near", expect.any(Number));
  });

  it("ticks the cooldown down between two casts", () => {
    const tick = enemyCombatTick("caster");
    const enemy = buildingKitEnemy("caster");
    const kit = enemy.combatTuning.caster!;
    const ctx = contextFor(enemy, 230, [], vi.fn());
    tick(ctx);
    tick({ ...ctx, delta: kit.windupMs });
    tick({ ...ctx, delta: kit.activeMs });
    tick({ ...ctx, delta: kit.recoveryMs });
    expect(enemy.combat.phase).toBe("idle");
    expect(enemy.combat.cooldownMs).toBe(kit.cooldownMs);
    tick(ctx);
    expect(enemy.combat.cooldownMs).toBe(kit.cooldownMs - 16);
  });

  it("lands one artillery shell on the nearest building", () => {
    const tick = enemyCombatTick("artillery");
    const enemy = buildingKitEnemy("artillery");
    const kit = enemy.combatTuning.artillery!;
    const damageStructure = vi.fn();
    const ctx = contextFor(
      enemy,
      230,
      [
        { uid: "near", x: 120, y: 0, radius: 20 },
        { uid: "far", x: 200, y: 0, radius: 20 },
      ],
      damageStructure,
    );

    tick(ctx);
    expect(enemy.combat.phase).toBe("windup");
    tick({ ...ctx, delta: kit.windupMs });
    expect(damageStructure).toHaveBeenCalledTimes(1);
    expect(damageStructure).toHaveBeenCalledWith(
      "near",
      kit.damage * kit.structureDamageScale,
    );
  });

  it("reports the shell damage when the player stands in the blast", () => {
    const tick = enemyCombatTick("artillery");
    const enemy = buildingKitEnemy("artillery");
    const kit = enemy.combatTuning.artillery!;
    const ctx = contextFor(enemy, 230, [], vi.fn());
    tick(ctx);
    const hit = tick({ ...ctx, delta: kit.windupMs });
    expect(hit.damage).toBe(kit.damage);
  });

  it("falls back to melee when the building kit state is missing", () => {
    // The kit rows carry no melee block; the fallback needs one to swing.
    const meleeTuning = mockEnemyInstance({
      behavior: "meleeChaser",
    }).combatTuning;
    for (const kind of ["caster", "artillery"] as const) {
      const tick = enemyCombatTick(kind);
      const enemy = mockEnemyInstance({
        behavior: kind,
        defId: kind,
        combatTuning: meleeTuning,
        sprite: {
          x: 0,
          y: 0,
          setVelocity: vi.fn(),
          scene: sceneStub(),
        } as never,
      });
      expect(tick(contextFor(enemy, 300, [], vi.fn())).damage).toBe(0);
    }
  });
});
