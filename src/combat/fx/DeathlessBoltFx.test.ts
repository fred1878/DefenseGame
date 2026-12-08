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
    expect(scene.made("circle")).toHaveLength(0);
    expect(register).toHaveBeenCalledWith(bolt);
    const tween = scene.tweenConfigs[0]!;
    expect(tween.targets).toBe(bolt);
    // 220 px at 1100 px/s.
    expect(tween.duration).toBe(200);
    finishTween(tween);
    expect(bolt.destroyed).toBe(true);
  });

  it("gives the shadow bolt a pale core over a violet aura", () => {
    const scene = fakeScene({ textures: [COMBAT_FX_TEXTURE.spellFireBolt] });
    const register = vi.fn();
    playDeathlessBoltFx(
      asScene(scene),
      { x: 10, y: 10 },
      { x: 30, y: 10 },
      "shadow",
      register,
    );
    const bolt = scene.made("image")[0]!;
    const aura = scene.made("circle")[0]!;
    // Brighter than the wraith's 0xc9b6ff tint, so the two never merge.
    expect(bolt.last("setTint")?.[0]).toBe(0xf0e6ff);
    expect(aura.args.slice(3)).toEqual([0x7b4dff, 0.5]);
    // The aura sits behind the core and both fly together.
    expect(aura.last("setDepth")?.[0]).toBeLessThan(
      bolt.last("setDepth")?.[0] as number,
    );
    expect(register.mock.calls.map((c) => c[0])).toEqual([aura, bolt]);
    const tween = scene.tweenConfigs[0]!;
    expect(tween.targets).toEqual([aura, bolt]);
    finishTween(tween);
    expect(bolt.destroyed).toBe(true);
    expect(aura.destroyed).toBe(true);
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
      "shadow",
    );
    expect(scene.made("image")).toHaveLength(0);
    expect(scene.made("circle")).toHaveLength(0);
    expect(scene.tweenConfigs).toHaveLength(0);
  });
});
