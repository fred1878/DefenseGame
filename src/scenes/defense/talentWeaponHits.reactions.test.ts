import { beforeEach, describe, expect, it } from "vitest";
import type { EnemyInstance } from "../../entities/Enemy";
import {
  emptyAbilities,
  type TalentAbilities,
} from "../../talents/talentAbilities";
import {
  meleeHitMultiplier,
  notePlayerHit,
  resetTalentCombat,
  setTalentAbilities,
} from "../../talents/talentCombat";
import { mockEnemyInstance } from "../../test/testEnemyInstance";
import {
  applyTalentMeleeSwing,
  applyTalentWeaponHit,
  clearCrushingBlows,
  tickCrushingBlows,
} from "./talentWeaponHits";

const wu = (n: number) => n;

function enemy(id: string, x: number, y: number, alive = true): EnemyInstance {
  return mockEnemyInstance({
    behavior: "meleeChaser",
    defId: "grunt",
    id,
    sprite: { x, y } as never,
    damageable: { id, hp: 100, maxHp: 100, alive, team: "enemy" },
  });
}

function makeHost(enemies: EnemyInstance[], rng = () => 0) {
  const stuns: Array<[string, number]> = [];
  const wards: number[] = [];
  return {
    stuns,
    wards,
    host: {
      enemies,
      playerX: 0,
      playerY: 0,
      playerRangePx: 90,
      status: {
        applyStun: (id: string, ms: number) => stuns.push([id, ms]),
      } as never,
      nowMs: 1000,
      wu,
      grantInvuln: (ms: number) => wards.push(ms),
      rng,
    },
  };
}

const install = (patch: Partial<TalentAbilities>) =>
  setTalentAbilities({ ...emptyAbilities(), ...patch });

beforeEach(() => {
  clearCrushingBlows();
  resetTalentCombat();
  install({});
});

describe("Second Cut's refund", () => {
  const refunds: number[] = [];
  const swing = { reduceSpellCooldowns: (ms: number) => refunds.push(ms) };

  beforeEach(() => {
    refunds.length = 0;
  });

  it("pays once per landing swing, not once per body the arc caught", () => {
    install({ meleeCooldownRefund: { ms: 300 } });
    const { host } = makeHost([
      enemy("a", 40, 0),
      enemy("b", 45, 0),
      enemy("c", 50, 0),
    ]);
    // Three separate weapon hits in one arc: the per-body hook must not refund.
    for (const id of ["a", "b", "c"]) {
      applyTalentWeaponHit(host, { enemyId: id, damage: 10, source: "melee" });
    }
    expect(refunds).toEqual([]);
    applyTalentMeleeSwing(swing);
    expect(refunds).toEqual([300]);
  });

  it("pays nothing without the node", () => {
    install({});
    applyTalentMeleeSwing(swing);
    expect(refunds).toEqual([]);
  });
});

