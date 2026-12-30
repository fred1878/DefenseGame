import { describe, expect, it, vi } from "vitest";
import { resolveEnemyCombat } from "../../core/enemyTuning";
import { shippedEnemyCombat } from "../../test/shippedEnemyCombat";
import { mockEnemyInstance } from "../../test/testEnemyInstance";
import { updateArrowRainCombat } from "./arrowRainCombat";
import { updateCasterCombat } from "./casterCombat";
import { updateJavelineerCombat } from "./javelineerCombat";
import {
  createArrowRainCombatState,
  createJavelineerCombatState,
  createStructureCastState,
} from "./types";

function graphics() {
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
  return gfx;
}

function arrowEnemy() {
  const combatTuning = resolveEnemyCombat(
    "arrowRainArcher",
    shippedEnemyCombat("arrow_rain_archer"),
    "arrow_rain_archer",
  );
  return mockEnemyInstance({
    behavior: "arrowRainArcher",
    defId: "arrow_rain_archer",
    combatTuning,
    sprite: {
      x: 0,
      y: 0,
      setVelocity: vi.fn(),
      scene: {
        add: { graphics: vi.fn(() => graphics()) },
        registry: { get: () => undefined },
      },
    } as never,
  });
}

function casterEnemy() {
  const combatTuning = resolveEnemyCombat(
    "caster",
    shippedEnemyCombat("caster"),
    "caster",
  );
  return mockEnemyInstance({
    behavior: "caster",
    defId: "caster",
    combatTuning,
    sprite: {
      x: 0,
      y: 0,
      setVelocity: vi.fn(),
      scene: {
        add: { graphics: vi.fn(() => graphics()) },
        registry: { get: () => undefined },
        tweens: { add: vi.fn() },
      },
    } as never,
  });
}

function javelineerEnemy() {
  const combatTuning = resolveEnemyCombat(
    "javelineer",
    shippedEnemyCombat("javelineer"),
    "javelineer",
  );
  return mockEnemyInstance({
    behavior: "javelineer",
    defId: "javelineer",
    combatTuning,
    sprite: {
      x: 0,
      y: 0,
      setVelocity: vi.fn(),
      scene: { registry: { get: () => undefined } },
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

describe("ranged combat branch closure", () => {
  it("starts a volley windup for a non-player, non-wall target", () => {
    const enemy = arrowEnemy();
    enemy.arrowRain = createArrowRainCombatState();
    enemy.combat.phase = "idle";
    enemy.combat.cooldownMs = 0;
    const tune = enemy.combatTuning.arrowRain!;
    const mid = tune.preferredRangeWu;

    updateArrowRainCombat(
      enemy,
      {
        kind: "ally",
        x: mid,
        y: 0,
        radius: 12,
        damageable: {
          id: "a",
          hp: 10,
          maxHp: 10,
          alive: true,
          team: "ally",
        },
      } as never,
      enemy.arrowRain,
      16,
    );

    expect(enemy.combat.phase).toBe("windup");
    expect(enemy.arrowRain.telegraph).toBeUndefined();
  });

  it("uses the rime palette for a frost caster", () => {
    const enemy = casterEnemy();
    enemy.damageType = "frost";
    enemy.caster = createStructureCastState();
    const tune = enemy.combatTuning.caster!;

    updateCasterCombat(
      enemy,
      playerTarget(tune.preferredRangeWu, 0),
      enemy.caster,
      16,
      [],
    );

    expect(enemy.combat.phase).toBe("windup");
    expect(enemy.caster.telegraph).toBeDefined();
  });

  it("does not report a wall hit twice on an active javelin", () => {
    const enemy = javelineerEnemy();
    enemy.javelineer = createJavelineerCombatState();
    enemy.combat.phase = "active";
    enemy.combat.attackTargetKind = "wall";
    enemy.combat.hitThisSwing = true;
    enemy.javelineer.shotFired = false;
    const onWallHit = vi.fn();
    const wall = { kind: "wall" as const, x: 0, y: -160, radius: 8 };

    const result = updateJavelineerCombat(
      enemy,
      wall,
      enemy.javelineer,
      0,
      onWallHit,
    );

    expect(result.spawnJavelin).toBeDefined();
    expect(onWallHit).not.toHaveBeenCalled();
  });

  it("skips the javelin spawn for an active non-player target", () => {
    const enemy = javelineerEnemy();
    enemy.javelineer = createJavelineerCombatState();
    enemy.combat.phase = "active";
    enemy.combat.attackTargetKind = "ally" as never;
    enemy.javelineer.shotFired = false;

    const result = updateJavelineerCombat(
      enemy,
      playerTarget(160, 0),
      enemy.javelineer,
      0,
    );

    expect(result.spawnJavelin).toBeUndefined();
  });

  it("resolves a cast whose telegraph was cleared before the active frame", () => {
    const enemy = casterEnemy();
    enemy.caster = createStructureCastState();
    const tune = enemy.combatTuning.caster!;
    updateCasterCombat(
      enemy,
      playerTarget(tune.preferredRangeWu, 0),
      enemy.caster,
      16,
      [],
    );
    enemy.caster.telegraph = undefined;

    const result = updateCasterCombat(
      enemy,
      playerTarget(tune.preferredRangeWu, 0),
      enemy.caster,
      tune.windupMs,
      [],
    );

    expect(enemy.combat.phase).toBe("active");
    expect(result.hitPlayer).toBe(true);
  });
});
