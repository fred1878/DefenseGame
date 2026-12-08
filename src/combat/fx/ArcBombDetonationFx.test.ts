import { describe, expect, it, vi } from "vitest";
import { DEFENSE_RENDER_DEPTH } from "../../config";
import {
  PVFX_ANIM,
  PVFX_FX_ASSETS,
  PVFX_TEXTURE,
} from "../../content/combatPvfxAssets";
import { asScene, fakeScene } from "../../test/fakeScene";
import {
  showArcBombDetonationFx,
  SMALL_EXPLOSION_PEAK_OUTER_RADIUS_PX,
  smallExplosionDisplaySize,
} from "./ArcBombDetonationFx";

describe("smallExplosionDisplaySize", () => {
  it("scales so peak art radius matches blastRadiusPx", () => {
    const blastRadiusPx = 98;
    const { width, height } = smallExplosionDisplaySize(blastRadiusPx);
    const scale = blastRadiusPx / SMALL_EXPLOSION_PEAK_OUTER_RADIUS_PX;
    expect(width / 64).toBeCloseTo(scale, 5);
    expect(height / 64).toBeCloseTo(scale, 5);
  });
});

describe("showArcBombDetonationFx", () => {
  it("plays PVFX small-explosion sized to blast radius", () => {
    const allKeys = PVFX_FX_ASSETS.map((a) => a.key);
    const scene = fakeScene({
      textures: allKeys,
      anims: Object.values(PVFX_ANIM),
    });
    const register = vi.fn();
    const blastRadiusPx = 90;

    showArcBombDetonationFx(asScene(scene), 40, 50, blastRadiusPx, register);

    expect(register).toHaveBeenCalledOnce();
    const sprite = scene.made("sprite")[0]!;
    expect(sprite.args[2]).toBe(PVFX_TEXTURE.smallExplosion);
    const { width, height } = smallExplosionDisplaySize(blastRadiusPx);
    expect(sprite.last("setDisplaySize")).toEqual([width, height]);
    expect(sprite.last("play")).toEqual([PVFX_ANIM.smallExplosion]);
  });

  it("paints over the enemy it detonates on", () => {
    const scene = fakeScene({
      textures: PVFX_FX_ASSETS.map((a) => a.key),
      anims: Object.values(PVFX_ANIM),
    });

    showArcBombDetonationFx(asScene(scene), 0, 0, 80);

    const sprite = scene.made("sprite")[0]!;
    expect(sprite.last("setDepth")![0]).toBeGreaterThan(
      DEFENSE_RENDER_DEPTH.enemy,
    );
    // Normal blending: additive let the enemy's bright sprite show through.
    expect(sprite.last("setBlendMode")).toBeUndefined();
    expect(sprite.last("setAlpha")).toEqual([1]);
  });

  it("throws when small-explosion assets are missing", () => {
    const scene = fakeScene({
      textures: PVFX_FX_ASSETS.map((a) => a.key).filter(
        (k) => k !== PVFX_TEXTURE.smallExplosion,
      ),
    });
    expect(() => showArcBombDetonationFx(asScene(scene), 0, 0, 60)).toThrow(
      /PVFX texture missing.*arc_bomb detonation/,
    );
  });
});
