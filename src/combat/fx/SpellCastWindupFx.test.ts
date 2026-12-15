import { describe, expect, it, vi } from "vitest";
import { DEFENSE_RENDER_DEPTH } from "../../config";
import {
  PVFX_ANIM,
  PVFX_FX_ASSETS,
  PVFX_TEXTURE,
} from "../../content/combatPvfxAssets";
import {
  ICE_FX_ANIM,
  ICE_FX_ASSETS,
  ICE_FX_CAST_START_ALPHA,
  ICE_FX_CAST_START_DISPLAY_PX,
  ICE_FX_TEXTURE,
} from "../../content/iceFxAssets";
import type { SpellCastWindupArt } from "../../content/spellCastWindupArt";
import { asScene, fakeScene } from "../../test/fakeScene";
import { SpellCastWindupFx } from "./SpellCastWindupFx";

const iceTextures = ICE_FX_ASSETS.map((a) => a.key);
const iceAnims = Object.values(ICE_FX_ANIM);
const pvfxTextures = PVFX_FX_ASSETS.map((a) => a.key);
const pvfxAnims = Object.values(PVFX_ANIM);

const fireArt: SpellCastWindupArt = {
  texture: PVFX_TEXTURE.firePillar,
  anim: PVFX_ANIM.firePillar,
  width: 140 * (64 / 112),
  height: 140,
  originY: 102 / 112,
  footOffsetWu: 28,
  behindCaster: true,
  alpha: 0.85,
  pack: "pvfx",
};

const iceArt: SpellCastWindupArt = {
  texture: ICE_FX_TEXTURE.castStart,
  anim: ICE_FX_ANIM.castStart,
  width: ICE_FX_CAST_START_DISPLAY_PX,
  height: ICE_FX_CAST_START_DISPLAY_PX,
  originY: 0.5,
  footOffsetWu: 0,
  behindCaster: false,
  alpha: ICE_FX_CAST_START_ALPHA,
  pack: "ice",
};

describe("SpellCastWindupFx", () => {
  it("throws when the PVFX cast sheet is not loaded", () => {
    expect(() =>
      new SpellCastWindupFx(asScene(fakeScene())).start(0, 0, 400, fireArt),
    ).toThrow(/PVFX texture missing \(cast windup\)/);
  });

  it("throws when the ice pack is not loaded", () => {
    expect(() =>
      new SpellCastWindupFx(asScene(fakeScene())).start(0, 0, 400, iceArt),
    ).toThrow(/cast windup/);
  });

  it("plays the art on the caster, retimed to the cast, and self-replaces", () => {
    const scene = fakeScene({ textures: pvfxTextures, anims: pvfxAnims });
    scene.anims.get = (key: string) => ({ key, duration: 600 }) as never;
    const register = vi.fn();
    const fx = new SpellCastWindupFx(asScene(scene));
    fx.start(10, 20, 300, fireArt, register);
    const [s] = scene.made("sprite");
    // Base 28 wu below the caster centre, behind the hero sprite.
    expect(s!.args).toEqual([10, 48, PVFX_TEXTURE.firePillar]);
    expect(s!.last("setDepth")).toEqual([DEFENSE_RENDER_DEPTH.casterWindupFx]);
    expect(s!.last("setAlpha")).toEqual([0.85]);
    expect(s!.last("setOrigin")).toEqual([0.5, 102 / 112]);
    expect(s!.last("setDisplaySize")).toEqual([140 * (64 / 112), 140]);
    expect(s!.last("play")).toEqual([PVFX_ANIM.firePillar]);
    expect((s!.anims as { timeScale: number }).timeScale).toBe(2);
    expect(register).toHaveBeenCalledWith(s);

    fx.follow(30, 40);
    expect(s!.last("setPosition")).toEqual([30, 68]);

    // A restart replaces the old sprite.
    fx.start(0, 0, 0, fireArt);
    expect(s!.destroyed).toBe(true);
    const next = scene.made("sprite")[1]!;
    expect((next.anims as { timeScale: number }).timeScale).toBe(1);
    fx.stop();
    expect(next.destroyed).toBe(true);
    // Follow after stop is harmless.
    fx.follow(1, 1);
    expect(next.callsTo("setPosition")).toHaveLength(0);
  });

  it("plays the ice cast start through the ice pack", () => {
    const scene = fakeScene({ textures: iceTextures, anims: iceAnims });
    const fx = new SpellCastWindupFx(asScene(scene));
    fx.start(4, 5, 500, iceArt);
    const [s] = scene.made("sprite");
    expect(s!.args).toEqual([4, 5, ICE_FX_TEXTURE.castStart]);
    expect(s!.last("setDepth")).toEqual([DEFENSE_RENDER_DEPTH.playerCombatFx]);
    expect(s!.last("setOrigin")).toEqual([0.5, 0.5]);
    expect(s!.last("setDisplaySize")).toEqual([
      ICE_FX_CAST_START_DISPLAY_PX,
      ICE_FX_CAST_START_DISPLAY_PX,
    ]);
    expect(s!.last("play")).toEqual([ICE_FX_ANIM.castStart]);
    fx.stop();
  });

  it("uses a null clip duration as no retime", () => {
    const scene = fakeScene({ textures: [PVFX_TEXTURE.firePillar] });
    scene.anims.get = () => undefined as never;
    scene.anims.exists = () => true;
    const fx = new SpellCastWindupFx(asScene(scene));
    fx.start(0, 0, 400, fireArt);
    const [s] = scene.made("sprite");
    expect((s!.anims as { timeScale: number }).timeScale).toBe(1);
    fx.stop();
  });
});
