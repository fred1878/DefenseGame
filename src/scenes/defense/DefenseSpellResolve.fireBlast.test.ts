import { describe, expect, it, vi } from "vitest";
import { FIRE_BLAST_FX_TEXTURE } from "../../content/fireBlastFxAssets";
import { spellById } from "../../content/spells";
import { asScene, fakeScene } from "../../test/fakeScene";
import type { DefenseSpellDirectorHost } from "./DefenseSpellDirector";
import { resolveDefenseSpellEffect } from "./DefenseSpellResolve";

const fireBlastTextures = [FIRE_BLAST_FX_TEXTURE.burst];

function blastHost(
  scene: ReturnType<typeof fakeScene>,
): DefenseSpellDirectorHost {
  return {
    scene: asScene(scene),
    player: { sprite: { x: 0, y: 0 }, getFacingAngle: () => 0 },
    wu: (n: number) => n,
    enemySpellStatus: { applyRoot: vi.fn() } as never,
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
    spellChannelArea: { x: 80, y: 90 },
  } as unknown as DefenseSpellDirectorHost;
}

describe("resolveDefenseSpellEffect fire_blast", () => {
  it("plays the PVFX fire-nova burst at the ground aim instead of flashNova", () => {
    const scene = fakeScene({
      textures: fireBlastTextures,
      anims: ["pvfx_explosions_fire_nova"],
    });
    const host = blastHost(scene);
    resolveDefenseSpellEffect(host, spellById("fire_blast")!, 1);
    expect(host.flashNova).not.toHaveBeenCalled();
    expect(scene.made("sprite").length).toBe(1);
    const sprite = scene.made("sprite")[0]!;
    expect(sprite.args[0]).toBe(80);
    expect(sprite.args[1]).toBe(90);
  });

  it("throws when fire blast art is missing", () => {
    const host = blastHost(fakeScene({ textures: [] }));
    expect(() =>
      resolveDefenseSpellEffect(host, spellById("fire_blast")!, 1),
    ).toThrow(/Fire blast FX not ready/);
  });
});
