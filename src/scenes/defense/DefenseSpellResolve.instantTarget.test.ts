import { describe, expect, it, vi } from "vitest";
import type { SpellEnemyTarget } from "../../combat/rules/SpellEffects";
import type { SpellDefinition } from "../../content/spells";
import { asScene, fakeScene } from "../../test/fakeScene";
import { mockEnemyInstance } from "../../test/testEnemyInstance";
import type { DefenseSpellDirectorHost } from "./DefenseSpellDirector";
import { resolveDefenseSpellEffect } from "./DefenseSpellResolve";

function enemyTarget(id: string, x: number, y: number): SpellEnemyTarget {
  const enemy = mockEnemyInstance({
    behavior: "meleeChaser",
    id,
    sprite: { x, y } as never,
    damageable: { id, hp: 100, maxHp: 100, alive: true, team: "enemy" },
  });
  return {
    id,
    x,
    y,
    radius: 10,
    enemy,
    sprite: enemy.sprite,
    damageable: enemy.damageable,
  };
}

function makeHost(targets: SpellEnemyTarget[]): DefenseSpellDirectorHost {
  return {
    scene: asScene(fakeScene()),
    player: { sprite: { x: 0, y: 0 }, getFacingAngle: () => 0 },
    wu: (n: number) => n,
    enemySpellStatus: { isBurning: vi.fn(() => false) } as never,
    enemyTargets: () => targets,
    maskWorldObject: vi.fn(),
    flashNova: vi.fn(),
    filterDeadEnemies: vi.fn(),
    shadowformEndsAt: 0,
    timeNow: () => 0,
    targeting: {
      focusEnemyId: targets[0]?.id ?? null,
      getEnemyById: (id: string) => targets.find((t) => t.id === id),
    } as never,
    noteAllyFrostCast: vi.fn(),
    projectiles: [],
    nextProjectileId: () => "1",
  } as unknown as DefenseSpellDirectorHost;
}

/** An instant-targeted row that still carries a bolt: only its fields drive it. */
function row(): SpellDefinition {
  return {
    id: "instant_bolt_fixture",
    name: "Instant Bolt",
    shortLabel: "Bolt",
    mechanicType: "instant_targeted",
    castableInDefense: true,
    implementationPhase: 4,
    cooldownMs: 1000,
    channelMs: 0,
    targetMode: "enemy",
    requireEnemyTarget: true,
    groundTargetMaxRangeWu: 200,
    baseDamage: 0,
    knockbackWu: 0,
    damageType: "shadow",
    iconFile: "instant_bolt_fixture.png",
    projectileTextureKey: "fx_spell_shadow_bolt",
    projectileSpeedWu: 300,
    projectileMaxTravelWu: 400,
  };
}

function boltAim(host: DefenseSpellDirectorHost): number {
  const velocity = host.projectiles[0]?.sprite.body?.velocity;
  return Math.atan2(velocity?.y ?? 0, velocity?.x ?? 1);
}

describe("resolveDefenseSpellEffect instant target bolt", () => {
  it("aims the bolt at the enemy the hit landed on", () => {
    const host = makeHost([enemyTarget("e1", 80, 40)]);
    resolveDefenseSpellEffect(host, row(), 1);
    expect(host.projectiles).toHaveLength(1);
    expect(boltAim(host)).toBeCloseTo(Math.atan2(40, 80));
  });

  it("aims the bolt ahead of the caster when the cast hits nothing", () => {
    const host = makeHost([]);
    resolveDefenseSpellEffect(host, row(), 1);
    expect(host.projectiles).toHaveLength(1);
    // No target: the bolt leaves along the cast facing, from the fallback aim.
    expect(boltAim(host)).toBeCloseTo(0);
  });
});
