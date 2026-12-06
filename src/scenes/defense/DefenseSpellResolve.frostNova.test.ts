import { describe, expect, it, vi } from "vitest";
import { FROST_NOVA_FX_ASSETS } from "../../content/frostNovaFxAssets";
import { spellById } from "../../content/spells";
import { asScene, fakeScene } from "../../test/fakeScene";
import type { DefenseSpellDirectorHost } from "./DefenseSpellDirector";
import { resolveDefenseSpellEffect } from "./DefenseSpellResolve";

const frostTextures = FROST_NOVA_FX_ASSETS.map((a) => a.key);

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
  } as unknown as DefenseSpellDirectorHost;
}

describe("resolveDefenseSpellEffect frost_nova", () => {
  it("plays the Autosprite burst instead of flashNova", () => {
    const scene = fakeScene({
      textures: frostTextures,
      anims: ["frost_nova_autosprite_burst"],
    });
    const host = blastHost(scene);
    const def = spellById("frost_nova")!;
    resolveDefenseSpellEffect(host, def, 1);
    expect(host.flashNova).not.toHaveBeenCalled();
    expect(scene.made("sprite").length).toBe(1);
  });

  it("throws when frost nova art is missing", () => {
    const host = blastHost(fakeScene({ textures: [] }));
    expect(() =>
      resolveDefenseSpellEffect(host, spellById("frost_nova")!, 1),
    ).toThrow(/Frost nova FX not ready/);
  });
});
