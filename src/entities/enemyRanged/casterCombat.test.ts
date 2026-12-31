import { describe, expect, it, vi } from "vitest";
import { resolveEnemyCombat } from "../../core/enemyTuning";
import { shippedEnemyCombat } from "../../test/shippedEnemyCombat";
import { mockEnemyInstance } from "../../test/testEnemyInstance";
import { densestStructureCluster, updateCasterCombat } from "./casterCombat";
import { createStructureCastState } from "./types";

const combatTuning = resolveEnemyCombat(
  "caster",
  shippedEnemyCombat("caster"),
  "caster",
);
const tune = combatTuning.caster!;

function makeEnemy() {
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
  return mockEnemyInstance({
    behavior: "caster",
    defId: "caster",
    combatTuning,
    sprite: {
      x: 0,
      y: 0,
      setVelocity: vi.fn(),
      scene: {
        add: { graphics: vi.fn(() => gfx) },
        registry: { get: () => undefined },
        tweens: { add: vi.fn() },
      },
    } as never,
  });
}

function playerTarget(x: number, y: number) {
  return {
    kind: "player" as const,
    x,
    y,
    radius: 12,
    damageable: {
      id: "p",
      hp: 50,
      maxHp: 50,
      alive: true,
      team: "player" as const,
    },
  };
}

function wallTarget(y: number) {
  return { kind: "wall" as const, x: 0, y };
}

describe("densestStructureCluster", () => {
  it("picks the group with the most buildings", () => {
    const cluster = densestStructureCluster(
      [
        { uid: "a", x: 200, y: 0, radius: 10 },
        { uid: "b", x: 210, y: 10, radius: 10 },
        { uid: "c", x: 220, y: -10, radius: 10 },
        { uid: "d", x: 600, y: 0, radius: 10 },
      ],
      0,
      0,
      88,
      700,
    );
    expect(cluster).not.toBeNull();
    expect(cluster!.count).toBe(3);
    expect(cluster!.x).toBeCloseTo(210, 5);
    expect(cluster!.y).toBeCloseTo(0, 5);
  });

  it("breaks a tie with the cluster nearest the caster", () => {
    const cluster = densestStructureCluster(
      [
        { uid: "far", x: 300, y: 0, radius: 10 },
        { uid: "near", x: 120, y: 0, radius: 10 },
      ],
      0,
      0,
      88,
      700,
    );
    expect(cluster?.x).toBeCloseTo(120, 5);
    expect(cluster?.count).toBe(1);
  });

  it("returns null when every building is out of cast range", () => {
    expect(
      densestStructureCluster(
        [{ uid: "a", x: 900, y: 0, radius: 10 }],
        0,
        0,
        88,
        340,
      ),
    ).toBeNull();
  });
});

describe("updateCasterCombat", () => {
  const structures = [
    { uid: "a", x: 200, y: 0, radius: 20 },
    { uid: "b", x: 230, y: 10, radius: 20 },
  ];

  it("lands one blast on every building in the cluster", () => {
    const enemy = makeEnemy();
    enemy.caster = createStructureCastState();
    const onStructureHit = vi.fn();

    updateCasterCombat(
      enemy,
      playerTarget(210, 0),
      enemy.caster,
      16,
      structures,
    );
    expect(enemy.combat.phase).toBe("windup");
    expect(enemy.caster.telegraph).toBeDefined();
    expect(enemy.caster.hitsStructures).toBe(true);
    expect(onStructureHit).not.toHaveBeenCalled();

    updateCasterCombat(
      enemy,
      playerTarget(210, 0),
      enemy.caster,
      tune.windupMs,
      structures,
      onStructureHit,
    );
    expect(enemy.combat.phase).toBe("active");
    expect(onStructureHit).toHaveBeenCalledTimes(2);
    const amount = tune.damage * tune.structureDamageScale;
    expect(onStructureHit).toHaveBeenCalledWith("a", amount);
    expect(onStructureHit).toHaveBeenCalledWith("b", amount);
    // One landing flash per cast, on the active frame.
    const tweens = (
      enemy.sprite.scene as unknown as {
        tweens: { add: { mock: { calls: unknown[] } } };
      }
    ).tweens;
    expect(tweens.add.mock.calls).toHaveLength(1);

    // The blast resolves once per cast, not on every active frame.
    updateCasterCombat(
      enemy,
      playerTarget(210, 0),
      enemy.caster,
      16,
      structures,
      onStructureHit,
    );
    expect(onStructureHit).toHaveBeenCalledTimes(2);
    expect(tweens.add.mock.calls).toHaveLength(1);
  });

  it("hurts the player only when they stand in the zone", () => {
    const enemy = makeEnemy();
    enemy.caster = createStructureCastState();
    const farStructures = [{ uid: "a", x: -220, y: 0, radius: 20 }];
    updateCasterCombat(
      enemy,
      playerTarget(210, 0),
      enemy.caster,
      16,
      farStructures,
    );
    const blast = updateCasterCombat(
      enemy,
      playerTarget(210, 0),
      enemy.caster,
      tune.windupMs,
      farStructures,
    );
    expect(blast).toEqual({ hitPlayer: false, damage: 0 });
  });

  it("falls back to the player when no building is in range", () => {
    const enemy = makeEnemy();
    enemy.caster = createStructureCastState();
    updateCasterCombat(enemy, playerTarget(210, 0), enemy.caster, 16, []);
    expect(enemy.caster.hitsStructures).toBe(false);
    const blast = updateCasterCombat(
      enemy,
      playerTarget(210, 0),
      enemy.caster,
      tune.windupMs,
      [],
    );
    expect(blast).toEqual({ hitPlayer: true, damage: tune.damage });
  });

  it("chips the night wall when it has no buildings to hit", () => {
    const enemy = makeEnemy();
    enemy.caster = createStructureCastState();
    const onWallHit = vi.fn();
    updateCasterCombat(enemy, wallTarget(-210), enemy.caster, 16, []);
    updateCasterCombat(
      enemy,
      wallTarget(-210),
      enemy.caster,
      tune.windupMs,
      [],
      undefined,
      onWallHit,
    );
    expect(onWallHit).toHaveBeenCalledTimes(1);
  });

  it("releases the telegraph once the cast is over", () => {
    const enemy = makeEnemy();
    enemy.caster = createStructureCastState();
    updateCasterCombat(enemy, playerTarget(210, 0), enemy.caster, 16, []);
    const telegraph = enemy.caster.telegraph;
    updateCasterCombat(
      enemy,
      playerTarget(210, 0),
      enemy.caster,
      tune.windupMs,
      [],
    );
    updateCasterCombat(
      enemy,
      playerTarget(210, 0),
      enemy.caster,
      tune.activeMs,
      [],
    );
    expect(enemy.combat.phase).toBe("recovery");
    expect(telegraph?.gfx.destroy).toHaveBeenCalled();
    expect(enemy.caster.telegraph).toBeUndefined();
  });

  it("does not start a cast inside preferred range", () => {
    const enemy = makeEnemy();
    enemy.caster = createStructureCastState();
    const tooClose = tune.preferredRangeWu - tune.kiteBandSlackWu - 40;
    updateCasterCombat(enemy, playerTarget(tooClose, 0), enemy.caster, 16, []);
    expect(enemy.combat.phase).toBe("idle");
  });
});
