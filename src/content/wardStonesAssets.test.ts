import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  WARD_STONES_CLIPS,
  WARD_STONES_DIRECTIONS,
  WARD_STONES_FRAME_SIZE,
  WARD_STONES_IDLE_FRAMES,
  WARD_STONES_PROC_FRAMES,
  WARD_STONES_ROOT,
  WARD_STONES_SHEET_ASSETS,
  wardStonesTextureKey,
} from "./wardStonesAssets";

function pngSize(file: string): [number, number] {
  const png = readFileSync(`public/${WARD_STONES_ROOT}/${file}`);
  return [png.readUInt32BE(16), png.readUInt32BE(20)];
}

describe("ward stones assets", () => {
  it("ships every runtime strip at the frame count in the table", () => {
    for (const direction of WARD_STONES_DIRECTIONS) {
      for (const clip of WARD_STONES_CLIPS) {
        const key = wardStonesTextureKey(direction, clip);
        const asset = WARD_STONES_SHEET_ASSETS.find((a) => a.key === key);
        expect(asset, key).toBeDefined();
        if (!asset) continue;
        expect(asset.frameWidth, key).toBe(WARD_STONES_FRAME_SIZE);
        expect(asset.frameHeight, key).toBe(WARD_STONES_FRAME_SIZE);
        const frames =
          clip === "proc"
            ? WARD_STONES_PROC_FRAMES
            : clip === "broken"
              ? 1
              : WARD_STONES_IDLE_FRAMES;
        expect(pngSize(asset.file), asset.file).toEqual([
          frames * asset.frameWidth,
          asset.frameHeight,
        ]);
      }
    }
  });
});
