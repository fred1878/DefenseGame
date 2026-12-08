import { beforeEach, describe, expect, it, vi } from "vitest";
import { COMBAT_FX_TEXTURE } from "../../content/assets";
import { PVFX_FX_ASSETS } from "../../content/combatPvfxAssets";
import type { SpellDefinition } from "../../content/spells";
import { emptyAbilities } from "../../talents/talentLogic";
import {
  resetTalentCombat,
  setTalentAbilities,
} from "../../talents/talentCombat";
import { asScene, fakeScene } from "../../test/fakeScene";
import type { DefenseSpellDirectorHost } from "./DefenseSpellDirector";
import { resolveDefenseSpellEffect } from "./DefenseSpellResolve";

const DEATHLESS = {
  durationMs: 50_000,
  spellDamagePct: 20,
  shadowDamagePct: 100,
  boltPowerPct: 100,
};

/** A channeled spell: its own mechanic resolves nothing, so only bolts fire. */
const CHANNELED = {
  id: "test_channeled",
  mechanicType: "channeled",
  baseDamage: 100,
  damageType: "fire",
} as unknown as SpellDefinition;

function enemy(id: string, x: number, y: number) {
  return {
    id,
    x,
    y,
    damageable: {
      id,
      hp: 500,
      maxHp: 500,
      alive: true,
      team: "enemy" as const,
      damageTakenMult: 1,
      flatDamageTaken: 0,
    },
  };
}

function boltHost(
  scene: ReturnType<typeof fakeScene>,
  enemies: ReturnType<typeof enemy>[],
): DefenseSpellDirectorHost {
  return {
    scene: asScene(scene),
    player: { sprite: { x: 0, y: 0 }, getFacingAngle: () => 0 },
    wu: (n: number) => n,
    enemySpellStatus: { applyRoot: vi.fn() } as never,
    enemyTargets: () => enemies,
    maskWorldObject: vi.fn(),
    flashNova: vi.fn(),
    filterDeadEnemies: vi.fn(),
    shadowformEndsAt: 10_000,
    timeNow: () => 0,
    targeting: { focusEnemyId: null } as never,
    noteAllyFrostCast: vi.fn(),
  } as unknown as DefenseSpellDirectorHost;
}

beforeEach(() => {
  resetTalentCombat();
  setTalentAbilities(emptyAbilities());
});

describe("Deathless twin bolts", () => {
  it("shows a fire bolt at the nearest target and a shadow bolt at the second", () => {
    setTalentAbilities({
      ...emptyAbilities(),
      deathlessShadowform: DEATHLESS,
    });
    const scene = fakeScene({
      textures: [
        COMBAT_FX_TEXTURE.spellFireBolt,
        ...PVFX_FX_ASSETS.map((a) => a.key),
      ],
    });
    const host = boltHost(scene, [enemy("e1", 40, 0), enemy("e2", 0, 60)]);
    resolveDefenseSpellEffect(host, CHANNELED, 1);

    const fireBolts = scene.made("image");
    expect(fireBolts).toHaveLength(1);
    expect(fireBolts[0]!.args.slice(0, 3)).toEqual([
      0,
      0,
      COMBAT_FX_TEXTURE.spellFireBolt,
    ]);
    expect(scene.tweenConfigs[0]!.x).toBe(40);
    expect(scene.tweenConfigs[0]!.y).toBe(0);
    const shadowFlight = scene.made("sprite")[0]!;
    expect(shadowFlight.args[2]).toBe("fx_pvfx_shadow_bolt_flight");
    expect(scene.tweenConfigs[1]!.x).toBe(0);
    expect(scene.tweenConfigs[1]!.y).toBe(60);
    expect(host.maskWorldObject).toHaveBeenCalledTimes(2);
  });

  it("throws nothing without the node", () => {
    const scene = fakeScene({
      textures: [
        COMBAT_FX_TEXTURE.spellFireBolt,
        ...PVFX_FX_ASSETS.map((a) => a.key),
      ],
    });
    const host = boltHost(scene, [enemy("e1", 40, 0)]);
    resolveDefenseSpellEffect(host, CHANNELED, 1);
    expect(scene.made("image")).toHaveLength(0);
  });

  it("throws nothing when Shadowform is down", () => {
    setTalentAbilities({
      ...emptyAbilities(),
      deathlessShadowform: DEATHLESS,
    });
    const scene = fakeScene({
      textures: [
        COMBAT_FX_TEXTURE.spellFireBolt,
        ...PVFX_FX_ASSETS.map((a) => a.key),
      ],
    });
    const host = boltHost(scene, [enemy("e1", 40, 0)]);
    (host as { shadowformEndsAt: number }).shadowformEndsAt = 0;
    resolveDefenseSpellEffect(host, CHANNELED, 1);
    expect(scene.made("image")).toHaveLength(0);
  });
});
