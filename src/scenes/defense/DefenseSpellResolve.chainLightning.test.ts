import { describe, expect, it, vi } from "vitest";
import type { SpellDefinition } from "../../content/spells";
import { asScene, fakeScene } from "../../test/fakeScene";
import type { DefenseSpellDirectorHost } from "./DefenseSpellDirector";
import { resolveDefenseSpellEffect } from "./DefenseSpellResolve";

vi.mock("../../combat/rules/SpellEffects", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../combat/rules/SpellEffects")>();
  return {
    ...actual,
    applyChainLightning: vi.fn(),
  };
});

function chainLightningRow(): SpellDefinition {
  return {
    id: "chain_lightning",
    name: "Chain Lightning",
    shortLabel: "Chain",
    mechanicType: "tracking_projectile",
    castableInDefense: true,
    implementationPhase: 4,
    cooldownMs: 4500,
    channelMs: 0,
    baseDamage: 22,
    projectileSpeedWu: 420,
    iconFile: "chain_lightning.png",
    projectileTextureKey: "fx_spell_lightning_bolt",
    projectileFile: "lightning-bolt-mrpg-16.png",
    damageType: "lightning",
    castMs: 450,
    targetMode: "enemy",
    requireEnemyTarget: true,
    knockbackWu: 110,
    projectileMaxTravelWu: 480,
    chainLightningHops: 3,
    chainLightningRangeWu: 120,
  } as SpellDefinition;
}

function host(focusEnemyId: string): DefenseSpellDirectorHost {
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
    nextProjectileId: () => "cl1",
  } as unknown as DefenseSpellDirectorHost;
}

describe("resolveDefenseSpellEffect chain_lightning", () => {
  it("uses the same tracking projectile path as shadow bolt", () => {
    const h = host("grunt_a");
    resolveDefenseSpellEffect(h, chainLightningRow(), 1);
    expect(h.projectiles).toHaveLength(1);
    const bolt = h.projectiles[0]!;
    expect(bolt.spellId).toBe("chain_lightning");
    expect(bolt.spellBehavior).toBe("tracking");
    expect(bolt.trackEnemyId).toBe("grunt_a");
  });
});
