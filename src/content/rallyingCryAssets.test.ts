import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  RALLYING_CRY_CLIPS,
  RALLYING_CRY_DIRECTIONS,
  RALLYING_CRY_FRAME_SIZE,
  RALLYING_CRY_IDLE_FRAMES,
  RALLYING_CRY_RALLY_FRAMES,
  RALLYING_CRY_ROOT,
  RALLYING_CRY_SHEET_ASSETS,
  rallyingCryDirectionForWall,
  rallyingCryTextureKey,
} from "./rallyingCryAssets";

function pngSize(file: string): [number, number] {
  const png = readFileSync(`public/${RALLYING_CRY_ROOT}/${file}`);
  return [png.readUInt32BE(16), png.readUInt32BE(20)];
}

describe("rallying cry assets", () => {
  it("uses south strips on north walls and north strips on south walls", () => {
    expect(rallyingCryDirectionForWall(false)).toBe("south");
    expect(rallyingCryDirectionForWall(true)).toBe("north");
  });

  it("ships every runtime strip at the frame count in the table", () => {
    for (const direction of RALLYING_CRY_DIRECTIONS) {
      for (const clip of RALLYING_CRY_CLIPS) {
        const key = rallyingCryTextureKey(direction, clip);
        const asset = RALLYING_CRY_SHEET_ASSETS.find((a) => a.key === key);
        expect(asset, key).toBeDefined();
        if (!asset) continue;
        expect(asset.frameWidth, key).toBe(RALLYING_CRY_FRAME_SIZE);
        expect(asset.frameHeight, key).toBe(RALLYING_CRY_FRAME_SIZE);
        const frames =
          clip === "rally"
            ? RALLYING_CRY_RALLY_FRAMES
            : clip === "spent" || clip === "broken"
              ? 1
              : RALLYING_CRY_IDLE_FRAMES;
        expect(pngSize(asset.file), asset.file).toEqual([
          frames * asset.frameWidth,
          asset.frameHeight,
        ]);
      }
    }
  });
});
