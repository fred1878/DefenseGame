import { beforeEach, describe, expect, it } from "vitest";
import { enemyCollisionBodyRadius } from "../../entities/entityPhysics";
import type { EnemyInstance } from "../../entities/Enemy";
import { emptyAbilities } from "../../talents/talentAbilities";
import {
  meleeHitMultiplier,
  resetTalentCombat,
  setTalentAbilities,
} from "../../talents/talentCombat";
import { mockEnemyInstance } from "../../test/testEnemyInstance";
import {
  applyTalentWeaponHit,
  clearCrushingBlows,
  tickCrushingBlows,
} from "./talentWeaponHits";

/** Authored world units as pixels: the geometry is what matters here. */
const wu = (n: number) => n;
/** Contact reach of two grunt bodies. */
const CONTACT = enemyCollisionBodyRadius("grunt") * 2;

function enemy(id: string, x: number, y: number): EnemyInstance {
  return mockEnemyInstance({
    behavior: "meleeChaser",
    defId: "grunt",
    id,
    sprite: { x, y } as never,
    damageable: { id, hp: 100, maxHp: 100, alive: true, team: "enemy" },
  });
}

beforeEach(() => {
  clearCrushingBlows();
  resetTalentCombat();
  setTalentAbilities({
    ...emptyAbilities(),
    heavyBlow: { chancePct: 100, multiplier: 1.7 },
    crushingBlow: { knockbackPct: 100 },
  });
});

describe("Crushing Blow flight", () => {
  it("hurts only the bodies the thrown enemy reaches as it flies", () => {
    const thrown = enemy("thrown", 100, 0);
    thrown.knockbackVx = 200; // thrown east
    const ahead = enemy("ahead", 100 + CONTACT - 1, 0);
    const behind = enemy("behind", 100 - CONTACT + 1, 0);
    const farAhead = enemy("far", 100 + CONTACT * 4, 0);
    const enemies = [thrown, ahead, behind, farAhead];
    const host = {
      enemies,
      playerX: 0,
      playerY: 0,
      playerRangePx: 90,
      status: { applyStun: () => undefined } as never,
      nowMs: 0,
      wu,
      grantInvuln: () => undefined,
      rng: () => 1,
    };

    // The heavy blow lands and throws the target: nothing is hurt yet.
    meleeHitMultiplier(0, () => 0);
    applyTalentWeaponHit(host, {
      enemyId: "thrown",
      damage: 40,
      source: "melee",
    });
    expect(enemies.map((e) => e.damageable.hp)).toEqual([100, 100, 100, 100]);

    // One frame later the body is in contact with the one ahead of it only.
    tickCrushingBlows({ enemies, wu, nowMs: 16 });
    expect(ahead.damageable.hp).toBe(60);
    expect(behind.damageable.hp).toBe(100);
    expect(farAhead.damageable.hp).toBe(100);

    // Each body is hurt once per throw.
    tickCrushingBlows({ enemies, wu, nowMs: 32 });
    expect(ahead.damageable.hp).toBe(60);

    // The same body flies on, so it reaches the far one later in the flight.
    thrown.sprite.x = 100 + CONTACT * 4 - 1;
    tickCrushingBlows({ enemies, wu, nowMs: 100 });
    expect(farAhead.damageable.hp).toBe(60);
  });

  it("throws a corpse: a killing heavy blow still carries the body", () => {
    const thrown = enemy("thrown", 100, 0);
    // The game deals the damage and applies the push before this hook runs, so
    // the body is already a corpse by the time the throw starts.
    thrown.knockbackVx = 1500;
    thrown.damageable.hp = 0;
    thrown.damageable.alive = false;
    const ahead = enemy("ahead", 100 + CONTACT + 60, 0);
    const enemies = [thrown, ahead];
    const host = {
      enemies,
      playerX: 0,
      playerY: 0,
      playerRangePx: 90,
      status: { applyStun: () => undefined } as never,
      nowMs: 0,
      wu,
      grantInvuln: () => undefined,
      rng: () => 1,
    };

    meleeHitMultiplier(0, () => 0);
    applyTalentWeaponHit(host, {
      enemyId: "thrown",
      damage: 40,
      source: "melee",
    });
    // The corpse is slid by the flight itself, so it has to travel first.
    tickCrushingBlows({ enemies, wu, nowMs: 16 });
    expect(ahead.damageable.hp).toBe(100);
    for (let t = 66; t <= 566; t += 50) {
      tickCrushingBlows({ enemies, wu, nowMs: t });
    }
    expect(ahead.damageable.hp).toBe(60);
  });

  it("stops hurting anything once the flight window closes", () => {
    const thrown = enemy("thrown", 100, 0);
    thrown.knockbackVx = 200;
    const late = enemy("late", 100 + CONTACT * 4, 0);
    const enemies = [thrown, late];
    const host = {
      enemies,
      playerX: 0,
      playerY: 0,
      playerRangePx: 90,
      status: { applyStun: () => undefined } as never,
      nowMs: 0,
      wu,
      grantInvuln: () => undefined,
      rng: () => 1,
    };
    meleeHitMultiplier(0, () => 0);
    applyTalentWeaponHit(host, {
      enemyId: "thrown",
      damage: 40,
      source: "melee",
    });
    thrown.sprite.x = 100 + CONTACT * 4 - 1;
    tickCrushingBlows({ enemies, wu, nowMs: 601 });
    expect(late.damageable.hp).toBe(100);
  });
});
