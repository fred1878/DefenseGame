import { describe, expect, it } from "vitest";
import { asScene, fakeScene } from "../../test/fakeScene";
import { PVFX_ANIM, PVFX_FX_ASSETS } from "../../content/combatPvfxAssets";
import { ConeOfFireIncinerateChannelFx } from "./ConeOfFireIncinerateChannelFx";
import {
  coneOfFireIncinerateCancelPolicy,
  coneOfFireInterruptFrameIndex,
  coneOfFirePostTickExtensionEndMs,
} from "./coneOfFireIncinerateTimeline";

function sceneWithIncinerate() {
  const allKeys = PVFX_FX_ASSETS.map((a) => a.key);
  const scene = fakeScene({
    textures: allKeys,
    anims: Object.values(PVFX_ANIM),
  });
  scene.anims.get = (key: string) =>
    key === PVFX_ANIM.incinerate ? { key, duration: 1260 } : undefined;
  return asScene(scene);
}

/** Headless policy checks aligned with {@link ConeOfFireIncinerateChannelFx.onChannelInterrupt}. */
function interruptStopAtMs(elapsedMs: number): number | "now" {
  const policy = coneOfFireIncinerateCancelPolicy(
    elapsedMs,
    coneOfFireInterruptFrameIndex(elapsedMs),
  );
  if (policy === "extendThroughFrame7") {
    const windowEnd = coneOfFirePostTickExtensionEndMs(elapsedMs);
    if (windowEnd !== null) return windowEnd;
  }
  return "now";
}

describe("ConeOfFireIncinerateChannelFx interrupt timing", () => {
  it("plays through 625 ms when cancel lands on frame 5 at 531 ms", () => {
    expect(interruptStopAtMs(531)).toBe(625);
  });

  it("stops immediately when cancel lands at 650 ms in frames 1–3", () => {
    expect(interruptStopAtMs(650)).toBe("now");
  });
});

describe("ConeOfFireIncinerateChannelFx", () => {
  it("extends interrupt through the post-tick window", () => {
    const fx = new ConeOfFireIncinerateChannelFx(sceneWithIncinerate());
    fx.start(0, 0, 0, 128);
    fx.update(531);
    fx.onChannelInterrupt();
    expect(fx.isActive()).toBe(true);
    fx.update(100);
    expect(fx.isActive()).toBe(false);
  });

  it("stops immediately when interrupted in the loop ramp", () => {
    const fx = new ConeOfFireIncinerateChannelFx(sceneWithIncinerate());
    fx.start(0, 0, 0, 128);
    fx.update(650);
    fx.onChannelInterrupt();
    expect(fx.isActive()).toBe(false);
  });

  it("plays the tail after a natural channel complete", () => {
    const fx = new ConeOfFireIncinerateChannelFx(sceneWithIncinerate());
    fx.start(0, 0, 0, 128);
    fx.update(750);
    fx.onChannelComplete();
    expect(fx.isActive()).toBe(true);
    fx.update(400);
    expect(fx.isActive()).toBe(true);
    fx.update(50);
    expect(fx.isActive()).toBe(false);
  });
});
