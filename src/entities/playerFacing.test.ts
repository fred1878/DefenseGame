import { describe, expect, it } from "vitest";
import {
  cardinalFromAngle,
  cardinalFromDelta,
  directionFromAngle,
  directionFromDelta,
} from "./playerFacing";

describe("playerFacing", () => {
  it("maps deltas to cardinals", () => {
    expect(cardinalFromDelta(0, 0)).toBeNull();
    expect(cardinalFromDelta(2, 1)).toBe("e");
    expect(cardinalFromDelta(-2, 1)).toBe("w");
    expect(cardinalFromDelta(1, 2)).toBe("s");
    expect(cardinalFromDelta(1, -2)).toBe("n");
  });

  it("maps angles to cardinals including north and west", () => {
    expect(cardinalFromAngle(0)).toBe("e");
    expect(cardinalFromAngle(Math.PI / 2)).toBe("s");
    expect(cardinalFromAngle(-Math.PI / 2)).toBe("n");
    expect(cardinalFromAngle(Math.PI)).toBe("w");
    expect(cardinalFromAngle(-Math.PI)).toBe("w");
  });

  it("maps deltas to eight directions including diagonals", () => {
    expect(directionFromDelta(0, 0)).toBeNull();
    expect(directionFromDelta(2, 0)).toBe("e");
    expect(directionFromDelta(2, 2)).toBe("se");
    expect(directionFromDelta(0, 2)).toBe("s");
    expect(directionFromDelta(-2, 2)).toBe("sw");
    expect(directionFromDelta(-2, 0)).toBe("w");
    expect(directionFromDelta(-2, -2)).toBe("nw");
    expect(directionFromDelta(0, -2)).toBe("n");
    expect(directionFromDelta(2, -2)).toBe("ne");
  });

  it("maps angles to eight directions including wraparound", () => {
    expect(directionFromAngle(0)).toBe("e");
    expect(directionFromAngle(Math.PI / 4)).toBe("se");
    expect(directionFromAngle(Math.PI / 2)).toBe("s");
    expect(directionFromAngle((3 * Math.PI) / 4)).toBe("sw");
    expect(directionFromAngle(Math.PI)).toBe("w");
    expect(directionFromAngle((-3 * Math.PI) / 4)).toBe("nw");
    expect(directionFromAngle(-Math.PI / 2)).toBe("n");
    expect(directionFromAngle(-Math.PI / 4)).toBe("ne");
    expect(directionFromAngle(2 * Math.PI)).toBe("e");
  });

  it("keeps the previous facing inside the hysteresis band across a border", () => {
    const rad = (deg: number) => (deg * Math.PI) / 180;
    expect(directionFromAngle(rad(25), "e")).toBe("e");
    expect(directionFromAngle(rad(31), "e")).toBe("se");
    expect(directionFromAngle(rad(-25), "e")).toBe("e");
    expect(directionFromAngle(rad(-31), "e")).toBe("ne");
    expect(directionFromDelta(Math.cos(rad(25)), Math.sin(rad(25)), "e")).toBe(
      "e",
    );
    expect(directionFromDelta(Math.cos(rad(31)), Math.sin(rad(31)), "e")).toBe(
      "se",
    );
    expect(directionFromDelta(0, 0, "e")).toBeNull();
  });
});
