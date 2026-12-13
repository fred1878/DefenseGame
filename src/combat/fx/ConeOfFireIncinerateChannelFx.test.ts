import { describe, expect, it } from "vitest";
import { asScene, fakeScene } from "../../test/fakeScene";
import {
  PVFX_ANIM,
  PVFX_FX_ASSETS,
  PVFX_TEXTURE,
} from "../../content/combatPvfxAssets";
import { type SpellDefinition, spellById } from "../../content/spells";
import { spellChannelTickMs } from "../../content/spellTargeting";
import {
  advanceChanneledConeTicks,
  channeledConeMaxTicks,
  createChanneledConeTickState,
} from "../rules/channeledConeChannel";
import { FIRE_CONE_FAN_LIFETIME_MS } from "./ConeOfFireFanFx";
import { ConeOfFireIncinerateChannelFx } from "./ConeOfFireIncinerateChannelFx";

/**
 * The live `cone_of_fire` row, so a retune of `channelMs`, `channelTickMs` or
 * `coneArcDeg` in `public/data/spells.json` reaches this test instead of
 * leaving it green on stale numbers.
 */
function coneOfFireRow(): SpellDefinition {
  const row = spellById("cone_of_fire");
  if (!row) throw new Error("cone_of_fire is missing from the spell data");
  return row;
}
const ROW = coneOfFireRow();
const TICK_MS = spellChannelTickMs(ROW);
const WAVES = channeledConeMaxTicks(ROW);
/** Flames in one fan: 1 + 2 + 2 + 3 + 3 + 4. */
const FLAMES_PER_WAVE = 15;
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
  fx.start(0, 0, 0, CONE_RANGE_PX, ROW.coneArcDeg ?? 90);
  return fx;
}

describe("ConeOfFireIncinerateChannelFx", () => {
  it("throws one fan per damage tick and none in between", () => {
    const scene = fireScene();
    const fx = startFx(scene);
    const ticks = createChanneledConeTickState();
    // One clock: the rules layer says when a tick lands, the FX follows it.
    const step = (ms: number) => {
      fx.update(ms);
      const fired = advanceChanneledConeTicks(ticks, ROW, ms);
      fx.onWaves(fired);
      return fired;
    };

    expect(step(TICK_MS - 1)).toBe(0);
    expect(flameCount(scene)).toBe(0);
    for (let wave = 1; wave <= WAVES; wave++) {
      expect(step(1)).toBe(1);
      expect(flameCount(scene)).toBe(wave * FLAMES_PER_WAVE);
      if (wave < WAVES) expect(step(TICK_MS - 1)).toBe(0);
    }
    expect(step(TICK_MS)).toBe(0);
    expect(flameCount(scene)).toBe(WAVES * FLAMES_PER_WAVE);
  });

  it("does not drift when the row's tick changes", () => {
    const scene = fireScene();
    const retuned = { ...ROW, channelMs: 1000, channelTickMs: 250 };
    const fx = startFx(scene);
    const ticks = createChanneledConeTickState();
    const step = (ms: number) => {
      fx.update(ms);
      const fired = advanceChanneledConeTicks(ticks, retuned, ms);
      fx.onWaves(fired);
      return fired;
    };

    // 250 ms tick: no fan before 249 ms, one fan at 250 ms, four in the channel.
    expect(step(249)).toBe(0);
    expect(flameCount(scene)).toBe(0);
    expect(step(1)).toBe(1);
    expect(flameCount(scene)).toBe(FLAMES_PER_WAVE);
    // Three ticks land in one long frame: one fan covers them, not three.
    expect(step(999)).toBe(3);
    expect(step(250)).toBe(0);
    expect(flameCount(scene)).toBe(2 * FLAMES_PER_WAVE);
    expect(channeledConeMaxTicks(retuned)).toBe(4);
  });

  it("lets the last fan play out under the next one", () => {
    const scene = fireScene();
    const fx = startFx(scene);
    fx.onWaves(1);
    fx.onWaves(1);
    const flames = scene
      .made("sprite")
      .filter((s) => s.args[2] === PVFX_TEXTURE.groundFlames);
    // Neither fan is cut short when the next tick lands.
    expect(flames).toHaveLength(2 * FLAMES_PER_WAVE);
    expect(flames.every((s) => !s.destroyed)).toBe(true);
    fx.stop();
    expect(flames.every((s) => s.destroyed)).toBe(true);
  });

  it("keeps the fan on screen when the channel ends, then stops", () => {
    const fx = startFx(fireScene());
    fx.onWaves(1);
    fx.update(50);
    fx.onChannelEnd();
    expect(fx.isActive()).toBe(true);
    fx.update(FIRE_CONE_FAN_LIFETIME_MS - 51);
    expect(fx.isActive()).toBe(true);
    fx.update(2);
    expect(fx.isActive()).toBe(false);
  });

  it("stops at once when the channel ends before the first tick", () => {
    const fx = startFx(fireScene());
    fx.onChannelEnd();
    expect(fx.isActive()).toBe(false);
  });

  it("throws no fan after the channel ended", () => {
    const scene = fireScene();
    const fx = startFx(scene);
    fx.onWaves(1);
    const fans = flameCount(scene);
    fx.onChannelEnd();
    fx.onWaves(3);
    expect(flameCount(scene)).toBe(fans);
    expect(fx.isActive()).toBe(true);
  });

  it("clears its sprites on stop", () => {
    const scene = fireScene();
    const fx = startFx(scene);
    fx.onWaves(1);
    const sprites = scene
      .made("sprite")
      .filter((s) => s.args[2] === PVFX_TEXTURE.groundFlames);
    fx.stop();
    expect(sprites.every((s) => s.destroyed)).toBe(true);
  });
});
