import { describe, expect, it } from "vitest";
import {
  PVFX_ANIM,
  PVFX_FX_ASSETS,
  PVFX_TEXTURE,
} from "../../content/combatPvfxAssets";
import { asScene, fakeScene, finishTween } from "../../test/fakeScene";
import { showSpellConeFx } from "./SpellConeFx";

function pvfxScene() {
  return fakeScene({
    textures: PVFX_FX_ASSETS.map((a) => a.key),
    anims: Object.values(PVFX_ANIM),
  });
}

describe("showSpellConeFx", () => {
  it("covers the wedge with a frost wave and travelling ice shards", () => {
    const scene = pvfxScene();
    showSpellConeFx(asScene(scene), 0, 0, 0, 190, 90, "frost");
    // Art only: no wedge fill left on the ground.
    expect(scene.made("graphics")).toHaveLength(0);
    const sprites = scene.made("sprite");
    // Three frost-nova blasts, then 3 + 4 + 3 ice shards.
    expect(sprites).toHaveLength(13);
    expect(
      sprites.filter((s) => s.args[2] === PVFX_TEXTURE.frostNova),
    ).toHaveLength(3);
    expect(
      sprites.filter((s) => s.args[2] === PVFX_TEXTURE.iceShatter),
    ).toHaveLength(10);
    // One reveal per blast plus one travel tween per shard ring.
    expect(scene.tweenConfigs).toHaveLength(6);
  });

  it("reaches farther with every frost-nova blast along the cone", () => {
    const scene = pvfxScene();
    showSpellConeFx(asScene(scene), 0, 0, 0, 190, 90, "frost");
    const blasts = scene
      .made("sprite")
      .filter((s) => s.args[2] === PVFX_TEXTURE.frostNova);
    const distances = blasts.map((s) =>
      Math.hypot(s.x as number, s.y as number),
    );
    expect(distances).toEqual([...distances].sort((a, b) => a - b));
    const widths = blasts.map((s) => s.last("setDisplaySize")?.[0] as number);
    expect(widths).toEqual([...widths].sort((a, b) => a - b));
  });

  it("sends the far shard ring farther from the caster than the near ring", () => {
    const scene = pvfxScene();
    showSpellConeFx(asScene(scene), 0, 0, 0, 190, 60, "frost");
    const shards = scene
      .made("sprite")
      .filter((s) => s.args[2] === PVFX_TEXTURE.iceShatter);
    const distanceOf = (sprite: (typeof shards)[number]) =>
      Math.hypot(sprite.x as number, sprite.y as number);
    const starts = shards.map(distanceOf);
    // Shards spawn together near the caster, so travel is what builds the cone.
    expect(Math.max(...starts) - Math.min(...starts)).toBeLessThan(1e-6);
    for (const cfg of scene.tweenConfigs) finishTween(cfg);
    const near = shards.slice(0, 3).map(distanceOf);
    const far = shards.slice(3).map(distanceOf);
    for (const farDistance of far) {
      expect(farDistance).toBeGreaterThan(Math.max(...near));
      expect(farDistance).toBeGreaterThan(Math.max(...starts));
    }
  });

  it("plays travelling ground flames for a fire cone", () => {
    const scene = pvfxScene();
    showSpellConeFx(asScene(scene), 0, 0, 0, 100, 90, "fire");
    expect(scene.made("graphics")).toHaveLength(0);
    const sprites = scene.made("sprite");
    // 1 + 2 + 2 + 3 + 3 + 4 travelling flames, nothing else.
    expect(sprites).toHaveLength(15);
    for (const sprite of sprites) {
      expect(sprite.args[2]).toBe(PVFX_TEXTURE.groundFlames);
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
