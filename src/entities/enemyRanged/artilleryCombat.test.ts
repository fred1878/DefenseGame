import { describe, expect, it, vi } from "vitest";
import { resolveEnemyCombat } from "../../core/enemyTuning";
import { shippedEnemyCombat } from "../../test/shippedEnemyCombat";
import { mockEnemyInstance } from "../../test/testEnemyInstance";
import { nearestStructure, updateArtilleryCombat } from "./artilleryCombat";
import { createStructureCastState } from "./types";

const combatTuning = resolveEnemyCombat(
  "artillery",
  shippedEnemyCombat("artillery"),
  "artillery",
);
const tune = combatTuning.artillery!;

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
    behavior: "artillery",
    defId: "artillery",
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

describe("nearestStructure", () => {
  it("picks the building closest to the gun inside its range", () => {
    const near = nearestStructure(
      [
        { uid: "far", x: 300, y: 0, radius: 10 },
        { uid: "near", x: 120, y: 0, radius: 10 },
      ],
      0,
      0,
      400,
    );
    expect(near?.uid).toBe("near");
  });

  it("returns null when every building is out of range", () => {
    expect(
      nearestStructure([{ uid: "a", x: 900, y: 0, radius: 10 }], 0, 0, 530),
    ).toBeNull();
  });
});

describe("updateArtilleryCombat", () => {
  const nearAt = tune.preferredRangeWu;
  const structures = [
    { uid: "a", x: nearAt, y: 0, radius: 20 },
    { uid: "b", x: nearAt + 1200, y: 0, radius: 20 },
  ];

  it("lands one shell on the nearest building", () => {
    const enemy = makeEnemy();
    enemy.artillery = createStructureCastState();
    const onStructureHit = vi.fn();

    updateArtilleryCombat(
      enemy,
      playerTarget(nearAt, 0),
      enemy.artillery,
      16,
      structures,
    );
    expect(enemy.combat.phase).toBe("windup");
    expect(enemy.artillery.telegraph).toBeDefined();
    expect(enemy.artillery.hitsStructures).toBe(true);
    expect(onStructureHit).not.toHaveBeenCalled();

    updateArtilleryCombat(
      enemy,
      playerTarget(nearAt, 0),
      enemy.artillery,
      tune.windupMs,
      structures,
      onStructureHit,
    );
    expect(enemy.combat.phase).toBe("active");
    expect(onStructureHit).toHaveBeenCalledTimes(1);
    expect(onStructureHit).toHaveBeenCalledWith(
      "a",
      tune.damage * tune.structureDamageScale,
    );
    // One landing flash per shot, on the active frame.
    const tweens = (
      enemy.sprite.scene as unknown as {
        tweens: { add: { mock: { calls: unknown[] } } };
      }
    ).tweens;
    expect(tweens.add.mock.calls).toHaveLength(1);

    updateArtilleryCombat(
      enemy,
      playerTarget(nearAt, 0),
      enemy.artillery,
      16,
      structures,
      onStructureHit,
    );
    expect(onStructureHit).toHaveBeenCalledTimes(1);
    expect(tweens.add.mock.calls).toHaveLength(1);
  });

  it("lands the shell on one building, not its neighbours", () => {
    const enemy = makeEnemy();
    enemy.artillery = createStructureCastState();
    const onStructureHit = vi.fn();
    const neighbours = [
      { uid: "a", x: nearAt, y: 0, radius: 20 },
      { uid: "b", x: nearAt + 60, y: 0, radius: 20 },
    ];
    updateArtilleryCombat(
      enemy,
      playerTarget(nearAt, 0),
      enemy.artillery,
      16,
      neighbours,
    );
    updateArtilleryCombat(
      enemy,
      playerTarget(nearAt, 0),
      enemy.artillery,
      tune.windupMs,
      neighbours,
      onStructureHit,
    );
    expect(onStructureHit).toHaveBeenCalledTimes(1);
    expect(onStructureHit).toHaveBeenCalledWith(
      "a",
      tune.damage * tune.structureDamageScale,
    );
  });

  it("hurts the player only when they stand in the blast", () => {
    const enemy = makeEnemy();
    enemy.artillery = createStructureCastState();
    const farStructures = [{ uid: "a", x: -nearAt, y: 0, radius: 20 }];
    updateArtilleryCombat(
      enemy,
      playerTarget(nearAt, 0),
      enemy.artillery,
      16,
      farStructures,
    );
    const blast = updateArtilleryCombat(
      enemy,
      playerTarget(nearAt, 0),
      enemy.artillery,
      tune.windupMs,
      farStructures,
    );
    expect(blast).toEqual({ hitPlayer: false, damage: 0 });
  });

  it("falls back to the player when no building is in range", () => {
    const enemy = makeEnemy();
    enemy.artillery = createStructureCastState();
    updateArtilleryCombat(
      enemy,
      playerTarget(nearAt, 0),
      enemy.artillery,
      16,
      [],
    );
    expect(enemy.artillery.hitsStructures).toBe(false);
    const blast = updateArtilleryCombat(
      enemy,
      playerTarget(nearAt, 0),
      enemy.artillery,
      tune.windupMs,
      [],
    );
    expect(blast).toEqual({ hitPlayer: true, damage: tune.damage });
  });

  it("chips the night wall when it has no buildings to hit", () => {
    const enemy = makeEnemy();
    enemy.artillery = createStructureCastState();
    const onWallHit = vi.fn();
    updateArtilleryCombat(enemy, wallTarget(-nearAt), enemy.artillery, 16, []);
    updateArtilleryCombat(
      enemy,
      wallTarget(-nearAt),
      enemy.artillery,
      tune.windupMs,
      [],
      undefined,
      onWallHit,
    );
    expect(onWallHit).toHaveBeenCalledTimes(1);
  });

  it("releases the telegraph once the shot is over", () => {
    const enemy = makeEnemy();
    enemy.artillery = createStructureCastState();
    updateArtilleryCombat(
      enemy,
      playerTarget(nearAt, 0),
      enemy.artillery,
      16,
      [],
    );
    const telegraph = enemy.artillery.telegraph;
    updateArtilleryCombat(
      enemy,
      playerTarget(nearAt, 0),
      enemy.artillery,
      tune.windupMs,
      [],
    );
    updateArtilleryCombat(
      enemy,
      playerTarget(nearAt, 0),
      enemy.artillery,
      tune.activeMs,
      [],
    );
    expect(enemy.combat.phase).toBe("recovery");
    expect(telegraph?.gfx.destroy).toHaveBeenCalled();
    expect(enemy.artillery.telegraph).toBeUndefined();
  });

  it("does not fire inside preferred range", () => {
    const enemy = makeEnemy();
    enemy.artillery = createStructureCastState();
    const tooClose = tune.preferredRangeWu - tune.kiteBandSlackWu - 40;
    updateArtilleryCombat(
      enemy,
      playerTarget(tooClose, 0),
      enemy.artillery,
      16,
      [],
    );
    expect(enemy.combat.phase).toBe("idle");
  });
});
