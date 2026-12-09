import { describe, expect, it } from "vitest";
import {
  PVFX_ANIM,
  PVFX_FX_ASSETS,
  PVFX_TEXTURE,
} from "../../content/combatPvfxAssets";
import { asScene, fakeScene } from "../../test/fakeScene";
import { showSpellConeFx } from "./SpellConeFx";

function pvfxScene() {
  return fakeScene({
    textures: PVFX_FX_ASSETS.map((a) => a.key),
    anims: Object.values(PVFX_ANIM),
  });
}

describe("showSpellConeFx", () => {
  it("fans ice shatter art across the wedge for a frost cone", () => {
    const scene = pvfxScene();
    showSpellConeFx(asScene(scene), 0, 0, 0, 100, 90, "frost");
    expect(scene.made("graphics")).toHaveLength(0);
    const sprites = scene.made("sprite");
    expect(sprites).toHaveLength(6);
    for (const sprite of sprites) {
      expect(sprite.args[2]).toBe(PVFX_TEXTURE.iceShatter);
    }
    expect(scene.tweenConfigs).toHaveLength(0);
  });

  it("plays three incinerate streams for a fire cone", () => {
    const scene = pvfxScene();
    showSpellConeFx(asScene(scene), 0, 0, 0, 100, 90, "fire");
    expect(scene.made("graphics")).toHaveLength(0);
    const sprites = scene.made("sprite");
    expect(sprites).toHaveLength(3);
    for (const sprite of sprites) {
      expect(sprite.args[2]).toBe(PVFX_TEXTURE.incinerate);
    }
  });

  it("falls back to the wedge when the PVFX pack is not loaded", () => {
    const scene = fakeScene();
    showSpellConeFx(asScene(scene), 10, 20, 0, 100, 90, "frost");
    expect(scene.made("graphics")).toHaveLength(1);
    expect(scene.made("sprite")).toHaveLength(0);
    expect(scene.tweenConfigs).toHaveLength(1);
  });

  it("keeps the wedge for a damage type with no cone art", () => {
    const scene = pvfxScene();
    showSpellConeFx(asScene(scene), 0, 0, 0, 100, 90, "shadow");
    expect(scene.made("graphics")).toHaveLength(1);
    expect(scene.made("sprite")).toHaveLength(0);
  });
});
