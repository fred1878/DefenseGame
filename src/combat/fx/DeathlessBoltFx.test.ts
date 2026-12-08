import { describe, expect, it, vi } from "vitest";
import { COMBAT_FX_TEXTURE } from "../../content/assets";
import {
  PVFX_ANIM,
  PVFX_FX_ASSETS,
  PVFX_TEXTURE,
} from "../../content/combatPvfxAssets";
import { asScene, fakeScene, finishTween } from "../../test/fakeScene";
import { playDeathlessBoltFx } from "./DeathlessBoltFx";

const pvfxTextures = PVFX_FX_ASSETS.map((a) => a.key);

describe("playDeathlessBoltFx", () => {
  it("flies the fire bolt to the target, then destroys it", () => {
    const scene = fakeScene({ textures: [COMBAT_FX_TEXTURE.spellFireBolt] });
    const register = vi.fn();
    playDeathlessBoltFx(
      asScene(scene),
      { x: 0, y: 0 },
      { x: 220, y: 0 },
      "fire",
      register,
    );
    const bolt = scene.made("image")[0]!;
    expect(bolt.args.slice(0, 3)).toEqual([
      0,
      0,
      COMBAT_FX_TEXTURE.spellFireBolt,
    ]);
    expect(register).toHaveBeenCalledWith(bolt);
    const tween = scene.tweenConfigs[0]!;
    expect(tween.targets).toBe(bolt);
    expect(tween.duration).toBe(200);
    finishTween(tween);
    expect(bolt.destroyed).toBe(true);
  });

  it("uses PVFX shadow flight and impact for the shadow bolt", () => {
    const scene = fakeScene({
      textures: [...pvfxTextures, COMBAT_FX_TEXTURE.spellFireBolt],
    });
    playDeathlessBoltFx(
      asScene(scene),
      { x: 10, y: 10 },
      { x: 30, y: 10 },
      "shadow",
    );
    const flight = scene.made("sprite")[0]!;
    expect(flight.args[2]).toBe(PVFX_TEXTURE.shadowBoltFlight);
    expect(flight.last("play")).toEqual([PVFX_ANIM.shadowBoltFlight]);
    expect(flight.callsTo("setTint")).toHaveLength(0);
    finishTween(scene.tweenConfigs[0]!);
    expect(flight.destroyed).toBe(true);
    const impact = scene.made("sprite")[1]!;
    expect(impact.args[2]).toBe(PVFX_TEXTURE.shadowBoltImpact);
  });

  it("keeps a short flight readable instead of instant", () => {
    const scene = fakeScene({ textures: [COMBAT_FX_TEXTURE.spellFireBolt] });
    playDeathlessBoltFx(asScene(scene), { x: 0, y: 0 }, { x: 1, y: 0 }, "fire");
    expect(scene.tweenConfigs[0]!.duration).toBe(90);
  });

  it("skips the fire shot when the bolt art is missing", () => {
    const scene = fakeScene({ textures: [] });
    playDeathlessBoltFx(
      asScene(scene),
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      "fire",
    );
    expect(scene.made("image")).toHaveLength(0);
    expect(scene.tweenConfigs).toHaveLength(0);
  });

  it("throws when shadow PVFX clips are missing", () => {
    const scene = fakeScene({ textures: [] });
    expect(() =>
      playDeathlessBoltFx(
        asScene(scene),
        { x: 0, y: 0 },
        { x: 40, y: 0 },
        "shadow",
      ),
    ).toThrow(/PVFX texture missing \(deathless shadow bolt flight\)/);
  });
});
