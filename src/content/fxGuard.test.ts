import { afterEach, describe, expect, it, vi } from "vitest";
import {
  fxAudioGuard,
  fxGuardBailoutCounts,
  fxGuardBailoutTotal,
  fxTextureExists,
  fxTextureGuard,
  resetFxGuardTelemetry,
} from "./fxGuard";

afterEach(() => {
  resetFxGuardTelemetry();
  vi.unstubAllEnvs();
});

describe("fxGuard", () => {
  it("returns true when all textures exist", () => {
    resetFxGuardTelemetry();
    const scene = {
      textures: { exists: (key: string) => key === "a" || key === "b" },
    } as never;
    expect(fxTextureGuard(scene, ["a", "b"], "label")).toBe(true);
    expect(fxGuardBailoutTotal()).toBe(0);
  });

  it("returns false and records when scene is missing", () => {
    expect(fxTextureGuard(null, ["a", "b"], "")).toBe(false);
    expect(fxGuardBailoutCounts()["a,b"]).toBe(1);
  });

  it("returns false and records when a texture is missing", () => {
    const scene = {
      textures: { exists: (key: string) => key === "a" },
    } as never;
    expect(fxTextureGuard(scene, ["a", "b"], "")).toBe(false);
    expect(fxGuardBailoutCounts()["a,b"]).toBe(1);
    expect(fxGuardBailoutTotal()).toBe(1);
  });

  it("fxTextureExists delegates to fxTextureGuard", () => {
    const scene = {
      textures: { exists: (key: string) => key === "x" },
    } as never;
    expect(fxTextureExists(scene, "x", "l")).toBe(true);
    expect(fxTextureExists(scene, "y")).toBe(false);
  });

  it("returns true when all audio keys exist", () => {
    const scene = {
      cache: { audio: { exists: (key: string) => key === "a" } },
    } as never;
    expect(fxAudioGuard(scene, ["a"], "a")).toBe(true);
  });

  it("returns false when audio cache is missing", () => {
    expect(fxAudioGuard(null, ["a"], "")).toBe(false);
    expect(fxGuardBailoutCounts().a).toBe(1);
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
    expect(fxGuardBailoutCounts().audio).toBe(1);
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

  it("fxGuardBailoutCounts returns a snapshot", () => {
    resetFxGuardTelemetry();
    const scene = { textures: { exists: () => false } } as never;
    fxTextureGuard(scene, ["z"], "z");
    const snapshot = fxGuardBailoutCounts();
    expect(snapshot.z).toBe(1);
    resetFxGuardTelemetry();
    expect(fxGuardBailoutCounts()).toEqual({});
  });
});
