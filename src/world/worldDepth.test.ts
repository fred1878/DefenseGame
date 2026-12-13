import { describe, expect, it, vi } from "vitest";
import { DEFENSE_RENDER_DEPTH } from "../config/renderDepth";
import {
  footDepth,
  OPAQUE_PROP_ALPHA,
  propDepth,
  spriteFootY,
  syncFootDepth,
} from "./worldDepth";

const HALF_H = 500;

describe("footDepth", () => {
  it("puts a nearer foot above a farther one, inside the band", () => {
    const north = footDepth(-HALF_H, HALF_H);
    const middle = footDepth(0, HALF_H);
    const south = footDepth(HALF_H, HALF_H);
    expect(north).toBeCloseTo(DEFENSE_RENDER_DEPTH.footSortFar);
    expect(middle).toBeGreaterThan(north);
    expect(south).toBeCloseTo(DEFENSE_RENDER_DEPTH.footSortNear);
  });

  it("clamps a foot outside the field to its edge", () => {
    expect(footDepth(-HALF_H * 3, HALF_H)).toBe(footDepth(-HALF_H, HALF_H));
    expect(footDepth(HALF_H * 3, HALF_H)).toBe(footDepth(HALF_H, HALF_H));
  });

  it("stays under the projectile layer and over the floor layer", () => {
    expect(footDepth(-HALF_H, HALF_H)).toBeGreaterThan(
      DEFENSE_RENDER_DEPTH.structureFloor,
    );
    expect(footDepth(HALF_H, HALF_H)).toBeLessThan(
      DEFENSE_RENDER_DEPTH.projectile,
    );
  });

  it("reads a field with no height as its middle", () => {
    expect(footDepth(120, 0)).toBe(footDepth(0, HALF_H));
  });

  it("gives the nearer foot the higher depth, even one pixel apart", () => {
    expect(footDepth(2, HALF_H)).toBeGreaterThan(footDepth(0, HALF_H));
    expect(footDepth(1, HALF_H)).toBeGreaterThan(footDepth(0, HALF_H));
  });

  it("reads the same foot as one depth", () => {
    expect(footDepth(10, HALF_H)).toBe(footDepth(10, HALF_H));
  });
});

describe("propDepth", () => {
  const rock = { y: 300, displayHeight: 40, alpha: 1 };

  it("sorts a solid prop by its foot", () => {
    expect(propDepth(rock, HALF_H)).toBe(footDepth(spriteFootY(rock), HALF_H));
    expect(propDepth({ ...rock, alpha: OPAQUE_PROP_ALPHA }, HALF_H)).toBe(
      footDepth(spriteFootY(rock), HALF_H),
    );
  });

  it("reads a sprite with no alpha as solid", () => {
    expect(propDepth({ y: 300, displayHeight: 40 }, HALF_H)).toBe(
      footDepth(320, HALF_H),
    );
  });

  it("drops a see-through prop on the floor layer, under every body", () => {
    for (const alpha of [0, 0.4]) {
      expect(propDepth({ ...rock, alpha }, HALF_H)).toBe(
        DEFENSE_RENDER_DEPTH.structureFloor,
      );
    }
  });
});

describe("spriteFootY", () => {
  it("puts the foot at the bottom of a centred sprite", () => {
    expect(spriteFootY({ y: 100, displayHeight: 40 })).toBe(120);
  });

  it("reads the origin of a sprite whose feet sit near its anchor", () => {
    expect(spriteFootY({ y: 100, displayHeight: 100, originY: 0.85 })).toBe(
      115,
    );
  });

  it("falls back to a plain shape's height", () => {
    expect(spriteFootY({ y: 50, height: 20 })).toBe(60);
  });

  it("reads a stub with no size as its own anchor", () => {
    expect(spriteFootY({ y: 7 })).toBe(7);
  });
});

describe("syncFootDepth", () => {
  function stub(depth = 0) {
    return {
      y: 100,
      displayHeight: 40,
      originY: 0.5,
      depth,
      setDepth: vi.fn(function (this: { depth: number }, value: number) {
        this.depth = value;
      }),
    };
  }

  it("writes the foot depth of the body", () => {
    const go = stub();
    const depth = syncFootDepth(go, HALF_H);
    expect(depth).toBe(footDepth(120, HALF_H));
    expect(go.setDepth).toHaveBeenCalledWith(depth);
  });

  it("does not touch the depth when the step did not change", () => {
    const go = stub(footDepth(120, HALF_H));
    syncFootDepth(go, HALF_H);
    expect(go.setDepth).not.toHaveBeenCalled();
  });
});
