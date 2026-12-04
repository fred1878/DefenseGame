import fs from "node:fs";
import { describe, expect, it } from "vitest";
import {
  PARCHMENT_ASSETS,
  PARCHMENT_ASSET_ROOT,
  PARCHMENT_GRAIN_ASSETS,
  PARCHMENT_SLICE,
  PARCHMENT_TEXTURE,
} from "./parchment";

describe("parchment UI art", () => {
  it("ships one PNG per texture the spell panel asks for", () => {
    const keys = PARCHMENT_ASSETS.map((asset) => asset.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const texture of Object.values(PARCHMENT_TEXTURE)) {
      expect(keys).toContain(texture);
    }
  });

  it("has every listed file on disk, as a real PNG", () => {
    for (const { key, file } of PARCHMENT_ASSETS) {
      const png = fs.readFileSync(`public/${PARCHMENT_ASSET_ROOT}/${file}`);
      // Wrong path or a missing copy would throw above; a renamed file that is
      // not an image would still read, so check the signature too.
      expect(png.subarray(1, 4).toString("ascii"), key).toBe("PNG");
      // Nine-slice insets come from the source pixels, so an empty or ambiguous
      // slice spec would smear the torn edge across a full-width card.
      const slice = PARCHMENT_SLICE[key];
      expect(slice.inset).toBeGreaterThan(0);
      expect(slice.scale).toBeGreaterThan(0);
      expect(slice.inset * 2).toBeLessThanOrEqual(png.readUInt32BE(16));
      expect(slice.inset * 2).toBeLessThanOrEqual(png.readUInt32BE(20));
    }
  });

  it("ships one square PNG per grain variant", () => {
    const keys = PARCHMENT_GRAIN_ASSETS.map((asset) => asset.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const { key, file } of PARCHMENT_GRAIN_ASSETS) {
      const png = fs.readFileSync(`public/${PARCHMENT_ASSET_ROOT}/${file}`);
      expect(png.subarray(1, 4).toString("ascii"), key).toBe("PNG");
      expect(png.readUInt32BE(16)).toBe(png.readUInt32BE(20));
    }
  });
});
