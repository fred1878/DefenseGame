import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  WALL_SCORPION_BROKEN_FRAMES,
  WALL_SCORPION_CLIPS,
  WALL_SCORPION_DIRECTIONS,
  WALL_SCORPION_FIRE_FRAMES,
  WALL_SCORPION_FRAME_SIZE,
  WALL_SCORPION_IDLE_FRAMES,
  WALL_SCORPION_ROOT,
  WALL_SCORPION_SHEET_ASSETS,
  WALL_SCORPION_TIERS,
  type WallScorpionClip,
  type WallScorpionDirection,
  type WallScorpionTier,
  wallScorpionDirectionForWall,
  wallScorpionTextureKey,
  wallScorpionTierForWallLevel,
} from "./wallScorpionAssets";

function pngSize(file: string): [number, number] {
  const png = readFileSync(`public/${WALL_SCORPION_ROOT}/${file}`);
  return [png.readUInt32BE(16), png.readUInt32BE(20)];
}

function framesForClip(clip: WallScorpionClip): number {
  if (clip === "fire") return WALL_SCORPION_FIRE_FRAMES;
  if (clip === "broken") return WALL_SCORPION_BROKEN_FRAMES;
  return WALL_SCORPION_IDLE_FRAMES;
}

function expectStrip(
  tier: WallScorpionTier,
  direction: WallScorpionDirection,
  clip: WallScorpionClip,
): void {
  const key = wallScorpionTextureKey(tier, direction, clip);
  const asset = WALL_SCORPION_SHEET_ASSETS.find((a) => a.key === key);
  expect(asset, key).toBeDefined();
  if (!asset) return;
  expect(asset.file, key).toBe(`${tier}/${direction}_${clip}.png`);
  expect(asset.frameWidth, key).toBe(WALL_SCORPION_FRAME_SIZE);
  expect(asset.frameHeight, key).toBe(WALL_SCORPION_FRAME_SIZE);
  const frames = framesForClip(clip);
  expect(pngSize(asset.file), asset.file).toEqual([
    frames * asset.frameWidth,
    asset.frameHeight,
  ]);
}

describe("wall scorpion assets", () => {
  it("uses south strips on north walls and north strips on south walls", () => {
    expect(wallScorpionDirectionForWall(false)).toBe("south");
    expect(wallScorpionDirectionForWall(true)).toBe("north");
  });

  it("picks tier 1 at L3-5, green tier 2 at L6-9 and red tier 3 at L10+", () => {
    expect(wallScorpionTierForWallLevel(3)).toBe("tier1");
    expect(wallScorpionTierForWallLevel(5)).toBe("tier1");
    expect(wallScorpionTierForWallLevel(6)).toBe("tier2");
    expect(wallScorpionTierForWallLevel(9)).toBe("tier2");
    expect(wallScorpionTierForWallLevel(10)).toBe("tier3");
  });

  it("ships every runtime strip at the frame count in the table", () => {
    expect(WALL_SCORPION_SHEET_ASSETS).toHaveLength(
      WALL_SCORPION_TIERS.length * WALL_SCORPION_DIRECTIONS.length * 3,
    );
    for (const tier of WALL_SCORPION_TIERS) {
      for (const direction of WALL_SCORPION_DIRECTIONS) {
        for (const clip of WALL_SCORPION_CLIPS) {
          expectStrip(tier, direction, clip);
        }
      }
    }
  });
});
