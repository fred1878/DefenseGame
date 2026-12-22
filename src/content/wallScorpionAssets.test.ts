import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  WALL_SCORPION_CLIPS,
  WALL_SCORPION_DIRECTIONS,
  WALL_SCORPION_FIRE_FRAMES,
  WALL_SCORPION_FRAME_SIZE,
  WALL_SCORPION_IDLE_FRAMES,
  WALL_SCORPION_ROOT,
  WALL_SCORPION_SHEET_ASSETS,
  wallScorpionDirectionForWall,
  wallScorpionTextureKey,
} from "./wallScorpionAssets";

function pngSize(file: string): [number, number] {
  const png = readFileSync(`public/${WALL_SCORPION_ROOT}/${file}`);
  return [png.readUInt32BE(16), png.readUInt32BE(20)];
}

describe("wall scorpion assets", () => {
  it("uses south strips on north walls and north strips on south walls", () => {
    expect(wallScorpionDirectionForWall(false)).toBe("south");
    expect(wallScorpionDirectionForWall(true)).toBe("north");
  });

  it("ships every runtime strip at the frame count in the table", () => {
    for (const direction of WALL_SCORPION_DIRECTIONS) {
      for (const clip of WALL_SCORPION_CLIPS) {
        const key = wallScorpionTextureKey(direction, clip);
        const asset = WALL_SCORPION_SHEET_ASSETS.find((a) => a.key === key);
        expect(asset, key).toBeDefined();
        if (!asset) continue;
        expect(asset.frameWidth, key).toBe(WALL_SCORPION_FRAME_SIZE);
        expect(asset.frameHeight, key).toBe(WALL_SCORPION_FRAME_SIZE);
        const frames =
          clip === "fire"
            ? WALL_SCORPION_FIRE_FRAMES
            : WALL_SCORPION_IDLE_FRAMES;
        expect(pngSize(asset.file), asset.file).toEqual([
          frames * asset.frameWidth,
          asset.frameHeight,
        ]);
      }
    }
  });
});
