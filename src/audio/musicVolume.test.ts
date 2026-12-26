import { afterEach, describe, expect, it, vi } from "vitest";
import {
  MUSIC_VOLUME_STORAGE_KEY,
  getMusicVolumePercent,
  musicVolumeScale,
  resetMusicVolume,
  setMusicVolumePercent,
} from "./musicVolume";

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
  setMusicVolumePercent(100);
});

describe("musicVolume", () => {
  it("starts at full volume when nothing is stored", () => {
    vi.stubGlobal("localStorage", memoryStorage().storage);
    resetMusicVolume();
    expect(getMusicVolumePercent()).toBe(100);
    expect(musicVolumeScale()).toBe(1);
  });

  it("clamps, rounds and persists changes", () => {
    const { map, storage } = memoryStorage();
    vi.stubGlobal("localStorage", storage);
    setMusicVolumePercent(50);
    expect(getMusicVolumePercent()).toBe(50);
    expect(musicVolumeScale()).toBe(0.5);
    expect(map.get(MUSIC_VOLUME_STORAGE_KEY)).toBe("50");

    setMusicVolumePercent(140);
    expect(getMusicVolumePercent()).toBe(100);
    setMusicVolumePercent(-3);
    expect(getMusicVolumePercent()).toBe(0);
    setMusicVolumePercent(33.6);
    expect(getMusicVolumePercent()).toBe(34);
  });

  it("ignores values that are not numbers", () => {
    setMusicVolumePercent(25);
    setMusicVolumePercent(Number.NaN);
    expect(getMusicVolumePercent()).toBe(25);
  });

  it("reads a saved preference and falls back on bad or blocked storage", () => {
    vi.stubGlobal(
      "localStorage",
      memoryStorage({ [MUSIC_VOLUME_STORAGE_KEY]: "60" }).storage,
    );
    resetMusicVolume();
    expect(getMusicVolumePercent()).toBe(60);

    vi.stubGlobal(
      "localStorage",
      memoryStorage({ [MUSIC_VOLUME_STORAGE_KEY]: "garbage" }).storage,
    );
    resetMusicVolume();
    expect(getMusicVolumePercent()).toBe(100);

    vi.stubGlobal("localStorage", undefined);
    resetMusicVolume();
    expect(getMusicVolumePercent()).toBe(100);
    expect(() => setMusicVolumePercent(45)).not.toThrow();
    expect(getMusicVolumePercent()).toBe(45);

    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    });
    resetMusicVolume();
    expect(getMusicVolumePercent()).toBe(100);
    expect(() => setMusicVolumePercent(20)).not.toThrow();
    expect(getMusicVolumePercent()).toBe(20);
  });
});
