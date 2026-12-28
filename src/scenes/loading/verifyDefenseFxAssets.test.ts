import { describe, expect, it, vi } from "vitest";
import { verifyDefenseFxAssets } from "./GameAssetLoader";

describe("verifyDefenseFxAssets", () => {
  it("returns missing deferred FX texture keys", () => {
    const scene = {
      textures: { exists: () => false },
    } as never;
    const missing = verifyDefenseFxAssets(scene);
    expect(missing.length).toBeGreaterThan(0);
  });

  it("returns empty when all textures exist", () => {
    const scene = {
      textures: { exists: () => true },
    } as never;
    expect(verifyDefenseFxAssets(scene)).toEqual([]);
  });

  it("warns in development when textures are missing", () => {
    vi.stubEnv("DEV", true);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const scene = {
      textures: { exists: () => false },
    } as never;
    expect(verifyDefenseFxAssets(scene).length).toBeGreaterThan(0);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
    vi.unstubAllEnvs();
  });
});
