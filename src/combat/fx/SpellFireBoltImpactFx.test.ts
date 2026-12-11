import { describe, expect, it, vi } from "vitest";
import {
  PVFX_ANIM,
  PVFX_FX_ASSETS,
  PVFX_TEXTURE,
} from "../../content/combatPvfxAssets";
import type { PlayerProjectile } from "../../entities/Projectile";
import { asScene, fakeGameObject, fakeScene } from "../../test/fakeScene";
import { attachPvfxProjectileFx } from "./SpellPvfxProjectileFx";
import {
  finishFireBoltProjectileHit,
  playFireBoltImpactFx,
} from "./SpellFireBoltImpactFx";

const pvfxTextures = PVFX_FX_ASSETS.map((a) => a.key);

function projectileMovingEast(): PlayerProjectile {
  const sprite = fakeGameObject("physics.sprite", [0, 0]);
  sprite.setVelocity(300, 0);
  return { sprite } as unknown as PlayerProjectile;
}

describe("playFireBoltImpactFx", () => {
  it("throws when the PVFX impact clip is not loaded", () => {
    expect(() => playFireBoltImpactFx(asScene(fakeScene()), 0, 0)).toThrow(
      /PVFX texture missing \(fire_bolt impact\)/,
    );
  });

  it("plays the impact one-shot and self-destroys", () => {
    const scene = fakeScene({ textures: pvfxTextures });
    const register = vi.fn();
    playFireBoltImpactFx(asScene(scene), 4, 5, 0.25, register);
    const [s] = scene.made("sprite");
    expect(s!.args).toEqual([4, 5, PVFX_TEXTURE.fireballImpact]);
    expect(s!.last("play")).toEqual([PVFX_ANIM.fireballImpact]);
    expect(s!.last("setDisplaySize")).toEqual([64 * 1.85, 56 * 1.85]);
    expect(register).toHaveBeenCalledWith(s);
    s!.emit("animationcomplete");
    expect(s!.destroyed).toBe(true);
  });
});

describe("finishFireBoltProjectileHit", () => {
  it("plays impact at the projectile body when no flight overlay", () => {
    const scene = fakeScene({ textures: pvfxTextures });
    const projectile = projectileMovingEast();
    projectile.sprite.x = 3;
    projectile.sprite.y = 7;
    finishFireBoltProjectileHit(asScene(scene), projectile);
    const [impact] = scene.made("sprite");
    expect(impact!.args).toEqual([3, 7, PVFX_TEXTURE.fireballImpact]);
  });

  it("clears the flight overlay then plays impact at its position", () => {
    const scene = fakeScene({ textures: pvfxTextures });
    const projectile = projectileMovingEast();
    attachPvfxProjectileFx(
      asScene(scene),
      projectile,
      PVFX_TEXTURE.fireballFlight,
    );
    const [overlay] = scene.made("sprite");
    overlay!.setPosition(8, 9);
    finishFireBoltProjectileHit(asScene(scene), projectile);
    expect(overlay!.destroyed).toBe(true);
    expect(projectile.pvfxFlightFx).toBeUndefined();
    const impact = scene.made("sprite")[1]!;
    expect(impact.args).toEqual([8, 9, PVFX_TEXTURE.fireballImpact]);
  });

  it("turns the impact to the shot's exact travel direction", () => {
    const scene = fakeScene({ textures: pvfxTextures });
    // The body velocity is already stopped here: only the cached angle is left.
    const projectile = projectileMovingEast();
    projectile.travelAngleRad = -Math.PI * 0.45;
    finishFireBoltProjectileHit(asScene(scene), projectile);
    const [impact] = scene.made("sprite");
    expect(impact!.last("setRotation")).toEqual([-Math.PI * 0.45]);
  });
});
