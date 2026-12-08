import { describe, expect, it, vi } from "vitest";
import { PVFX_ANIM, PVFX_TEXTURE } from "../../content/combatPvfxAssets";
import { spellById } from "../../content/spells";
import { asScene, fakeScene } from "../../test/fakeScene";
import type { DefenseSpellDirectorHost } from "./DefenseSpellDirector";
import { resolveDefenseSpellEffect } from "./DefenseSpellResolve";

const flameRingTextures = [PVFX_TEXTURE.flameRing];

function blastHost(
  scene: ReturnType<typeof fakeScene>,
): DefenseSpellDirectorHost {
  return {
    scene: asScene(scene),
    player: { sprite: { x: 0, y: 0 }, getFacingAngle: () => 0 },
    wu: (n: number) => n,
    enemySpellStatus: { applyDot: vi.fn() } as never,
    enemyTargets: () => [
      {
        id: "e1",
        x: 40,
        y: 0,
        damageable: { alive: true },
      },
    ],
    maskWorldObject: vi.fn(),
    flashNova: vi.fn(),
    filterDeadEnemies: vi.fn(),
    shadowformEndsAt: 0,
    timeNow: () => 0,
    targeting: { focusEnemyId: null } as never,
    noteAllyFrostCast: vi.fn(),
  } as unknown as DefenseSpellDirectorHost;
}

describe("resolveDefenseSpellEffect fire_nova", () => {
  it("plays PVFX flame-ring instead of flashNova", () => {
    const scene = fakeScene({
      textures: flameRingTextures,
      anims: [PVFX_ANIM.flameRing],
    });
    const host = blastHost(scene);
    resolveDefenseSpellEffect(host, spellById("fire_nova")!, 1);
    expect(host.flashNova).not.toHaveBeenCalled();
    expect(scene.made("sprite").length).toBe(1);
  });

  it("throws when flame-ring art is missing", () => {
    const host = blastHost(fakeScene({ textures: [] }));
    expect(() =>
      resolveDefenseSpellEffect(host, spellById("fire_nova")!, 1),
    ).toThrow(/PVFX texture missing.*fire_nova/);
  });
});
