import { describe, expect, it, vi } from "vitest";
import {
  PVFX_ANIM,
  PVFX_FX_ASSETS,
  PVFX_SHADOW_BOLT_SOURCE_H,
  PVFX_SHADOW_BOLT_SOURCE_W,
  PVFX_TEXTURE,
} from "../../content/combatPvfxAssets";
import type { PlayerProjectile } from "../../entities/Projectile";
import { asScene, fakeGameObject, fakeScene } from "../../test/fakeScene";
import { attachPvfxProjectileFx } from "./SpellPvfxProjectileFx";
import {
  finishShadowBoltProjectileHit,
  playShadowBoltImpactFx,
} from "./SpellShadowBoltImpactFx";

const pvfxTextures = PVFX_FX_ASSETS.map((a) => a.key);

function projectileMovingEast(): PlayerProjectile {
  const sprite = fakeGameObject("physics.sprite", [0, 0]);
  sprite.setVelocity(300, 0);
  return { sprite } as unknown as PlayerProjectile;
}

describe("playShadowBoltImpactFx", () => {
  it("throws when the PVFX impact clip is not loaded", () => {
    expect(() => playShadowBoltImpactFx(asScene(fakeScene()), 0, 0)).toThrow(
      /PVFX texture missing \(shadow_bolt impact\)/,
    );
  });

  it("plays the impact one-shot and self-destroys", () => {
    const scene = fakeScene({ textures: pvfxTextures });
    const register = vi.fn();
    playShadowBoltImpactFx(asScene(scene), 4, 5, 0.25, register);
    const [s] = scene.made("sprite");
    expect(s!.args).toEqual([4, 5, PVFX_TEXTURE.shadowBoltImpact]);
    expect(s!.last("play")).toEqual([PVFX_ANIM.shadowBoltImpact]);
    expect(s!.last("setDisplaySize")).toEqual([112 * 1.85, 56 * 1.85]);
    expect(s!.last("setOrigin")).toEqual([
      20 / PVFX_SHADOW_BOLT_SOURCE_W,
      19 / PVFX_SHADOW_BOLT_SOURCE_H,
    ]);
    expect(register).toHaveBeenCalledWith(s);
    s!.emit("animationcomplete");
    expect(s!.destroyed).toBe(true);
  });
});

describe("finishShadowBoltProjectileHit", () => {
  it("clears the flight overlay then plays impact at its position", () => {
    const scene = fakeScene({ textures: pvfxTextures });
    const projectile = projectileMovingEast();
    attachPvfxProjectileFx(
      asScene(scene),
      projectile,
      PVFX_TEXTURE.shadowBoltFlight,
    );
    const [overlay] = scene.made("sprite");
    overlay!.setPosition(8, 9);
    finishShadowBoltProjectileHit(asScene(scene), projectile);
    expect(overlay!.destroyed).toBe(true);
    expect(projectile.pvfxFlightFx).toBeUndefined();
    const impact = scene.made("sprite")[1]!;
    expect(impact.args).toEqual([8, 9, PVFX_TEXTURE.shadowBoltImpact]);
  });
});
