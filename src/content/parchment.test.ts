import fs from "node:fs";
import { createCanvas, loadImage } from "@napi-rs/canvas";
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

  it("keeps the selected slot frame a complete opaque sheet", async () => {
    const file = PARCHMENT_ASSETS.find(
      (asset) => asset.key === PARCHMENT_TEXTURE.slotSelected,
    )!.file;
    const plain = PARCHMENT_ASSETS.find(
      (asset) => asset.key === PARCHMENT_TEXTURE.slot,
    )!.file;
    const selected = await loadImage(`public/${PARCHMENT_ASSET_ROOT}/${file}`);
    const slot = await loadImage(`public/${PARCHMENT_ASSET_ROOT}/${plain}`);
    expect(selected.width).toBe(slot.width);
    expect(selected.height).toBe(slot.height);
    const canvas = createCanvas(selected.width, selected.height);
    const ctx = canvas.getContext("2d");
    ctx.drawImage(selected, 0, 0);
    const pixels = ctx.getImageData(0, 0, selected.width, selected.height).data;
    let transparent = 0;
    let wax = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i + 3]! < 255) transparent++;
      // Sealing wax #6b3f3f, the ink of the selected frame.
      if (
        pixels[i] === 0x6b &&
        pixels[i + 1] === 0x3f &&
        pixels[i + 2] === 0x3f
      )
        wax++;
    }
    expect(transparent).toBe(0);
    expect(wax).toBeGreaterThan(0);
  });

  it("keeps the auto-cast frame the same gilt border", async () => {
    const file = PARCHMENT_ASSETS.find(
      (asset) => asset.key === PARCHMENT_TEXTURE.slotAuto,
    )!.file;
    const plain = PARCHMENT_ASSETS.find(
      (asset) => asset.key === PARCHMENT_TEXTURE.slot,
    )!.file;
    const auto = await loadImage(`public/${PARCHMENT_ASSET_ROOT}/${file}`);
    const slot = await loadImage(`public/${PARCHMENT_ASSET_ROOT}/${plain}`);
    expect(auto.width).toBe(slot.width);
    expect(auto.height).toBe(slot.height);
    const canvas = createCanvas(auto.width, auto.height);
    const ctx = canvas.getContext("2d");
    ctx.drawImage(auto, 0, 0);
    const pixels = ctx.getImageData(0, 0, auto.width, auto.height).data;
    ctx.drawImage(slot, 0, 0);
    const idle = ctx.getImageData(0, 0, slot.width, slot.height).data;
    let gilt = 0;
    let clear = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      const ink =
        idle[i] === 0x42 && idle[i + 1] === 0x3b && idle[i + 2] === 0x2f;
      if (ink) {
        expect(pixels[i]).toBe(0xb0);
        expect(pixels[i + 1]).toBe(0x84);
        expect(pixels[i + 2]).toBe(0x3e);
        expect(pixels[i + 3]).toBe(255);
        gilt++;
      } else {
        expect(pixels[i + 3]).toBe(0);
        clear++;
      }
    }
    expect(gilt).toBeGreaterThan(0);
    expect(clear).toBeGreaterThan(gilt);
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
