import { describe, expect, it, vi } from "vitest";
import {
  FIRE_BLAST_FX_TEXTURE,
  fireBlastBurstDisplaySize,
} from "../../content/fireBlastFxAssets";
import { asScene, fakeScene } from "../../test/fakeScene";
import { playFireBlastFireNovaFx } from "./FireBlastFireNovaFx";

describe("playFireBlastFireNovaFx", () => {
  it("plays at the ground aim point scaled to blast radius", () => {
    const scene = fakeScene({
      textures: [FIRE_BLAST_FX_TEXTURE.burst],
      anims: ["pvfx_explosions_fire_nova"],
    });
    const register = vi.fn();
    const blastRadiusPx = 50;

    playFireBlastFireNovaFx(asScene(scene), 120, 200, blastRadiusPx, register);

    const sprite = scene.made("sprite")[0]!;
    expect(sprite.args[0]).toBe(120);
    expect(sprite.args[1]).toBe(200);
    const { width, height } = fireBlastBurstDisplaySize(blastRadiusPx);
    expect(sprite.last("setDisplaySize")).toEqual([width, height]);
    expect(register).toHaveBeenCalledOnce();
  });

  it("throws when fire blast art is missing", () => {
    expect(() =>
      playFireBlastFireNovaFx(asScene(fakeScene({ textures: [] })), 0, 0, 40),
    ).toThrow(/Fire blast FX not ready.*fire_blast/);
  });
});
