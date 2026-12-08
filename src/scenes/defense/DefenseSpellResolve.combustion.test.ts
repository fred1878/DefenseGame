import { describe, expect, it, vi } from "vitest";
import type { SpellEnemyTarget } from "../../combat/rules/SpellEffects";
import { COMBUSTION_INCINERATE_TEXTURE } from "../../content/combustionFxAssets";
import { PVFX_ANIM, PVFX_FX_ASSETS } from "../../content/combatPvfxAssets";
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
    enemySpellStatus: { applyDot: vi.fn() } as never,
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

describe("resolveDefenseSpellEffect combustion", () => {
  it("plays PVFX incinerate on the focused enemy", () => {
    const textures = PVFX_FX_ASSETS.map((a) => a.key);
    const scene = fakeScene({ textures, anims: Object.values(PVFX_ANIM) });
    scene.anims.get = (key: string) =>
      key === PVFX_ANIM.incinerate ? { key, duration: 1260 } : undefined;
    const host = instantHost(scene, [enemyTarget("e1", 80, 40)]);
    resolveDefenseSpellEffect(host, spellById("combustion")!, 1);
    expect(scene.made("sprite").length).toBe(2);
    expect(host.flashNova).not.toHaveBeenCalled();
  });

  it("throws when combustion art is missing", () => {
    const host = instantHost(
      fakeScene({
        textures: PVFX_FX_ASSETS.map((a) => a.key).filter(
          (k) => k !== COMBUSTION_INCINERATE_TEXTURE,
        ),
      }),
      [enemyTarget("e1", 80, 40)],
    );
    expect(() =>
      resolveDefenseSpellEffect(host, spellById("combustion")!, 1),
    ).toThrow(/PVFX texture missing.*combustion/);
  });
});
