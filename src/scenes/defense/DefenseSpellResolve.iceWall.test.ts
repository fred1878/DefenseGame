import { describe, expect, it, vi } from "vitest";
import {
  PVFX_ANIM,
  PVFX_FX_ASSETS,
  PVFX_TEXTURE,
} from "../../content/combatPvfxAssets";
import {
  ICE_FX_ANIM,
  ICE_FX_ASSETS,
  ICE_FX_TEXTURE,
} from "../../content/iceFxAssets";
import { spellById } from "../../content/spells";
import { asScene, fakeScene } from "../../test/fakeScene";
import type { DefenseSpellDirectorHost } from "./DefenseSpellDirector";
import { resolveDefenseSpellEffect } from "./DefenseSpellResolve";

function iceWallHost(scene: ReturnType<typeof fakeScene>) {
  return {
    scene: asScene(scene),
    player: { sprite: { x: 30, y: 40 }, getFacingAngle: () => 0 },
    wu: (n: number) => n,
    maskWorldObject: vi.fn(),
    obstacleGroup: { add: vi.fn() },
    iceWallExpires: [],
    timeNow: () => 1000,
    shadowformEndsAt: 0,
    enemyTargets: () => [],
    filterDeadEnemies: vi.fn(),
    noteAllyFrostCast: vi.fn(),
  } as unknown as DefenseSpellDirectorHost;
}

describe("resolveDefenseSpellEffect ice wall", () => {
  it("plays the ice shatter cast burst on the caster and spawns segments", () => {
    const scene = fakeScene({
      textures: [
        ...PVFX_FX_ASSETS.map((a) => a.key),
        ...ICE_FX_ASSETS.map((a) => a.key),
      ],
      anims: [...Object.values(PVFX_ANIM), ...Object.values(ICE_FX_ANIM)],
    });
    const host = iceWallHost(scene);
    resolveDefenseSpellEffect(host, spellById("ice_wall")!, 1);
    const sprites = scene.made("sprite");
    const shatter = sprites.filter(
      (s) => s.args[2] === PVFX_TEXTURE.iceShatter,
    );
    expect(shatter.map((s) => [s.x, s.y])).toEqual([
      [16, 28],
      [46, 42],
      [24, 56],
    ]);
    expect(
      sprites.filter((s) => s.args[2] === ICE_FX_TEXTURE.rootEnding),
    ).toHaveLength(3);
    expect(host.obstacleGroup.add).toHaveBeenCalledTimes(3);
    expect(host.iceWallExpires).toHaveLength(3);
  });
});