describe("applyTalentWeaponHit reactions", () => {
  it("ignores ranged shots", () => {
    install({ sweeping: { chancePct: 100 } });
    const hitEnemy = enemy("a", 40, 0);
    const other = enemy("b", 50, 0);
    const { host } = makeHost([hitEnemy, other]);
    applyTalentWeaponHit(host, { enemyId: "a", damage: 10, source: "ranged" });
    expect(other.damageable.hp).toBe(100);
  });

  it("a sweeping strike hits the closest other living enemy in reach", () => {
    install({ sweeping: { chancePct: 100 } });
    const hitEnemy = enemy("a", 40, 0);
    const near = enemy("near", 30, 0);
    const nearer = enemy("nearer", 20, 0);
    const dead = enemy("dead", 5, 0, false);
    const outOfReach = enemy("far", 400, 0);
    const { host } = makeHost([hitEnemy, near, nearer, dead, outOfReach]);
    applyTalentWeaponHit(host, { enemyId: "a", damage: 10, source: "melee" });
    expect(nearer.damageable.hp).toBe(90);
    expect(near.damageable.hp).toBe(100);
    expect(outOfReach.damageable.hp).toBe(100);
    expect(hitEnemy.damageable.hp).toBe(100);
  });

  it("a sweeping strike with nobody else in reach does nothing", () => {
    install({ sweeping: { chancePct: 100 } });
    const hitEnemy = enemy("a", 40, 0);
    const { host } = makeHost([hitEnemy, enemy("far", 500, 0)]);
    applyTalentWeaponHit(host, { enemyId: "a", damage: 10, source: "melee" });
    expect(hitEnemy.damageable.hp).toBe(100);
  });

  it("a missed sweeping roll strikes nobody else", () => {
    install({ sweeping: { chancePct: 20 } });
    const other = enemy("b", 20, 0);
    const { host } = makeHost([enemy("a", 40, 0), other], () => 0.5);
    applyTalentWeaponHit(host, { enemyId: "a", damage: 10, source: "melee" });
    expect(other.damageable.hp).toBe(100);
  });

  it("an armed riposte stuns the target and grants its ward once", () => {
    install({
      riposte: { windowMs: 500, cooldownMs: 2000, stunMs: 400 },
      riposteWardMs: 250,
    });
    const { host, stuns, wards } = makeHost([enemy("a", 40, 0)]);
    notePlayerHit(900);
    applyTalentWeaponHit(host, { enemyId: "a", damage: 10, source: "melee" });
    expect(stuns).toEqual([["a", 400]]);
    expect(wards).toEqual([250]);
    applyTalentWeaponHit(host, { enemyId: "a", damage: 10, source: "melee" });
    expect(stuns).toHaveLength(1);
  });

  it("a riposte without a ward stuns only", () => {
    install({ riposte: { windowMs: 500, cooldownMs: 2000, stunMs: 400 } });
    const { host, stuns, wards } = makeHost([enemy("a", 40, 0)]);
    notePlayerHit(900);
    applyTalentWeaponHit(host, { enemyId: "a", damage: 10, source: "melee" });
    expect(stuns).toEqual([["a", 400]]);
    expect(wards).toEqual([]);
  });

  it("an armed riposte with bonus damage hits the stunned target", () => {
    install({
      riposte: {
        windowMs: 500,
        cooldownMs: 2000,
        stunMs: 400,
        damagePct: 50,
      },
    });
    const target = enemy("a", 40, 0);
    const { host, stuns } = makeHost([target]);
    notePlayerHit(900);
    applyTalentWeaponHit(host, { enemyId: "a", damage: 10, source: "melee" });
    expect(stuns).toEqual([["a", 400]]);
    expect(target.damageable.hp).toBe(95);
  });
});

describe("Crushing Blow edge cases", () => {
  beforeEach(() => {
    install({
      heavyBlow: { chancePct: 100, multiplier: 2 },
      crushingBlow: { knockbackPct: 100 },
    });
    meleeHitMultiplier(0, () => 0);
  });

  it("a throw whose target already left play starts no flight", () => {
    const bystander = enemy("b", 60, 0);
    const { host } = makeHost([bystander]);
    applyTalentWeaponHit(host, {
      enemyId: "gone",
      damage: 10,
      source: "melee",
    });
    tickCrushingBlows({ enemies: [bystander], nowMs: 1016, wu });
    expect(bystander.damageable.hp).toBe(100);
  });

  it("throws straight away from the player when the body has no push", () => {
    const thrown = enemy("t", 40, 0);
    const ahead = enemy("ahead", 52, 0);
    const { host } = makeHost([thrown, ahead]);
    applyTalentWeaponHit(host, { enemyId: "t", damage: 7, source: "melee" });
    tickCrushingBlows({ enemies: [thrown, ahead], nowMs: 1016, wu });
    expect(ahead.damageable.hp).toBe(93);
  });

  it("throws east when the body sits on the player", () => {
    const thrown = enemy("t", 0, 0);
    const east = enemy("east", 12, 0);
    const west = enemy("west", -12, 0);
    const { host } = makeHost([thrown, east, west]);
    applyTalentWeaponHit(host, { enemyId: "t", damage: 7, source: "melee" });
    tickCrushingBlows({ enemies: [thrown, east, west], nowMs: 1016, wu });
    expect(east.damageable.hp).toBe(93);
    expect(west.damageable.hp).toBe(100);
  });

  it("drops the flight when the corpse slot is reused by a new spawn", () => {
    const thrown = enemy("t", 40, 0);
    const ahead = enemy("ahead", 52, 0);
    const { host } = makeHost([thrown, ahead]);
    applyTalentWeaponHit(host, { enemyId: "t", damage: 7, source: "melee" });
    // The pooled shell now belongs to a fresh enemy.
    thrown.damageable.id = "fresh";
    tickCrushingBlows({ enemies: [thrown, ahead], nowMs: 1016, wu });
    expect(ahead.damageable.hp).toBe(100);
  });
});
