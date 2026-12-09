import { describe, expect, it, vi } from "vitest";
import {
  PVFX_ANIM,
  PVFX_FX_ASSETS,
  PVFX_TEXTURE,
} from "../../content/combatPvfxAssets";
import { asScene, fakeScene } from "../../test/fakeScene";
import { playIceShatterBursts } from "./IceShatterBurstFx";

function pvfxScene() {
  return fakeScene({
    textures: PVFX_FX_ASSETS.map((a) => a.key),
    anims: Object.values(PVFX_ANIM),
  });
}

describe("playIceShatterBursts", () => {
  it("plays three ice shatter bursts around the point", () => {
    const scene = pvfxScene();
    const register = vi.fn();
    playIceShatterBursts(asScene(scene), 100, 200, register);
    const sprites = scene.made("sprite");
    expect(sprites.map((s) => [s.x, s.y])).toEqual([
      [86, 188],
      [116, 202],
      [94, 216],
    ]);
    for (const sprite of sprites) {
      expect(sprite.args[2]).toBe(PVFX_TEXTURE.iceShatter);
      expect(sprite.last("play")).toEqual([PVFX_ANIM.iceShatterRelease]);
      const [width, height] = sprite.last("setDisplaySize") as number[];
      expect(width).toBe(96);
      expect(height).toBeCloseTo(61.44, 5);
    }
    expect(register).toHaveBeenCalledTimes(3);
  });

  it("throws when the ice art is missing", () => {
    const scene = fakeScene();
    expect(() => playIceShatterBursts(asScene(scene), 0, 0)).toThrow(
      /PVFX texture missing.*ice_shatter/,
    );
  });
});
