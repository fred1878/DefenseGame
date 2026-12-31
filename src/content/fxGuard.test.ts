import { afterEach, describe, expect, it, vi } from "vitest";
import { fxAudioGuard, fxTextureGuard } from "./fxGuard";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("fxGuard", () => {
  it("returns true when all textures exist", () => {
    const scene = {
      textures: { exists: (key: string) => key === "a" || key === "b" },
    } as never;
    expect(fxTextureGuard(scene, ["a", "b"], "label")).toBe(true);
  });

  it("returns false when scene is missing", () => {
    expect(fxTextureGuard(null, ["a", "b"], "")).toBe(false);
  });

  it("returns false when a texture is missing", () => {
    const scene = {
      textures: { exists: (key: string) => key === "a" },
    } as never;
    expect(fxTextureGuard(scene, ["a", "b"], "")).toBe(false);
  });

  it("returns true when all audio keys exist", () => {
    const scene = {
      cache: { audio: { exists: (key: string) => key === "a" } },
    } as never;
    expect(fxAudioGuard(scene, ["a"], "a")).toBe(true);
  });

  it("returns false when audio cache is missing", () => {
    expect(fxAudioGuard(null, ["a"], "")).toBe(false);
  });

  it("returns false when audio cache object is missing", () => {
    const scene = { cache: {} } as never;
    expect(fxAudioGuard(scene, ["a"], "lbl")).toBe(false);
  });

  it("returns false when an audio key is missing", () => {
    const scene = {
      cache: { audio: { exists: () => false } },
    } as never;
    expect(fxAudioGuard(scene, ["a"], "audio")).toBe(false);
  });

  it("returns false when an audio key is missing with empty label", () => {
    const scene = {
      cache: { audio: { exists: () => false } },
    } as never;
    expect(fxAudioGuard(scene, ["a"], "")).toBe(false);
  });

  it("warns in development when a texture is missing", () => {
    vi.stubEnv("DEV", true);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const scene = { textures: { exists: () => false } } as never;
    expect(fxTextureGuard(scene, ["a"], "dev")).toBe(false);
    expect(warn).toHaveBeenCalledWith("[fx-guard] dev: missing a");
    warn.mockRestore();
  });

  it("warns with unknown label in development", () => {
    vi.stubEnv("DEV", true);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const scene = { textures: { exists: () => false } } as never;
    expect(fxTextureGuard(scene, ["a"], "   ")).toBe(false);
    expect(warn).toHaveBeenCalledWith("[fx-guard] unknown: missing a");
    warn.mockRestore();
  });
});
