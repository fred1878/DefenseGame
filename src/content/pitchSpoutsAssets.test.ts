import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  PITCH_SPOUTS_CLIPS,
  PITCH_SPOUTS_DIRECTIONS,
  PITCH_SPOUTS_FRAME_SIZE,
  PITCH_SPOUTS_IDLE_FRAMES,
  PITCH_SPOUTS_ROOT,
  PITCH_SPOUTS_SHEET_ASSETS,
  PITCH_SPOUTS_SPRAY_FRAMES,
  pitchSpoutsTextureKey,
} from "./pitchSpoutsAssets";

function pngSize(file: string): [number, number] {
  const png = readFileSync(`public/${PITCH_SPOUTS_ROOT}/${file}`);
  return [png.readUInt32BE(16), png.readUInt32BE(20)];
}

describe("pitch spouts assets", () => {
  it("ships every runtime strip at the frame count in the table", () => {
    for (const direction of PITCH_SPOUTS_DIRECTIONS) {
      for (const clip of PITCH_SPOUTS_CLIPS) {
        const key = pitchSpoutsTextureKey(direction, clip);
        const asset = PITCH_SPOUTS_SHEET_ASSETS.find((a) => a.key === key);
        expect(asset, key).toBeDefined();
        if (!asset) continue;
        expect(asset.frameWidth, key).toBe(PITCH_SPOUTS_FRAME_SIZE);
        expect(asset.frameHeight, key).toBe(PITCH_SPOUTS_FRAME_SIZE);
        const frames =
          clip === "spray"
            ? PITCH_SPOUTS_SPRAY_FRAMES
            : PITCH_SPOUTS_IDLE_FRAMES;
        expect(pngSize(asset.file), asset.file).toEqual([
          frames * asset.frameWidth,
          asset.frameHeight,
        ]);
      }
    }
  });
});
