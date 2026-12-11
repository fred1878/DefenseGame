import { describe, expect, it, vi } from "vitest";
import type { SpellDefinition } from "../../content/spells";
import { asScene, fakeScene } from "../../test/fakeScene";
import type { DefenseSpellDirectorHost } from "./DefenseSpellDirector";
import { resolveDefenseSpellEffect } from "./DefenseSpellResolve";

function shadowBoltRow(): SpellDefinition {
  return {
    id: "shadow_bolt",
    name: "Shadow Bolt",
    shortLabel: "Shadow",
    mechanicType: "tracking_projectile",
    castableInDefense: true,
    implementationPhase: 5,
    cooldownMs: 0,
    channelMs: 0,
    baseDamage: 29,
    projectileSpeedWu: 340,
    iconFile: "shadow_bolt.png",
    projectileTextureKey: "fx_spell_shadow_bolt",
    projectileFile: "shadow-bolt-mrpg-16.png",
    damageType: "shadow",
    castMs: 380,
    knockbackWu: 50,
    projectileMaxTravelWu: 480,
  };
}

function host(focusEnemyId: string | null): DefenseSpellDirectorHost {
  return {
    scene: asScene(fakeScene()),
    player: { sprite: { x: 0, y: 0 }, getFacingAngle: () => 0 },
    wu: (n: number) => n,
    enemySpellStatus: {} as never,
    enemyTargets: () => [],
    maskWorldObject: vi.fn(),
    flashNova: vi.fn(),
    filterDeadEnemies: vi.fn(),
    shadowformEndsAt: 0,
    timeNow: () => 0,
    targeting: { focusEnemyId } as never,
    noteAllyFrostCast: vi.fn(),
    projectiles: [],
    nextProjectileId: () => "1",
  } as unknown as DefenseSpellDirectorHost;
}

describe("resolveDefenseSpellEffect shadow_bolt", () => {
  it("homes on the focused enemy when cast at a target", () => {
    const h = host("grunt_a");
    resolveDefenseSpellEffect(h, shadowBoltRow(), 1);
    expect(h.projectiles).toHaveLength(1);
    const bolt = h.projectiles[0]!;
    expect(bolt.spellId).toBe("shadow_bolt");
    expect(bolt.spellBehavior).toBe("tracking");
    expect(bolt.trackEnemyId).toBe("grunt_a");
  });

  it("flies straight when no enemy is focused", () => {
    const h = host(null);
    resolveDefenseSpellEffect(h, shadowBoltRow(), 1);
    expect(h.projectiles).toHaveLength(1);
    const bolt = h.projectiles[0]!;
    expect(bolt.spellBehavior).toBe("tracking");
    expect(bolt.trackEnemyId ?? null).toBeNull();
  });
});
