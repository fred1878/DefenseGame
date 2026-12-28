import Phaser from "phaser";
import { describe, expect, it, vi } from "vitest";

vi.mock("../../config/worldScale", () => ({
  worldDisplayPx: (px: number) => px,
  worldUnit: (wu: number) => wu,
}));
import {
  PVFX_ANIM,
  PVFX_FROST_ARMOR_ORIGIN_X,
  PVFX_FROST_ARMOR_ORIGIN_Y,
  PVFX_FROST_ARMOR_SHELL_ANCHOR_OFFSET_WU,
  PVFX_FROST_ARMOR_SHELL_DISPLAY_PX,
  PVFX_FROST_ARMOR_SHELL_DISPLAY_SCALE,
  PVFX_TEXTURE,
} from "../../content/combatPvfxAssets";
import { asScene, fakeScene } from "../../test/fakeScene";
import { FrostArmorShellFx } from "./FrostArmorShellFx";

describe("FrostArmorShellFx", () => {
  it("does nothing when the frost-armor texture is missing", () => {
    const scene = fakeScene();
    const register = vi.fn();
    const fx = new FrostArmorShellFx(asScene(scene), register);
    fx.start(12, 34);
    expect(scene.made("sprite")).toHaveLength(0);
    expect(register).not.toHaveBeenCalled();
  });

  it("anchors the loop on the player body centre like other player buff FX", () => {
    const scene = fakeScene({
      textures: [PVFX_TEXTURE.frostArmor],
      anims: [PVFX_ANIM.frostArmorLoop],
    });
    const register = vi.fn();
    const fx = new FrostArmorShellFx(asScene(scene), register);
    fx.start(12, 34);

    const sprite = scene.made("sprite")[0]!;
    expect(sprite.args[0]).toBe(12);
    expect(sprite.args[1]).toBe(34 + PVFX_FROST_ARMOR_SHELL_ANCHOR_OFFSET_WU);
    expect(sprite.last("setBlendMode")).toEqual([Phaser.BlendModes.ADD]);
    expect(sprite.last("setOrigin")).toEqual([
      PVFX_FROST_ARMOR_ORIGIN_X,
      PVFX_FROST_ARMOR_ORIGIN_Y,
    ]);
    expect(PVFX_FROST_ARMOR_ORIGIN_X).toBe(0.5);
    expect(PVFX_FROST_ARMOR_ORIGIN_Y).toBe(0.5);
    const expectedW =
      PVFX_FROST_ARMOR_SHELL_DISPLAY_PX * PVFX_FROST_ARMOR_SHELL_DISPLAY_SCALE;
    expect(sprite.last("setDisplaySize")).toEqual([
      expectedW,
      expectedW * (64 / 60),
    ]);
    expect(PVFX_FROST_ARMOR_SHELL_DISPLAY_SCALE).toBe(1.65);
    expect(register).toHaveBeenCalledOnce();
  });
});
