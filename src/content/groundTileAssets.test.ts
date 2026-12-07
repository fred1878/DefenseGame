import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { GROUND_NIGHT_ROAD_TRACKS_TEXTURE, GROUND_TILE_ASSETS } from "./assets";

const TILE_ROOT = "public/assets/tilesets/ground";

function pngSize(file: string): [number, number] {
  const png = readFileSync(`${TILE_ROOT}/${file}`);
  return [png.readUInt32BE(16), png.readUInt32BE(20)];
}

describe("ground tile assets", () => {
  it("ships every tile at the 64 px tile size", () => {
    for (const asset of GROUND_TILE_ASSETS) {
      if (asset.key === GROUND_NIGHT_ROAD_TRACKS_TEXTURE) continue;
      expect(pngSize(asset.file), asset.file).toEqual([64, 64]);
    }
  });
});
