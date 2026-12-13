import { describe, expect, it, vi } from "vitest";
import type { SpellEnemyTarget } from "../../combat/rules/SpellEffects";
import type { SpellDefinition } from "../../content/spells";
import { asScene, fakeScene } from "../../test/fakeScene";
import { mockEnemyInstance } from "../../test/testEnemyInstance";
import type { DefenseSpellDirectorHost } from "./DefenseSpellDirector";
import { resolveDefenseSpellEffect } from "./DefenseSpellResolve";

/** Instant-targeted row that carries a bolt texture, so the bolt path runs. */
function lance(): SpellDefinition {
  return {
    id: "arcane_lance",
    name: "Arcane Lance",
    shortLabel: "Lance",
    mechanicType: "instant_targeted",
    castableInDefense: true,
    implementationPhase: 1,
    cooldownMs: 1000,
    channelMs: 0,
    castMs: 0,
    baseDamage: 10,
    damageType: "fire",
    targetMode: "enemy",
    groundTargetMaxRangeWu: 500,
    projectileTextureKey: "fx_spell_fire_bolt",
    projectileSpeedWu: 300,
    projectileMaxTravelWu: 400,
    knockbackWu: 0,
    iconFile: "arcane_lance.png",
  };
}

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

function lanceHost(targets: SpellEnemyTarget[]): DefenseSpellDirectorHost {
  return {
    scene: asScene(fakeScene()),
    player: { sprite: { x: 0, y: 0 }, getFacingAngle: () => 0 },
    projectiles: [],
    wu: (n: number) => n,
    // Any status call succeeds: this test is about the bolt's aim.
    enemySpellStatus: new Proxy({}, { get: () => vi.fn() }) as never,
    enemyTargets: () => targets,
    maskWorldObject: vi.fn(),
    flashNova: vi.fn(),
    filterDeadEnemies: vi.fn(),
    shadowformEndsAt: 0,
    timeNow: () => 0,
    nextProjectileId: () => "1",
    targeting: {
      focusEnemyId: targets[0]?.id ?? null,
      getEnemyById: (id: string) => targets.find((t) => t.id === id),
    } as never,
    noteAllyFrostCast: vi.fn(),
  } as unknown as DefenseSpellDirectorHost;
}

function boltVelocity(
  host: DefenseSpellDirectorHost,
): { x: number; y: number } {
  const sprite = host.projectiles[0]!.sprite;
  return (sprite.body as unknown as { velocity: { x: number; y: number } })
    .velocity;
}

describe("resolveDefenseSpellEffect instant bolt", () => {
  it("sends the bolt at the enemy the spell hit", () => {
    const host = lanceHost([enemyTarget("e1", 0, 300)]);
    resolveDefenseSpellEffect(host, lance(), 1);
    expect(host.projectiles).toHaveLength(1);
    const v = boltVelocity(host);
    expect(v.x).toBeCloseTo(0);
    expect(v.y).toBeGreaterThan(0);
    expect(host.maskWorldObject).toHaveBeenCalledTimes(1);
  });

  it("aims the bolt along facing when nothing was hit", () => {
    const host = lanceHost([]);
    resolveDefenseSpellEffect(host, lance(), 1);
    expect(host.projectiles).toHaveLength(1);
    const v = boltVelocity(host);
    expect(v.x).toBeGreaterThan(0);
    expect(v.y).toBeCloseTo(0);
  });
});
