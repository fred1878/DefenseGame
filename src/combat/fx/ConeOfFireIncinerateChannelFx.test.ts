import { describe, expect, it } from "vitest";
import { asScene, fakeScene } from "../../test/fakeScene";
import {
  PVFX_ANIM,
  PVFX_FX_ASSETS,
  PVFX_TEXTURE,
} from "../../content/combatPvfxAssets";
import { FIRE_CONE_FAN_LIFETIME_MS } from "./ConeOfFireFanFx";
import {
  ConeOfFireIncinerateChannelFx,
  type FireConeChannelTiming,
} from "./ConeOfFireIncinerateChannelFx";

/**
 * The cone_of_fire spell row's numbers: 72° arc, a 400 ms tick and three ticks
 * in its 1200 ms channel.
 */
const SPELL: FireConeChannelTiming = { arcDeg: 72, tickMs: 400, waves: 3 };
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

function startFx(
  scene: ReturnType<typeof fireScene>,
  timing: FireConeChannelTiming = SPELL,
) {
  const fx = new ConeOfFireIncinerateChannelFx(asScene(scene));
  fx.start(0, 0, 0, CONE_RANGE_PX, timing);
  return fx;
}

describe("ConeOfFireIncinerateChannelFx", () => {
  it("throws one fan per wave and stops at the wave count", () => {
    const scene = fireScene();
    const fx = startFx(scene);

    expect(flameCount(scene)).toBe(0);
    for (let wave = 1; wave <= SPELL.waves; wave++) {
      fx.update(SPELL.tickMs);
      expect(flameCount(scene)).toBe(wave * FLAMES_PER_WAVE);
    }
    fx.update(SPELL.tickMs);
    expect(flameCount(scene)).toBe(SPELL.waves * FLAMES_PER_WAVE);
  });

  it("paces the fans from the tick and the wave count it is given", () => {
    const scene = fireScene();
    // A retuned row: a 250 ms tick and four ticks in the channel.
    const fx = startFx(scene, { arcDeg: 72, tickMs: 250, waves: 4 });

    fx.update(249);
    expect(flameCount(scene)).toBe(0);
    fx.update(1);
    expect(flameCount(scene)).toBe(FLAMES_PER_WAVE);
    // The remaining three ticks land inside the next four ticks of time.
    fx.update(999);
    expect(flameCount(scene)).toBe(4 * FLAMES_PER_WAVE);
    fx.update(250);
    expect(flameCount(scene)).toBe(4 * FLAMES_PER_WAVE);
  });

  it("stays alive until the last fan has played out, then stops", () => {
    const fx = startFx(fireScene());
    fx.update(SPELL.tickMs * SPELL.waves);
    expect(fx.isActive()).toBe(true);
    fx.update(FIRE_CONE_FAN_LIFETIME_MS - 1);
    expect(fx.isActive()).toBe(true);
    fx.update(2);
    expect(fx.isActive()).toBe(false);
  });

  it("lets the fan on screen finish when interrupted mid-wave", () => {
    const fx = startFx(fireScene());
    // Wave 1 is out; its fan ends at one tick plus one fan's life.
    fx.update(SPELL.tickMs + 50);
    fx.onChannelInterrupt();
    expect(fx.isActive()).toBe(true);
    fx.update(FIRE_CONE_FAN_LIFETIME_MS - 51);
    expect(fx.isActive()).toBe(true);
    fx.update(2);
    expect(fx.isActive()).toBe(false);
  });

  it("stops at once when interrupted before the first wave", () => {
    const fx = startFx(fireScene());
    fx.update(SPELL.tickMs - 1);
    fx.onChannelInterrupt();
    expect(fx.isActive()).toBe(false);
  });

  it("clears its sprites on stop", () => {
    const scene = fireScene();
    const fx = startFx(scene);
    fx.update(SPELL.tickMs);
    const sprites = scene
      .made("sprite")
      .filter((s) => s.args[2] === PVFX_TEXTURE.groundFlames);
    fx.stop();
    expect(sprites.every((s) => s.destroyed)).toBe(true);
  });
});
