import { describe, expect, it, vi } from "vitest";
import { asScene, fakeGameObject, fakeScene } from "../../test/fakeScene";

vi.mock("../../content/combatPvfxAssets", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../content/combatPvfxAssets")>();
  return {
    ...actual,
    PVFX_FX_ASSETS: actual.PVFX_FX_ASSETS.filter(
      (asset) => asset.key !== actual.PVFX_TEXTURE.fireballFlight,
    ),
    projectileTextureRotationOffset: () => undefined,
    registerCombatPvfxAnimations: () => undefined,
  };
});

import { PVFX_ANIM, PVFX_TEXTURE } from "../../content/combatPvfxAssets";
import type { PlayerProjectile } from "../../entities/Projectile";
import { attachPvfxProjectileFx } from "./SpellPvfxProjectileFx";

describe("SpellPvfxProjectileFx branch closure", () => {
  it("falls back when the flight asset and rotation offset are missing", () => {
    const scene = fakeScene({ anims: [PVFX_ANIM.fireballFlight] });
    const sprite = fakeGameObject("physics.sprite", [5, 6]);
    sprite.setVelocity(1, 0);
    const projectile = { sprite } as unknown as PlayerProjectile;

    attachPvfxProjectileFx(
      asScene(scene),
      projectile,
      PVFX_TEXTURE.fireballFlight,
    );

    const overlay = scene.made("sprite")[0]!;
    expect(overlay.last("setDisplaySize")).toEqual([48, 32]);
    expect(overlay.last("setRotation")![0]).toBeCloseTo(0);
  });
});
