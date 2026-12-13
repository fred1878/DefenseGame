import { beforeEach, describe, expect, it, vi } from "vitest";
import { FIRE_BOLT_SPELL_ID } from "../../combat/fx/SpellFireBoltImpactFx";
import { SHADOW_BOLT_SPELL_ID } from "../../combat/fx/SpellShadowBoltImpactFx";
import type { SpellDefinition } from "../../content/spells";
import { emptyAbilities } from "../../talents/talentAbilities";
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
    projectiles: [],
    nextProjectileId: () => "1",
  } as unknown as DefenseSpellDirectorHost;
}

beforeEach(() => {
  resetTalentCombat();
  setTalentAbilities(emptyAbilities());
});

describe("Deathless twin bolts", () => {
  it("queues fire_bolt and shadow_bolt projectiles at the nearest two targets", () => {
    setTalentAbilities({
      ...emptyAbilities(),
      deathlessShadowform: DEATHLESS,
    });
    const scene = fakeScene();
    const host = boltHost(scene, [enemy("e1", 40, 0), enemy("e2", 0, 60)]);
    resolveDefenseSpellEffect(host, CHANNELED, 1);

    expect(host.projectiles).toHaveLength(2);
    const fire = host.projectiles[0]!;
    const shadow = host.projectiles[1]!;
    expect(fire.spellId).toBe(FIRE_BOLT_SPELL_ID);
    expect(shadow.spellId).toBe(SHADOW_BOLT_SPELL_ID);
    expect(fire.damage).toBe(100);
    expect(shadow.damage).toBe(100);
    expect(fire.talentHitSourceId).toBe("deathless");
    expect(shadow.talentHitSourceId).toBe("deathless");
    expect(shadow.spellBehavior).toBe("tracking");
    expect(shadow.trackEnemyId).toBe("e2");
    const fireV = (
      fire.sprite.body as unknown as { velocity: { x: number; y: number } }
    ).velocity;
    expect(fireV.x).toBeGreaterThan(0);
    expect(fireV.y).toBeCloseTo(0);
    const shadowV = (
      shadow.sprite.body as unknown as { velocity: { x: number; y: number } }
    ).velocity;
    expect(shadowV.x).toBeCloseTo(0);
    expect(shadowV.y).toBeGreaterThan(0);
    expect(host.maskWorldObject).toHaveBeenCalledTimes(2);
    expect(scene.tweenConfigs).toHaveLength(0);
  });

  it("throws nothing without the node", () => {
    const scene = fakeScene();
    const host = boltHost(scene, [enemy("e1", 40, 0)]);
    resolveDefenseSpellEffect(host, CHANNELED, 1);
    expect(host.projectiles).toHaveLength(0);
  });

  it("throws nothing when Shadowform is down", () => {
    setTalentAbilities({
      ...emptyAbilities(),
      deathlessShadowform: DEATHLESS,
    });
    const scene = fakeScene();
    const host = boltHost(scene, [enemy("e1", 40, 0)]);
    (host as { shadowformEndsAt: number }).shadowformEndsAt = 0;
    resolveDefenseSpellEffect(host, CHANNELED, 1);
    expect(host.projectiles).toHaveLength(0);
  });
});
