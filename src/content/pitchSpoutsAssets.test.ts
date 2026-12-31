import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  PITCH_SPOUTS_BROKEN_FRAMES,
  PITCH_SPOUTS_CLIPS,
  PITCH_SPOUTS_DIRECTIONS,
  PITCH_SPOUTS_FRAME_SIZE,
  PITCH_SPOUTS_IDLE_FRAMES,
  PITCH_SPOUTS_ROOT,
  PITCH_SPOUTS_SHEET_ASSETS,
  PITCH_SPOUTS_SPRAY_FRAMES,
  PITCH_SPOUTS_TIERS,
  type PitchSpoutsClip,
  type PitchSpoutsDirection,
  type PitchSpoutsTier,
  pitchSpoutsDirectionForWall,
  pitchSpoutsTextureKey,
  pitchSpoutsTierForWallLevel,
} from "./pitchSpoutsAssets";

function pngSize(file: string): [number, number] {
  const png = readFileSync(`public/${PITCH_SPOUTS_ROOT}/${file}`);
  return [png.readUInt32BE(16), png.readUInt32BE(20)];
}

function framesForClip(clip: PitchSpoutsClip): number {
  if (clip === "spray") return PITCH_SPOUTS_SPRAY_FRAMES;
  if (clip === "broken") return PITCH_SPOUTS_BROKEN_FRAMES;
  return PITCH_SPOUTS_IDLE_FRAMES;
}

function expectStrip(
  tier: PitchSpoutsTier,
  direction: PitchSpoutsDirection,
  clip: PitchSpoutsClip,
): void {
  const key = pitchSpoutsTextureKey(tier, direction, clip);
  const asset = PITCH_SPOUTS_SHEET_ASSETS.find((a) => a.key === key);
  expect(asset, key).toBeDefined();
  if (!asset) return;
  expect(asset.file, key).toBe(`${tier}/${direction}_${clip}.png`);
  expect(asset.frameWidth, key).toBe(PITCH_SPOUTS_FRAME_SIZE);
  expect(asset.frameHeight, key).toBe(PITCH_SPOUTS_FRAME_SIZE);
  const frames = framesForClip(clip);
  expect(pngSize(asset.file), asset.file).toEqual([
    frames * asset.frameWidth,
    asset.frameHeight,
  ]);
}

describe("pitch spouts assets", () => {
  it("uses south strips on north walls and north strips on south walls", () => {
    expect(pitchSpoutsDirectionForWall(false)).toBe("south");
    expect(pitchSpoutsDirectionForWall(true)).toBe("north");
  });

  it("picks tier 1 at L2-4, orange tier 2 at L5-8 and blue-white tier 3 at L9+", () => {
    expect(pitchSpoutsTierForWallLevel(2)).toBe("tier1");
    expect(pitchSpoutsTierForWallLevel(4)).toBe("tier1");
    expect(pitchSpoutsTierForWallLevel(5)).toBe("tier2");
    expect(pitchSpoutsTierForWallLevel(8)).toBe("tier2");
    expect(pitchSpoutsTierForWallLevel(9)).toBe("tier3");
    expect(pitchSpoutsTierForWallLevel(10)).toBe("tier3");
  });

  it("ships every runtime strip at the frame count in the table", () => {
    expect(PITCH_SPOUTS_SHEET_ASSETS).toHaveLength(
      PITCH_SPOUTS_TIERS.length * PITCH_SPOUTS_DIRECTIONS.length * 3,
    );
    for (const tier of PITCH_SPOUTS_TIERS) {
      for (const direction of PITCH_SPOUTS_DIRECTIONS) {
        for (const clip of PITCH_SPOUTS_CLIPS) {
          expectStrip(tier, direction, clip);
        }
      }
    }
  });
});
