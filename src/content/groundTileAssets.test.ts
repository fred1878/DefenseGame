import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { GROUND_TILE_ASSETS, GROUND_TILE_KEY_SIZES } from "./assets";

const TILE_ROOT = "public/assets/tilesets/ground";

function pngSize(file: string): [number, number] {
  const png = readFileSync(`${TILE_ROOT}/${file}`);
  return [png.readUInt32BE(16), png.readUInt32BE(20)];
}

describe("ground tile assets", () => {
  it("ships every tile at its declared size", () => {
    for (const asset of GROUND_TILE_ASSETS) {
      expect(pngSize(asset.file), asset.file).toEqual(
        GROUND_TILE_KEY_SIZES[asset.key] ?? [64, 64],
      );
    }
  });
});
