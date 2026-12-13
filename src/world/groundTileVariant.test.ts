import { describe, expect, it } from "vitest";
import {
  groundDecorJitter,
  groundDecorShouldPlace,
  groundTileVariantIndex,
} from "./groundTileVariant";

describe("groundTileVariantIndex", () => {
  it("is stable", () => {
    expect(groundTileVariantIndex(1, 2, 3, 6)).toBe(
      groundTileVariantIndex(1, 2, 3, 6),
    );
  });

  it("always returns zero when only one variant exists", () => {
    expect(groundTileVariantIndex(4, 5, 9, 1)).toBe(0);
    expect(groundTileVariantIndex(4, 5, 9, 0)).toBe(0);
  });
});

describe("groundDecorShouldPlace", () => {
  it("places roughly 9% of cells", () => {
    let n = 0;
    for (let ty = 0; ty < 20; ty++) {
      for (let tx = 0; tx < 20; tx++) {
        if (groundDecorShouldPlace(tx, ty, 7)) n++;
      }
    }
    expect(n).toBeGreaterThan(10);
    expect(n).toBeLessThan(60);
  });
});

describe("groundDecorJitter", () => {
  it("stays within half the span", () => {
    const span = 12;
    const j = groundDecorJitter(3, 7, 11, span);
    expect(j).toBeGreaterThanOrEqual(-span / 2);
    expect(j).toBeLessThan(span / 2);
  });
});
