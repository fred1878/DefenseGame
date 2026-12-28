import { describe, expect, it } from "vitest";
import {
  bodyIsFree,
  createSolidRectIndex,
  pushBodyOutOfAnchors,
  separateSolidBodies,
  settleSolidBody,
  type CircleBody,
  type SolidRect,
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

describe("bodyIsFree", () => {
  const bounds = { minX: 0, maxX: 1000, minY: 0, maxY: 1000 };

  it("rejects a body outside the field and passes one inside it", () => {
    expect(bodyIsFree({ x: -1, y: 500, radius: 5 }, { bounds })).toBe(false);
    expect(bodyIsFree({ x: 500, y: 1001, radius: 5 }, { bounds })).toBe(false);
    expect(bodyIsFree({ x: 500, y: 500, radius: 5 }, { bounds })).toBe(true);
  });

  it("scans the rect list when the space has no broad phase", () => {
    const space = { obstacles: [{ x: 500, y: 500, w: 40, h: 40 }] };
    expect(bodyIsFree({ x: 505, y: 505, radius: 10 }, space)).toBe(false);
    expect(bodyIsFree({ x: 600, y: 500, radius: 10 }, space)).toBe(true);
  });

  it("reads only the cells the broad phase puts the body in", () => {
    const rects = [
      { x: 300, y: 300, w: 40, h: 40 },
      { x: 700, y: 700, w: 10, h: 10 },
    ];
    const space = { obstacles: rects, rectIndex: createSolidRectIndex(rects)! };
    expect(bodyIsFree({ x: 305, y: 305, radius: 10 }, space)).toBe(false);
    // A wide body reads cells of the grid that hold no rect at all.
    expect(bodyIsFree({ x: 380, y: 300, radius: 40 }, space)).toBe(true);
  });

  it("rejects a body that overlaps a blocker, and passes one clear of it", () => {
    const blockers = [{ x: 200, y: 200, radius: 20 }];
    expect(bodyIsFree({ x: 205, y: 200, radius: 10 }, { blockers })).toBe(
      false,
    );
    expect(bodyIsFree({ x: 300, y: 200, radius: 10 }, { blockers })).toBe(true);
  });

  it("skips empty obstacle slots in the list and the broad phase", () => {
    const rock: SolidRect = { x: 500, y: 500, w: 40, h: 40 };
    const rects = [undefined, rock] as unknown as SolidRect[];
    const body = { x: 505, y: 505, radius: 10 };
    expect(bodyIsFree(body, { obstacles: rects })).toBe(false);
    const index = createSolidRectIndex(rects)!;
    expect(bodyIsFree(body, { obstacles: rects, rectIndex: index })).toBe(
      false,
    );
  });
});

describe("settleSolidBody", () => {
  it("pushes a body out of a rock instead of leaving it inside", () => {
    const body = { x: 100, y: 100, radius: 10 };

    settleSolidBody(body, {
      obstacles: [{ x: 105, y: 100, w: 40, h: 40 }],
    });

    // Centre inside the footprint: the shortest exit is the left face (x=85).
    expect(body.x).toBeCloseTo(75);
    expect(body.y).toBeCloseTo(100);
  });

  it("pushes a body standing beside a rock out along the near face", () => {
    const body = { x: 100, y: 100, radius: 10 };

    settleSolidBody(body, {
      obstacles: [{ x: 125, y: 100, w: 40, h: 40 }],
    });

    expect(body.x).toBeCloseTo(95);
    expect(body.y).toBeCloseTo(100);
  });

  it("finds a free spot when the field edge would undo the push", () => {
    const body = { x: 4, y: 500, radius: 16 };

    settleSolidBody(body, {
      bounds: { minX: 0, maxX: 1000, minY: 0, maxY: 1000 },
      blockers: [{ x: 5, y: 500, radius: 21 }],
    });

    expect(body.x).toBeGreaterThanOrEqual(0);
    expect(body.y).toBeGreaterThanOrEqual(0);
    expect(gap(body, { x: 5, y: 500, radius: 21 })).toBeGreaterThanOrEqual(
      36.99,
    );
  });

  it("returns to the last clear spot when every probe is solid", () => {
    const body = { x: 4, y: 500, radius: 16 };
    const safe = { x: 300, y: 300 };

    settleSolidBody(
      body,
      {
        bounds: { minX: 0, maxX: 1000, minY: 0, maxY: 1000 },
        // A blocker big enough that the whole ring search stays inside it.
        blockers: [{ x: 5, y: 500, radius: 2000 }],
      },
      safe,
    );

    expect(body.x).toBe(300);
    expect(body.y).toBe(300);
  });

  it("remembers the spot a clear body stands on as its fallback", () => {
    const body = { x: 300, y: 300, radius: 16 };
    const safe = { x: 0, y: 0 };

    settleSolidBody(
      body,
      { bounds: { minX: 0, maxX: 1000, minY: 0, maxY: 1000 } },
      safe,
    );

    expect(safe).toEqual({ x: 300, y: 300 });
  });

  // The free check only runs once the field edge has moved the body, so these
  // cases pair a clamp with a rect: the edges push the body, then the rects
  // decide whether it is really clear.
  it("finds a free spot when the edge shoves a body into a rock", () => {
    const rock: SolidRect = { x: 20, y: 500, w: 40, h: 40 };
    const body = { x: 4, y: 500, radius: 16 };

    settleSolidBody(body, {
      bounds: { minX: 0, maxX: 1000, minY: 0, maxY: 1000 },
      obstacles: [rock],
    });

    expect(body.x).toBeGreaterThanOrEqual(16);
    // Clear of the rock's footprint, not merely shifted a pixel or two.
    expect(body.x >= 56 || body.y <= 464 || body.y >= 536).toBe(true);
  });

  it("does the same through the rect broad phase", () => {
    const rock: SolidRect = { x: 20, y: 500, w: 40, h: 40 };
    const rocks = [rock];
    const body = { x: 4, y: 500, radius: 16 };

    settleSolidBody(body, {
      bounds: { minX: 0, maxX: 1000, minY: 0, maxY: 1000 },
      obstacles: rocks,
      rectIndex: createSolidRectIndex(rocks),
    });

    expect(body.x).toBeGreaterThanOrEqual(16);
    expect(body.x >= 56 || body.y <= 464 || body.y >= 536).toBe(true);
  });

  it("leaves a clamped body where it stands when no rect is near", () => {
    const rocks: SolidRect[] = [
      { x: 0, y: 0, w: 40, h: 40 },
      { x: 0, y: 900, w: 40, h: 40 },
    ];
    // Outside the field, so the clamp moves it and the free check runs.
    const body = { x: -5, y: 450, radius: 16 };

    settleSolidBody(body, {
      bounds: { minX: 0, maxX: 1000, minY: 0, maxY: 1000 },
      obstacles: rocks,
      // Cells between the two rocks hold no geometry, so the lookup skips them.
      rectIndex: createSolidRectIndex(rocks),
    });

    expect(body.x).toBeCloseTo(0);
    expect(body.y).toBeCloseTo(450);
  });

  it("keeps a body that already stands clear exactly where it is", () => {
    const body = { x: 300, y: 300, radius: 16 };
    const before = { ...body };

    settleSolidBody(body, {
      bounds: { minX: 0, maxX: 1000, minY: 0, maxY: 1000 },
      obstacles: [{ x: 500, y: 500, w: 20, h: 20 }],
      blockers: [{ x: 100, y: 100, radius: 20 }],
    });

    expect(body).toEqual(before);
  });

  it("ignores a rect that vanished from the list after the index was built", () => {
    const rock: SolidRect = { x: 100, y: 100, w: 40, h: 40 };
    const rects: SolidRect[] = [rock];
    const rectIndex = createSolidRectIndex(rects)!;
    rects[0] = undefined as unknown as SolidRect;
    const body = { x: 100, y: 100, radius: 10 };

    settleSolidBody(body, { obstacles: rects, rectIndex });

    expect(body).toEqual({ x: 100, y: 100, radius: 10 });
  });
});
