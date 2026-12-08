import { describe, expect, it } from "vitest";
import {
  pushBodyOutOfAnchors,
  separateSolidBodies,
  type CircleBody,
} from "./allyBodySeparation";

const gap = (a: CircleBody, b: CircleBody): number =>
  Math.hypot(a.x - b.x, a.y - b.y);

describe("separateSolidBodies", () => {
  it("splits two overlapping bodies until they just touch", () => {
    const a = { x: 100, y: 100, radius: 16 };
    const b = { x: 110, y: 100, radius: 16 };

    separateSolidBodies([a, b]);

    expect(gap(a, b)).toBeCloseTo(32);
    // Each body gives half the 22 px overlap, so they move symmetrically.
    expect(a.x).toBeCloseTo(89);
    expect(b.x).toBeCloseTo(121);
  });

  it("splits bodies sharing a center along +x", () => {
    const a = { x: 40, y: 40, radius: 10 };
    const b = { x: 40, y: 40, radius: 10 };

    separateSolidBodies([a, b]);

    expect(gap(a, b)).toBeCloseTo(20);
    expect(a.y).toBe(40);
    expect(b.y).toBe(40);
  });

  it("leaves bodies that already stand clear alone", () => {
    const a = { x: 0, y: 0, radius: 12 };
    const b = { x: 40, y: 0, radius: 12 };
    const c = { x: 20, y: 60, radius: 12 };

    separateSolidBodies([a, b, c]);

    expect(a).toEqual({ x: 0, y: 0, radius: 12 });
    expect(b).toEqual({ x: 40, y: 0, radius: 12 });
    expect(c).toEqual({ x: 20, y: 60, radius: 12 });
  });

  it("settles a chain of bodies piled on one spot", () => {
    const bodies = [0, 1, 2].map(() => ({ x: 50, y: 50, radius: 10 }));

    separateSolidBodies(bodies);

    for (let i = 0; i < bodies.length; i++) {
      for (let j = i + 1; j < bodies.length; j++) {
        expect(gap(bodies[i]!, bodies[j]!)).toBeGreaterThanOrEqual(19.5);
      }
    }
  });

  it("does nothing for a single body", () => {
    const body = { x: 5, y: 6, radius: 7 };
    separateSolidBodies([body]);
    expect(body).toEqual({ x: 5, y: 6, radius: 7 });
  });
});

describe("pushBodyOutOfAnchors", () => {
  it("moves the body the whole gap and leaves the anchor where it stands", () => {
    const body = { x: 100, y: 100, radius: 16 };
    const hero = { x: 110, y: 100, radius: 21 };

    pushBodyOutOfAnchors(body, [hero]);

    expect(gap(body, hero)).toBeCloseTo(37);
    expect(body.x).toBeCloseTo(73);
    expect(hero.x).toBe(110);
    expect(hero.y).toBe(100);
  });

  it("walks the body out of one anchor without leaving it inside another", () => {
    const body = { x: 100, y: 100, radius: 10 };
    const anchors = [
      { x: 100, y: 100, radius: 20 },
      { x: 120, y: 100, radius: 20 },
    ];

    pushBodyOutOfAnchors(body, anchors);

    for (const anchor of anchors) {
      expect(gap(body, anchor)).toBeGreaterThanOrEqual(29.99);
    }
  });
});
