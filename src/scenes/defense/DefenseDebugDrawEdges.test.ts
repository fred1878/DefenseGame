import { describe, expect, it, vi } from "vitest";
import {
  setShowCombatRanges,
  setShowEnemyPaths,
  setShowHitboxes,
} from "../../debug/DebugState";
import {
  drawDefenseCombatDebug,
  drawDefenseEnemyPaths,
} from "./DefenseDebugDraw";

/** A registry that holds the debug flags the overlay reads. */
const registry = () => {
  const data = new Map<string, unknown>();
  return {
    get: (key: string) => data.get(key),
    set: (key: string, value: unknown) => {
      data.set(key, value);
      return undefined;
    },
  };
};

const hitboxDebug = () => ({
  clear: vi.fn(),
  clearSpellHits: vi.fn(),
  drawCircle: vi.fn(),
  drawMeleeArc: vi.fn(),
  drawProjectileBody: vi.fn(),
  drawProjectileBlastRadius: vi.fn(),
  drawObstacleRect: vi.fn(),
  drawSpellHitAreas: vi.fn(),
});

const rangeDebug = () => ({
  clear: vi.fn(),
  drawMeleeActivationRange: vi.fn(),
  drawMeleeMaxRange: vi.fn(),
  drawChargeDashLine: vi.fn(),
});

const pathDebug = () => ({
  clear: vi.fn(),
  drawObstacleZones: vi.fn(),
  drawEnemy: vi.fn(),
  drawAllyHold: vi.fn(),
});

const player = () =>
  ({
    sprite: { x: 50, y: 60, body: { center: { x: 50, y: 60 }, halfWidth: 10 } },
    strikeMode: () => "ranged",
    attackPhaseNow: "idle",
    meleeHitboxFacingRad: () => 0,
  }) as never;

/** A live melee enemy whose tuning carries no melee block. */
const enemy = (patch: Record<string, unknown> = {}) =>
  ({
    id: "e1",
    defId: "grunt",
    behavior: "meleeChaser",
    damageable: { alive: true },
    sprite: { x: 10, y: 20 },
    combat: { phase: "active", facing: 0 },
    combatTuning: {},
    behaviorExtra: { chargeActiveMs: 0, chargeWindupMs: 0 },
    nav: {},
    ...patch,
  }) as never;

describe("drawDefenseCombatDebug guards", () => {
  it("draws no boxes while only the combat ranges are on", () => {
    const reg = registry();
    setShowCombatRanges(reg as never, true);
    setShowHitboxes(reg as never, false);
    const hitbox = hitboxDebug();
    drawDefenseCombatDebug({
      registry: reg as never,
      rangeDebug: rangeDebug() as never,
      hitboxDebug: hitbox as never,
      player: player(),
      enemies: [],
      projectiles: [{ sprite: { active: true, x: 1, y: 2 } }] as never,
      enemyProjectiles: [
        { sprite: { active: true, x: 1, y: 2 }, spellBehavior: "aoe_on_hit" },
      ] as never,
      obstacleBlockers: [],
      wu: (n: number) => n,
      delta: 16,
    });
    expect(hitbox.drawProjectileBody).not.toHaveBeenCalled();
    expect(hitbox.drawProjectileBlastRadius).not.toHaveBeenCalled();
  });

  it("rings only the shells that blast, at their aim point", () => {
    const reg = registry();
    setShowHitboxes(reg as never, true);
    const hitbox = hitboxDebug();
    drawDefenseCombatDebug({
      registry: reg as never,
      rangeDebug: rangeDebug() as never,
      hitboxDebug: hitbox as never,
      player: player(),
      enemies: [],
      projectiles: [],
      enemyProjectiles: [
        {
          sprite: { active: true, x: 1, y: 2 },
          spellBehavior: "aoe_on_hit",
          blastRadiusWu: 10,
          lobAimX: 5,
          lobAimY: 6,
        },
        {
          sprite: { active: true, x: 11, y: 12 },
          spellBehavior: "aoe_on_hit",
          blastRadiusWu: 20,
        },
        {
          sprite: { active: true, x: 3, y: 4 },
          spellBehavior: "aoe_on_hit",
        },
        { sprite: { active: true, x: 7, y: 8 }, spellBehavior: "straight" },
        { sprite: { active: false, x: 9, y: 9 }, spellBehavior: "aoe_on_hit" },
      ] as never,
      obstacleBlockers: [],
      wu: (n: number) => n,
      delta: 16,
    });
    expect(hitbox.drawProjectileBlastRadius.mock.calls).toEqual([
      [5, 6, 10],
      [11, 12, 20],
    ]);
    expect(hitbox.drawProjectileBody).toHaveBeenCalledTimes(4);
  });

  it("skips the melee rings when the tuning has no melee block", () => {
    const reg = registry();
    setShowHitboxes(reg as never, true);
    setShowCombatRanges(reg as never, true);
    const hitbox = hitboxDebug();
    const range = rangeDebug();
    drawDefenseCombatDebug({
      registry: reg as never,
      rangeDebug: range as never,
      hitboxDebug: hitbox as never,
      player: player(),
      enemies: [enemy()],
      projectiles: [],
      enemyProjectiles: [],
      obstacleBlockers: [],
      wu: (n: number) => n,
      delta: 16,
    });
    // One activation ring for the player, none for the enemy.
    expect(range.drawMeleeActivationRange).toHaveBeenCalledTimes(1);
    expect(hitbox.drawMeleeArc).not.toHaveBeenCalled();
    expect(hitbox.drawCircle).toHaveBeenCalled();
  });
});

describe("drawDefenseEnemyPaths", () => {
  it("skips dead enemies and enemies with no goal", () => {
    const reg = registry();
    setShowEnemyPaths(reg as never, true);
    const debug = pathDebug();
    drawDefenseEnemyPaths({
      registry: reg as never,
      pathDebug: debug as never,
      navGrid: {} as never,
      obstacleBlockers: [],
      enemies: [
        enemy({ id: "dead", damageable: { alive: false } }),
        enemy({ id: "nogoal" }),
        enemy({ id: "wall", nav: { breach: { uid: "u1" } } }),
        enemy({ id: "plain" }),
      ],
      enemyPathGoals: new Map([
        ["wall", { targetKind: "wall" as const, x: 1, y: 2 }],
        ["plain", { targetKind: "player" as const, x: 3, y: 4 }],
      ]),
    });
    expect(debug.drawEnemy).toHaveBeenCalledTimes(2);
    // The breach target has no structure rect on this host.
    expect(debug.drawEnemy.mock.calls[0]?.[4]).toBeUndefined();
    expect(debug.drawAllyHold).not.toHaveBeenCalled();
  });

  it("draws one line per ally hold when the host supplies them", () => {
    const reg = registry();
    setShowEnemyPaths(reg as never, true);
    const debug = pathDebug();
    const hold = { allyId: "a1", x: 1, y: 2, targetId: "e1" };
    drawDefenseEnemyPaths({
      registry: reg as never,
      pathDebug: debug as never,
      navGrid: {} as never,
      obstacleBlockers: [],
      enemies: [],
      enemyPathGoals: new Map(),
      allyHolds: [hold] as never,
    });
    expect(debug.drawAllyHold).toHaveBeenCalledWith(hold);
  });
});
