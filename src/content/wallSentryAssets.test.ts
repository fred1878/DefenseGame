import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  WALL_SENTRY_CLIPS,
  WALL_SENTRY_DIRECTIONS,
  WALL_SENTRY_BROKEN_FRAMES,
  WALL_SENTRY_FIRE_FRAMES,
  WALL_SENTRY_FRAME_SIZE,
  WALL_SENTRY_IDLE_FRAMES,
  WALL_SENTRY_ROOT,
  WALL_SENTRY_SHEET_ASSETS,
  WALL_SENTRY_TIERS,
  wallSentryTextureKey,
} from "./wallSentryAssets";

function pngSize(file: string): [number, number] {
  const png = readFileSync(`public/${WALL_SENTRY_ROOT}/${file}`);
  return [png.readUInt32BE(16), png.readUInt32BE(20)];
}

function frameCountFor(
  tier: (typeof WALL_SENTRY_TIERS)[number],
  direction: (typeof WALL_SENTRY_DIRECTIONS)[number],
  clip: (typeof WALL_SENTRY_CLIPS)[number],
): number {
  if (clip === "fire") return WALL_SENTRY_FIRE_FRAMES;
  if (clip === "broken") return WALL_SENTRY_BROKEN_FRAMES;
  return WALL_SENTRY_IDLE_FRAMES[tier][direction];
}

describe("wall sentry assets", () => {
  it("ships every runtime strip at the frame count in the table", () => {
    for (const tier of WALL_SENTRY_TIERS) {
      for (const direction of WALL_SENTRY_DIRECTIONS) {
        for (const clip of WALL_SENTRY_CLIPS) {
          const key = wallSentryTextureKey(tier, direction, clip);
          const asset = WALL_SENTRY_SHEET_ASSETS.find((a) => a.key === key);
          expect(asset, key).toBeDefined();
          if (!asset) continue;
          expect(asset.frameWidth, key).toBe(WALL_SENTRY_FRAME_SIZE);
          expect(asset.frameHeight, key).toBe(WALL_SENTRY_FRAME_SIZE);
          const frames = frameCountFor(tier, direction, clip);
          expect(pngSize(asset.file), asset.file).toEqual([
            frames * asset.frameWidth,
            asset.frameHeight,
          ]);
        }
      }
    }
  });
});
