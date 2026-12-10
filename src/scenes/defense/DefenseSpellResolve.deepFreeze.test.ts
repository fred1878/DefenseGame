import { describe, expect, it, vi } from "vitest";
import type { SpellEnemyTarget } from "../../combat/rules/SpellEffects";
import {
  PVFX_ANIM,
  PVFX_FX_ASSETS,
  PVFX_TEXTURE,
} from "../../content/combatPvfxAssets";
import { spellById } from "../../content/spells";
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

function instantHost(
  scene: ReturnType<typeof fakeScene>,
  targets: SpellEnemyTarget[],
): DefenseSpellDirectorHost {
  return {
    scene: asScene(scene),
    player: { sprite: { x: 0, y: 0 }, getFacingAngle: () => 0 },
    wu: (n: number) => n,
    // Any status call succeeds: this test is about the impact art.
    enemySpellStatus: new Proxy({}, { get: () => vi.fn() }) as never,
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
  } as unknown as DefenseSpellDirectorHost;
}

describe("resolveDefenseSpellEffect deep freeze", () => {
  it("plays the ice shatter impact on the focused enemy", () => {
    const scene = fakeScene({
      textures: PVFX_FX_ASSETS.map((a) => a.key),
      anims: Object.values(PVFX_ANIM),
    });
    const host = instantHost(scene, [enemyTarget("e1", 80, 40)]);
    resolveDefenseSpellEffect(host, spellById("deep_freeze")!, 1);
    const sprites = scene.made("sprite");
    expect(sprites).toHaveLength(3);
    for (const sprite of sprites) {
      expect(sprite.args[2]).toBe(PVFX_TEXTURE.iceShatter);
    }
    expect(host.maskWorldObject).toHaveBeenCalledTimes(3);
  });
});
