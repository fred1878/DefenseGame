import { describe, expect, it, vi } from "vitest";
import { COMBUSTION_INCINERATE_TEXTURE } from "../../content/combustionFxAssets";
import { PVFX_ANIM, PVFX_FX_ASSETS } from "../../content/combatPvfxAssets";
import { PLAYER_FEET_BELOW_CENTER_WU } from "../../content/playerSpriteSheets";
import { asScene, fakeScene } from "../../test/fakeScene";
import {
  COMBUSTION_INCINERATE_BURST_ROTATION_RAD,
  playCombustionIncinerateFx,
} from "./CombustionIncinerateFx";

describe("playCombustionIncinerateFx", () => {
  it("spawns one incinerate burst at the enemy foot line, burst upward", () => {
    const textures = PVFX_FX_ASSETS.map((a) => a.key);
    const scene = fakeScene({ textures, anims: Object.values(PVFX_ANIM) });
    scene.anims.get = (key: string) =>
      key === PVFX_ANIM.incinerate ? { key, duration: 1260 } : undefined;
    const register = vi.fn();
    const targetCenterY = 40;
    playCombustionIncinerateFx(asScene(scene), 80, targetCenterY, register);
    expect(scene.made("sprite")).toHaveLength(1);
    const call = scene.made("sprite")[0]!;
    expect(call.args[0]).toBe(80);
    expect(call.args[1]).toBe(targetCenterY + PLAYER_FEET_BELOW_CENTER_WU);
    expect(call.args[2]).toBe(COMBUSTION_INCINERATE_TEXTURE);
    expect(call.last("setRotation")).toEqual([
      COMBUSTION_INCINERATE_BURST_ROTATION_RAD,
    ]);
    expect(register).toHaveBeenCalledTimes(1);
  });

  it("throws when incinerate PVFX is missing", () => {
    const scene = fakeScene({
      textures: PVFX_FX_ASSETS.map((a) => a.key).filter(
        (k) => k !== COMBUSTION_INCINERATE_TEXTURE,
      ),
    });
    expect(() => playCombustionIncinerateFx(asScene(scene), 0, 0)).toThrow(
      /PVFX texture missing.*combustion/,
    );
  });
});
