import type Phaser from "phaser";
import { describe, expect, it } from "vitest";
import {
  applyDegradableAssetPlaceholder,
  isDegradableAssetKey,
} from "./degradableAssets";
import { bootHeadlessGame } from "../../test/scene/phaserHarness";

describe("degradable asset placeholder (real Phaser)", () => {
  it("skips when the texture is already registered", async () => {
    expect(isDegradableAssetKey("wall_sentry_tier1_north_broken")).toBe(true);
    const h = await bootHeadlessGame({
      scene: {
        create(this: Phaser.Scene) {
          applyDegradableAssetPlaceholder(
            this,
            "wall_sentry_tier1_north_broken",
          );
          const once = this.textures.exists("wall_sentry_tier1_north_broken");
          applyDegradableAssetPlaceholder(
            this,
            "wall_sentry_tier1_north_broken",
          );
          expect(once).toBe(true);
          expect(this.textures.exists("wall_sentry_tier1_north_broken")).toBe(
            true,
          );
          this.game.destroy(true);
        },
      },
    });
    h.destroy();
  });
});
