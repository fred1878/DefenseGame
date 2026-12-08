import { describe, expect, it, vi } from "vitest";
import {
  COMBUSTION_INCINERATE_TEXTURE,
  COMBUSTION_SPLASH_SOURCE_RADIUS_PX,
} from "../../content/combustionFxAssets";
import { PVFX_ANIM, PVFX_FX_ASSETS } from "../../content/combatPvfxAssets";
import { asScene, fakeScene } from "../../test/fakeScene";
import { playCombustionIncinerateFx } from "./CombustionIncinerateFx";

describe("playCombustionIncinerateFx", () => {
  it("spawns splash + target incinerate at the enemy pivot", () => {
    const textures = PVFX_FX_ASSETS.map((a) => a.key);
    const scene = fakeScene({ textures, anims: Object.values(PVFX_ANIM) });
    scene.anims.get = (key: string) =>
      key === PVFX_ANIM.incinerate ? { key, duration: 1260 } : undefined;
    const register = vi.fn();
    playCombustionIncinerateFx(
      asScene(scene),
      80,
      40,
      0,
      0,
      COMBUSTION_SPLASH_SOURCE_RADIUS_PX,
      register,
    );
    expect(scene.made("sprite")).toHaveLength(2);
    for (const call of scene.made("sprite")) {
      expect(call.args[0]).toBe(80);
      expect(call.args[1]).toBe(40);
      expect(call.args[2]).toBe(COMBUSTION_INCINERATE_TEXTURE);
    }
    expect(register).toHaveBeenCalledTimes(2);
  });

  it("throws when incinerate PVFX is missing", () => {
    const scene = fakeScene({
      textures: PVFX_FX_ASSETS.map((a) => a.key).filter(
        (k) => k !== COMBUSTION_INCINERATE_TEXTURE,
      ),
    });
    expect(() =>
      playCombustionIncinerateFx(asScene(scene), 0, 0, 0, 0, 64),
    ).toThrow(/PVFX texture missing.*combustion/);
  });
});
