import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  WITCHFIRE_BRAZIERS_BURST_FRAMES,
  WITCHFIRE_BRAZIERS_CLIPS,
  WITCHFIRE_BRAZIERS_DIRECTIONS,
  WITCHFIRE_BRAZIERS_FRAME_SIZE,
  WITCHFIRE_BRAZIERS_IDLE_FRAMES,
  WITCHFIRE_BRAZIERS_ROOT,
  WITCHFIRE_BRAZIERS_SHEET_ASSETS,
  witchfireBraziersDirectionForWall,
  witchfireBraziersTextureKey,
} from "./witchfireBraziersAssets";

function pngSize(file: string): [number, number] {
  const png = readFileSync(`public/${WITCHFIRE_BRAZIERS_ROOT}/${file}`);
  return [png.readUInt32BE(16), png.readUInt32BE(20)];
}

describe("witchfire braziers assets", () => {
  it("uses south strips on north walls and north strips on south walls", () => {
    expect(witchfireBraziersDirectionForWall(false)).toBe("south");
    expect(witchfireBraziersDirectionForWall(true)).toBe("north");
  });

  it("ships every runtime strip at the frame count in the table", () => {
    for (const direction of WITCHFIRE_BRAZIERS_DIRECTIONS) {
      for (const clip of WITCHFIRE_BRAZIERS_CLIPS) {
        const key = witchfireBraziersTextureKey(direction, clip);
        const asset = WITCHFIRE_BRAZIERS_SHEET_ASSETS.find(
          (a) => a.key === key,
        );
        expect(asset, key).toBeDefined();
        if (!asset) continue;
        expect(asset.frameWidth, key).toBe(WITCHFIRE_BRAZIERS_FRAME_SIZE);
        expect(asset.frameHeight, key).toBe(WITCHFIRE_BRAZIERS_FRAME_SIZE);
        const frames =
          clip === "burst"
            ? WITCHFIRE_BRAZIERS_BURST_FRAMES
            : clip === "broken"
              ? 1
              : WITCHFIRE_BRAZIERS_IDLE_FRAMES;
        expect(pngSize(asset.file), asset.file).toEqual([
          frames * asset.frameWidth,
          asset.frameHeight,
        ]);
      }
    }
  });
});
