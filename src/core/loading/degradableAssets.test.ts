import { describe, expect, it } from "vitest";
import { isDegradableAssetKey } from "./degradableAssets";

describe("isDegradableAssetKey", () => {
  it("matches wall defense broken clips only", () => {
    expect(isDegradableAssetKey("wall_sentry_tier1_north_broken")).toBe(true);
    expect(isDegradableAssetKey("pitch_spouts_tier2_south_broken")).toBe(true);
    expect(isDegradableAssetKey("wall_sentry_tier1_north_idle")).toBe(false);
    expect(isDegradableAssetKey("fx_melee_grunt")).toBe(false);
  });
});
