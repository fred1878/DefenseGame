import { describe, expect, it, vi } from "vitest";
import { FROST_NOVA_FX_TEXTURE } from "../../content/frostNovaFxAssets";
import { PLAYER_FEET_BELOW_CENTER_WU } from "../../content/playerSpriteSheets";
import { asScene, fakeScene } from "../../test/fakeScene";
import { playFrostNovaBurstFx } from "./FrostNovaFx";

describe("playFrostNovaBurstFx", () => {
  it("anchors the burst at the player foot line below caster centre", () => {
    const scene = fakeScene({
      textures: [FROST_NOVA_FX_TEXTURE.burst],
      anims: ["pvfx_frost_nova_burst"],
    });
    const register = vi.fn();
    const casterCenterY = 60;

    playFrostNovaBurstFx(asScene(scene), 50, casterCenterY, 80, register);

    const sprite = scene.made("sprite")[0]!;
    expect(sprite.args[0]).toBe(50);
    expect(sprite.args[1]).toBe(casterCenterY + PLAYER_FEET_BELOW_CENTER_WU);
    expect(register).toHaveBeenCalledOnce();
  });
});
