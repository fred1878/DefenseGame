import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  BEACON_FLARE_CLIPS,
  BEACON_FLARE_COOLDOWN_FRAMES,
  BEACON_FLARE_DIRECTIONS,
  BEACON_FLARE_FLARE_FRAMES,
  BEACON_FLARE_FRAME_SIZE,
  BEACON_FLARE_IDLE_FRAMES,
  BEACON_FLARE_ROOT,
  BEACON_FLARE_SHEET_ASSETS,
  beaconFlareDirectionForWall,
  beaconFlareTextureKey,
  type BeaconFlareClip,
} from "./beaconFlareAssets";

function pngSize(file: string): [number, number] {
  const png = readFileSync(`public/${BEACON_FLARE_ROOT}/${file}`);
  return [png.readUInt32BE(16), png.readUInt32BE(20)];
}

function frameCountFor(clip: BeaconFlareClip): number {
  if (clip === "flare") return BEACON_FLARE_FLARE_FRAMES;
  if (clip === "cooldown") return BEACON_FLARE_COOLDOWN_FRAMES;
  if (clip === "broken") return 1;
  return BEACON_FLARE_IDLE_FRAMES;
}

describe("beacon flare assets", () => {
  it("uses south strips on north walls and north strips on south walls", () => {
    expect(beaconFlareDirectionForWall(false)).toBe("south");
    expect(beaconFlareDirectionForWall(true)).toBe("north");
  });

  it("ships every runtime strip at the frame count in the table", () => {
    for (const direction of BEACON_FLARE_DIRECTIONS) {
      for (const clip of BEACON_FLARE_CLIPS) {
        const key = beaconFlareTextureKey(direction, clip);
        const asset = BEACON_FLARE_SHEET_ASSETS.find((a) => a.key === key);
        expect(asset, key).toBeDefined();
        if (!asset) continue;
        expect(asset.frameWidth, key).toBe(BEACON_FLARE_FRAME_SIZE);
        expect(asset.frameHeight, key).toBe(BEACON_FLARE_FRAME_SIZE);
        const frames = frameCountFor(clip);
        expect(pngSize(asset.file), asset.file).toEqual([
          frames * asset.frameWidth,
          asset.frameHeight,
        ]);
      }
    }
  });
});
