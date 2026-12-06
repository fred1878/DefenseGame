import { describe, expect, it } from "vitest";
import { asScene, fakeScene } from "../test/fakeScene";
import {
  FROST_NOVA_FX_ANIM,
  FROST_NOVA_FX_ASSETS,
  FROST_NOVA_FX_TEXTURE,
  frostNovaBurstFrameCount,
  frostNovaFxPackLoaded,
  registerFrostNovaFxAnimations,
} from "./frostNovaFxAssets";

describe("registerFrostNovaFxAnimations", () => {
  it("creates the shortened burst anim (12 frames, one-shot)", () => {
    const scene = fakeScene({
      textures: [FROST_NOVA_FX_TEXTURE.burst],
    });
    registerFrostNovaFxAnimations(asScene(scene));

    const created = scene.anims.create.mock.calls.map(
      (c) =>
        c[0] as unknown as { key: string; frames: unknown[]; repeat: number },
    );
    expect(created.map((c) => c.key)).toEqual([FROST_NOVA_FX_ANIM.burst]);
    expect(created[0]!.frames).toHaveLength(frostNovaBurstFrameCount());
    expect(created[0]!.repeat).toBe(0);
  });

  it("manifest keys match the texture keys the FX code looks up", () => {
    expect(FROST_NOVA_FX_ASSETS.map((a) => a.key).sort()).toEqual(
      Object.values(FROST_NOVA_FX_TEXTURE).sort(),
    );
  });

  it("frostNovaFxPackLoaded needs every sheet", () => {
    const keys = FROST_NOVA_FX_ASSETS.map((a) => a.key);
    expect(frostNovaFxPackLoaded(asScene(fakeScene({ textures: keys })))).toBe(
      true,
    );
    expect(
      frostNovaFxPackLoaded(asScene(fakeScene({ textures: keys.slice(1) }))),
    ).toBe(false);
  });
});
