import { describe, expect, it, vi } from "vitest";
import { asScene, fakeScene, finishTween } from "../../test/fakeScene";
import {
  GEAR_FX_COLOR,
  showGearAuraPulseFx,
  showGearDetonationFx,
} from "./GearReactionFx";

describe("showGearAuraPulseFx", () => {
  it("strokes a ring at the pulse radius in the mechanic's colour", () => {
    const scene = fakeScene();
    const register = vi.fn();
    showGearAuraPulseFx(asScene(scene), 100, 120, 160, "lightning", register);
    const gfx = scene.made("graphics")[0]!;
    expect(gfx.last("setPosition")).toEqual([100, 120]);
    expect(gfx.last("strokeCircle")).toEqual([0, 0, 160]);
    expect(gfx.last("lineStyle")).toEqual([3, GEAR_FX_COLOR.lightning, 0.8]);
    expect(gfx.last("setScale")).toEqual([0.35]);
    expect(register).toHaveBeenCalledWith(gfx);
  });

  it("expands once and cleans itself up", () => {
    const scene = fakeScene();
    showGearAuraPulseFx(asScene(scene), 0, 0, 90, "fire");
    const gfx = scene.made("graphics")[0]!;
    const tween = scene.tweenConfigs.at(-1)!;
    expect(tween.duration).toBe(340);
    finishTween(tween);
    expect(gfx.destroyed).toBe(true);
  });

  it("draws nothing for a zero radius", () => {
    const scene = fakeScene();
    showGearAuraPulseFx(asScene(scene), 0, 0, 0, "lightning");
    expect(scene.created).toHaveLength(0);
  });
});

describe("showGearDetonationFx", () => {
  it("blasts at the victim with the detonation's own radius", () => {
    const scene = fakeScene();
    const register = vi.fn();
    showGearDetonationFx(asScene(scene), 50, 60, 120, "fire", register);
    const gfx = scene.made("graphics")[0]!;
    expect(gfx.last("setPosition")).toEqual([50, 60]);
    expect(gfx.last("fillCircle")).toEqual([0, 0, 120]);
    expect(gfx.last("strokeCircle")).toEqual([0, 0, 120]);
    expect(gfx.last("lineStyle")).toEqual([4, GEAR_FX_COLOR.fire, 0.95]);
    expect(gfx.last("setScale")).toEqual([0.2]);
    expect(register).toHaveBeenCalledWith(gfx);
    const tween = scene.tweenConfigs.at(-1)!;
    expect(tween.duration).toBe(280);
    finishTween(tween);
    expect(gfx.destroyed).toBe(true);
  });
});
