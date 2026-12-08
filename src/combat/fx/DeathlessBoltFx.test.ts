import { describe, expect, it, vi } from "vitest";
import { COMBAT_FX_TEXTURE } from "../../content/assets";
import { asScene, fakeScene, finishTween } from "../../test/fakeScene";
import { playDeathlessBoltFx } from "./DeathlessBoltFx";

describe("playDeathlessBoltFx", () => {
  it("flies the fire bolt to the target, then destroys it", () => {
    const scene = fakeScene({ textures: [COMBAT_FX_TEXTURE.spellFireBolt] });
    const register = vi.fn();
    playDeathlessBoltFx(
      asScene(scene),
      { x: 0, y: 0 },
      { x: 220, y: 0 },
      "fire",
      register,
    );
    const bolt = scene.made("image")[0]!;
    expect(bolt.args.slice(0, 3)).toEqual([
      0,
      0,
      COMBAT_FX_TEXTURE.spellFireBolt,
    ]);
    expect(bolt.callsTo("setTint")).toHaveLength(0);
    expect(register).toHaveBeenCalledWith(bolt);
    const tween = scene.tweenConfigs[0]!;
    expect(tween.targets).toBe(bolt);
    // 220 px at 1100 px/s.
    expect(tween.duration).toBe(200);
    finishTween(tween);
    expect(bolt.destroyed).toBe(true);
  });

  it("tints the shadow bolt purple", () => {
    const scene = fakeScene({ textures: [COMBAT_FX_TEXTURE.spellFireBolt] });
    playDeathlessBoltFx(
      asScene(scene),
      { x: 10, y: 10 },
      { x: 30, y: 10 },
      "shadow",
    );
    expect(scene.made("image")[0]!.last("setTint")?.[0]).toBe(0xa77dff);
  });

  it("keeps a short flight readable instead of instant", () => {
    const scene = fakeScene({ textures: [COMBAT_FX_TEXTURE.spellFireBolt] });
    playDeathlessBoltFx(asScene(scene), { x: 0, y: 0 }, { x: 1, y: 0 }, "fire");
    expect(scene.tweenConfigs[0]!.duration).toBe(90);
  });

  it("skips the shot when the bolt art is missing", () => {
    const scene = fakeScene({ textures: [] });
    playDeathlessBoltFx(
      asScene(scene),
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      "fire",
    );
    expect(scene.made("image")).toHaveLength(0);
    expect(scene.tweenConfigs).toHaveLength(0);
  });
});
