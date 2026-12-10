import { describe, expect, it } from "vitest";
import { asScene, fakeScene } from "../../test/fakeScene";
import {
  PVFX_ANIM,
  PVFX_FX_ASSETS,
  PVFX_TEXTURE,
} from "../../content/combatPvfxAssets";
import { FIRE_CONE_FAN_LIFETIME_MS } from "./ConeOfFireFanFx";
import {
  CONE_FIRE_CHANNEL_MS,
  CONE_FIRE_TICK_MS,
  ConeOfFireIncinerateChannelFx,
} from "./ConeOfFireIncinerateChannelFx";

/** Cone of Fire's authored arc. */
const CONE_ARC_DEG = 72;
/** Flames in one fan: 3 + 4 + 3. */
const FLAMES_PER_WAVE = 10;
const CONE_RANGE_PX = 220;

function fireScene() {
  return fakeScene({
    textures: PVFX_FX_ASSETS.map((a) => a.key),
    anims: Object.values(PVFX_ANIM),
  });
}

function flameCount(scene: ReturnType<typeof fireScene>): number {
  return scene
    .made("sprite")
    .filter((s) => s.args[2] === PVFX_TEXTURE.groundFlames).length;
}

function startFx(scene: ReturnType<typeof fireScene>) {
  const fx = new ConeOfFireIncinerateChannelFx(asScene(scene));
  fx.start(0, 0, 0, CONE_RANGE_PX, CONE_ARC_DEG);
  return fx;
}

describe("ConeOfFireIncinerateChannelFx", () => {
  it("throws one fan of flames per wave, three waves only", () => {
    const scene = fireScene();
    const fx = startFx(scene);

    expect(flameCount(scene)).toBe(0);
    for (let wave = 1; wave <= 3; wave++) {
      fx.update(CONE_FIRE_TICK_MS);
      expect(flameCount(scene)).toBe(wave * FLAMES_PER_WAVE);
    }
    fx.update(CONE_FIRE_TICK_MS);
    expect(flameCount(scene)).toBe(3 * FLAMES_PER_WAVE);
  });

  it("stays alive until the last fan has played out, then stops", () => {
    const fx = startFx(fireScene());
    fx.update(CONE_FIRE_CHANNEL_MS);
    expect(fx.isActive()).toBe(true);
    fx.update(FIRE_CONE_FAN_LIFETIME_MS - 1);
    expect(fx.isActive()).toBe(true);
    fx.update(2);
    expect(fx.isActive()).toBe(false);
  });

  it("lets the fan on screen finish when interrupted mid-wave", () => {
    const fx = startFx(fireScene());
    fx.update(CONE_FIRE_TICK_MS + 50);
    fx.onChannelInterrupt();
    expect(fx.isActive()).toBe(true);
    fx.update(FIRE_CONE_FAN_LIFETIME_MS);
    expect(fx.isActive()).toBe(false);
  });

  it("stops at once when interrupted before the first wave", () => {
    const fx = startFx(fireScene());
    fx.update(100);
    fx.onChannelInterrupt();
    expect(fx.isActive()).toBe(false);
  });

  it("clears its sprites on stop", () => {
    const scene = fireScene();
    const fx = startFx(scene);
    fx.update(CONE_FIRE_TICK_MS);
    const sprites = scene
      .made("sprite")
      .filter((s) => s.args[2] === PVFX_TEXTURE.groundFlames);
    fx.stop();
    expect(sprites.every((s) => s.destroyed)).toBe(true);
  });
});
