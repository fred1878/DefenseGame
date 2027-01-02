import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getSfxVolumePercent,
  resetSfxVolume,
  SFX_VOLUME_STEPS,
  SFX_VOLUME_STORAGE_KEY,
  setSfxVolumePercent,
  sfxVolumeScale,
} from "./sfxVolume";

function memoryStorage(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    storage: {
      getItem: (key: string) => map.get(key) ?? null,
      setItem: (key: string, value: string) => {
        map.set(key, value);
      },
      removeItem: (key: string) => {
        map.delete(key);
      },
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  setSfxVolumePercent(100);
});

describe("sfxVolume", () => {
  it("starts at full volume", () => {
    vi.stubGlobal("localStorage", undefined);
    resetSfxVolume();
    expect(getSfxVolumePercent()).toBe(100);
    expect(sfxVolumeScale()).toBe(1);
  });

  it("clamps, rounds and persists the percentage", () => {
    const { map, storage } = memoryStorage();
    vi.stubGlobal("localStorage", storage);
    setSfxVolumePercent(50);
    expect(sfxVolumeScale()).toBe(0.5);
    expect(map.get(SFX_VOLUME_STORAGE_KEY)).toBe("50");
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

  it("reads a saved preference and falls back on bad or blocked storage", () => {
    vi.stubGlobal(
      "localStorage",
      memoryStorage({ [SFX_VOLUME_STORAGE_KEY]: "60" }).storage,
    );
    resetSfxVolume();
    expect(getSfxVolumePercent()).toBe(60);

    vi.stubGlobal(
      "localStorage",
      memoryStorage({ [SFX_VOLUME_STORAGE_KEY]: "garbage" }).storage,
    );
    resetSfxVolume();
    expect(getSfxVolumePercent()).toBe(100);

    vi.stubGlobal("localStorage", undefined);
    resetSfxVolume();
    expect(getSfxVolumePercent()).toBe(100);
    expect(() => setSfxVolumePercent(45)).not.toThrow();
    expect(getSfxVolumePercent()).toBe(45);

    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    });
    resetSfxVolume();
    expect(getSfxVolumePercent()).toBe(100);
    expect(() => setSfxVolumePercent(20)).not.toThrow();
    expect(getSfxVolumePercent()).toBe(20);
  });

  it("offers steps the settings buttons and debug menu can cycle", () => {
    expect([...SFX_VOLUME_STEPS]).toEqual([0, 25, 50, 75, 100]);
  });
});
