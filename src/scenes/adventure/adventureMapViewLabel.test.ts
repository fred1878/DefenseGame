import { describe, expect, it } from "vitest";
import { zoneLabelPlacement } from "./adventureMapView";

describe("zoneLabelPlacement", () => {
  it("puts the label right of a marker to the right of the hero", () => {
    expect(zoneLabelPlacement({ x: 200, y: 300 }, 100, 90)).toEqual({
      x: 272,
      y: 300,
      originX: 0,
    });
  });

  it("puts the label left of a marker to the left of the hero", () => {
    expect(zoneLabelPlacement({ x: 200, y: 300 }, 400, 90)).toEqual({
      x: 128,
      y: 300,
      originX: 1,
    });
  });

  it("moves the label below a right-edge marker with no room beside it", () => {
    expect(zoneLabelPlacement({ x: 430, y: 300 }, 100, 100)).toEqual({
      x: 380,
      y: 346,
      originX: 0,
    });
  });

  it("keeps a below-marker label inside the left map edge", () => {
    expect(zoneLabelPlacement({ x: 70, y: 300 }, 200, 100)).toEqual({
      x: 32,
      y: 346,
      originX: 0,
    });
  });
});
