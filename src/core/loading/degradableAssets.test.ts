import type Phaser from "phaser";
import { describe, expect, it, vi } from "vitest";
import {
  applyDegradableAssetPlaceholder,
  isDegradableAssetKey,
} from "./degradableAssets";

describe("applyDegradableAssetPlaceholder", () => {
  it("returns when createCanvas does not register a texture", () => {
    const createCanvas = vi.fn(() => null);
    const scene = {
      textures: {
        exists: () => false,
        createCanvas,
      },
    } as unknown as Phaser.Scene;
    applyDegradableAssetPlaceholder(scene, "wall_sentry_tier1_north_broken");
    expect(createCanvas).toHaveBeenCalledOnce();
  });
});

describe("isDegradableAssetKey", () => {
  it("matches wall defense broken clips only", () => {
    expect(isDegradableAssetKey("wall_sentry_tier1_north_broken")).toBe(true);
    expect(isDegradableAssetKey("pitch_spouts_tier2_south_broken")).toBe(true);
    expect(isDegradableAssetKey("wall_sentry_tier1_north_idle")).toBe(false);
    expect(isDegradableAssetKey("fx_melee_grunt")).toBe(false);
  });
});
