import { describe, expect, it } from "vitest";
import { asScene, fakeScene } from "../test/fakeScene";
import {
  BURN_STATUS_FX_ANIM,
  BURN_STATUS_FX_ASSETS,
  BURN_STATUS_FX_TEXTURE,
  burnStatusFxPackLoaded,
  registerBurnStatusFxAnimations,
} from "./burnStatusFxAssets";

describe("registerBurnStatusFxAnimations", () => {
  it("registers a looping anim for every burn layer", () => {
    const scene = fakeScene({
      textures: BURN_STATUS_FX_ASSETS.map((a) => a.key),
    });
    registerBurnStatusFxAnimations(asScene(scene));
    const keys = scene.anims.create.mock.calls.map(
      (c) => (c[0] as { key: string }).key,
    );
    expect(keys.sort()).toEqual(Object.values(BURN_STATUS_FX_ANIM).sort());
    for (const call of scene.anims.create.mock.calls) {
      const cfg = call[0] as unknown as { repeat: number };
      expect(cfg.repeat).toBe(-1);
    }
  });

  it("manifest keys match the texture keys the FX code looks up", () => {
    expect(BURN_STATUS_FX_ASSETS.map((a) => a.key).sort()).toEqual(
      Object.values(BURN_STATUS_FX_TEXTURE).sort(),
    );
  });

  it("burnStatusFxPackLoaded needs every sheet", () => {
    const keys = BURN_STATUS_FX_ASSETS.map((a) => a.key);
    expect(burnStatusFxPackLoaded(asScene(fakeScene({ textures: keys })))).toBe(
      true,
    );
    expect(
      burnStatusFxPackLoaded(asScene(fakeScene({ textures: keys.slice(1) }))),
    ).toBe(false);
  });
});
