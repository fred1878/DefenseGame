import { afterEach, describe, expect, it } from "vitest";
import {
  getSfxVolumePercent,
  SFX_VOLUME_STEPS,
  setSfxVolumePercent,
  sfxVolumeScale,
} from "./sfxVolume";

afterEach(() => setSfxVolumePercent(100));

describe("sfxVolume", () => {
  it("starts at full volume", () => {
    expect(getSfxVolumePercent()).toBe(100);
    expect(sfxVolumeScale()).toBe(1);
  });

  it("clamps and rounds the percentage", () => {
    setSfxVolumePercent(50);
    expect(sfxVolumeScale()).toBe(0.5);
    setSfxVolumePercent(140);
    expect(getSfxVolumePercent()).toBe(100);
    setSfxVolumePercent(-3);
    expect(getSfxVolumePercent()).toBe(0);
    setSfxVolumePercent(33.6);
    expect(getSfxVolumePercent()).toBe(34);
  });

  it("ignores values that are not numbers", () => {
    setSfxVolumePercent(25);
    setSfxVolumePercent(Number.NaN);
    expect(getSfxVolumePercent()).toBe(25);
  });

  it("offers steps the debug menu can cycle", () => {
    expect([...SFX_VOLUME_STEPS]).toEqual([0, 25, 50, 75, 100]);
  });
});
