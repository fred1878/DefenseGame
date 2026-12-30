import { describe, expect, it } from "vitest";
import { damageNumbersConfig } from "../../config/damageNumbers";
import {
  createDamageNumberState,
  spawnOrAggregateDamageNumber,
  damageNumberPose,
  type ActiveDamageNumber,
} from "./damageNumbers";
import { placeDamageNumber, sweptBounds } from "./damageNumberLayout";

function entry(
  id: number,
  x: number,
  y: number,
  crit = false,
): ActiveDamageNumber {
  return {
    id,
    targetId: `e${id}`,
    kind: "physical",
    isCrit: crit,
    amount: 12,
    startX: x,
    startY: y,
    spawnedAtMs: 0,
    lastHitAtMs: 0,
    seed: id,
  };
}

function overlap(
  a: { l: number; r: number; t: number; b: number },
  b: { l: number; r: number; t: number; b: number },
): boolean {
  return a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
}

describe("damage number layout", () => {
  it("leaves an isolated label where it spawned", () => {
    const next = entry(2, 100, 100, true);
    expect(placeDamageNumber(next, { width: 40, height: 28 }, [], 0)).toEqual({
      dx: 0,
      dy: 0,
    });
  });

  it("moves a new label off a live one and keeps the choice deterministic", () => {
    const live = entry(1, 100, 100, true);
    const next = entry(2, 104, 102, true);
    const size = { width: 46, height: 32 };
    const liveSize = { width: 12, height: 10 };
    const a = placeDamageNumber(
      next,
      size,
      [{ entry: live, size: liveSize }],
      400,
    );
    const b = placeDamageNumber(
      next,
      size,
      [{ entry: live, size: liveSize }],
      400,
    );
    expect(a).toEqual(b);
    expect(a.dx !== 0 || a.dy !== 0).toBe(true);
    const placed = { ...next, layoutDx: a.dx, layoutDy: a.dy };
    expect(
      overlap(sweptBounds(next, size, 400), sweptBounds(live, liveSize, 400)),
    ).toBe(true);
    expect(
      overlap(sweptBounds(placed, size, 400), sweptBounds(live, liveSize, 400)),
    ).toBe(false);
    expect(Math.hypot(a.dx, a.dy)).toBeLessThan(size.width);
  });

  it("applies the layout offset in the pose", () => {
    const base = entry(1, 50, 80);
    const moved = { ...base, layoutDx: 12, layoutDy: -20 };
    const p0 = damageNumberPose(base, 0);
    const p1 = damageNumberPose(moved, 0);
    expect(p1.x - p0.x).toBeCloseTo(12);
    expect(p1.y - p0.y).toBeCloseTo(-20);
  });

  it("does not place a label outside the camera when a free spot exists", () => {
    const live = entry(1, 30, 40, true);
    const next = entry(2, 32, 42, true);
    const size = { width: 40, height: 28 };
    const view = { x: 0, y: 0, right: 400, bottom: 700 };
    const placed = placeDamageNumber(
      next,
      size,
      [{ entry: live, size }],
      0,
      view,
    );
    expect(next.startX + placed.dx - size.width / 2).toBeGreaterThanOrEqual(
      view.x,
    );
    expect(next.startX + placed.dx + size.width / 2).toBeLessThanOrEqual(
      view.right,
    );
    expect(next.startY + placed.dy - size.height / 2).toBeGreaterThanOrEqual(
      view.y,
    );
  });

  it("keeps aggregation and the active cap working with layout offsets", () => {
    let state = createDamageNumberState();
    const first = spawnOrAggregateDamageNumber(
      state,
      { targetId: "a", x: 10, y: 10, amount: 5, kind: "physical" },
      0,
    );
    state = first.state;
    const again = spawnOrAggregateDamageNumber(
      state,
      { targetId: "a", x: 10, y: 10, amount: 4, kind: "physical" },
      20,
    );
    expect(again.action).toBe("aggregate");
  });
  it("covers every kind's full motion and pop", () => {
    const kinds = Object.keys(damageNumbersConfig().styles) as Array<
      keyof ReturnType<typeof damageNumbersConfig>["styles"]
    >;
    const size = { width: 40, height: 28 };
    for (const kind of kinds) {
      const e = { ...entry(1, 200, 300, true), kind };
      const box = sweptBounds(e, size, 0);
      const duration = damageNumbersConfig().styles[kind].motion.durationMs;
      for (let t = 0; t < duration; t += 7) {
        const pose = damageNumberPose(e, t);
        const hw = (size.width * pose.scale) / 2;
        const hh = (size.height * pose.scale) / 2;
        expect(pose.x - hw).toBeGreaterThanOrEqual(box.l);
        expect(pose.x + hw).toBeLessThanOrEqual(box.r);
        expect(pose.y - hh).toBeGreaterThanOrEqual(box.t);
        expect(pose.y + hh).toBeLessThanOrEqual(box.b);
      }
    }
  });

  it("leaves targets outside the camera where they are", () => {
    const view = { x: 0, y: 0, right: 400, bottom: 700 };
    const size = { width: 40, height: 28 };
    for (const [x, y] of [
      [-50, 100],
      [500, 100],
      [100, -50],
      [100, 800],
    ] as const) {
      expect(placeDamageNumber(entry(1, x, y), size, [], 0, view)).toEqual({
        dx: 0,
        dy: 0,
      });
    }
  });

  it.each([false, true])(
    "never moves further than the cap before camera clamping (crit: %s)",
    (crit) => {
      const size = { width: 40, height: 28 };
      let seed = 3;
      const rand = () => {
        seed = (seed * 16807) % 2147483647;
        return seed / 2147483647;
      };
      for (let i = 0; i < 100; i++) {
        const next = {
          ...entry(100, 500, 500, crit),
          layoutDx: 300,
          layoutDy: -300,
        };
        const live = Array.from({ length: 1 + (i % 8) }, (_, j) => ({
          entry: entry(
            j,
            500 + (rand() - 0.5) * 160,
            500 + (rand() - 0.5) * 160,
            j % 2 === 0,
          ),
          size: { width: 10 + rand() * 80, height: 10 + rand() * 40 },
        }));
        const placed = placeDamageNumber(next, size, live, 0);
        expect(Math.abs(placed.dx)).toBeLessThanOrEqual(size.width);
        expect(placed.dy).toBeGreaterThanOrEqual(-size.height);
        expect(placed.dy).toBeLessThanOrEqual(size.height * 0.5);
      }
    },
  );

  it("chooses a free in-cap spot when one exists", () => {
    const size = { width: 40, height: 28 };
    const next = entry(2, 300, 300);
    const now = 600;
    const live = [
      { entry: entry(1, 320, 300), size: { width: 12, height: 10 } },
    ];
    const placed = placeDamageNumber(next, size, live, now);
    const box = sweptBounds(
      { ...next, layoutDx: placed.dx, layoutDy: placed.dy },
      size,
      now,
    );
    expect(
      overlap(
        sweptBounds(next, size, now),
        sweptBounds(live[0]!.entry, live[0]!.size, now),
      ),
    ).toBe(true);
    for (const l of live) {
      expect(overlap(box, sweptBounds(l.entry, l.size, now))).toBe(false);
    }
    expect(Math.abs(placed.dx)).toBeLessThanOrEqual(size.width);
    expect(placed.dy).toBeGreaterThanOrEqual(-size.height);
    expect(placed.dy).toBeLessThanOrEqual(size.height / 2);
  });

  describe("when no in-cap spot is free", () => {
    type Box = { l: number; r: number; t: number; b: number };
    const area = (a: Box, b: Box) =>
      Math.max(0, Math.min(a.r, b.r) - Math.max(a.l, b.l)) *
      Math.max(0, Math.min(a.b, b.b) - Math.max(a.t, b.t));

    it("minimises total overlap area", () => {
      const size = { width: 40, height: 28 };
      const next = entry(9, 300, 300, true);
      const live = [
        { entry: entry(1, 300, 300, true), size },
        { entry: entry(2, 300, 270, true), size },
        { entry: entry(3, 340, 300, true), size },
        { entry: entry(4, 340, 300, true), size },
      ];
      const total = (dx: number, dy: number) => {
        const box = sweptBounds(
          { ...next, layoutDx: dx, layoutDy: dy },
          size,
          0,
        );
        return live.reduce(
          (sum, l) => sum + area(box, sweptBounds(l.entry, l.size, 0)),
          0,
        );
      };
      const placed = placeDamageNumber(next, size, live, 0);
      const chosen = total(placed.dx, placed.dy);
      expect(chosen).toBeGreaterThan(0);
      expect(chosen).toBeLessThan(total(0, 0));
      for (let row = -4; row <= 2; row++) {
        for (let col = -4; col <= 4; col++) {
          const other = total((col * size.width) / 4, (row * size.height) / 4);
          expect(chosen).toBeLessThanOrEqual(other + 1e-6);
          if (Math.abs(other - chosen) < 1e-6) {
            expect(Math.hypot(placed.dx, placed.dy)).toBeLessThanOrEqual(
              Math.hypot((col * size.width) / 4, (row * size.height) / 4) +
                1e-6,
            );
          }
        }
      }
      // The right side stacks two labels, so the left side has less overlap.
      expect(placed.dx).toBeLessThan(0);
    });

    it("breaks equal-overlap ties by choosing the nearest spot", () => {
      const size = { width: 40, height: 28 };
      const next = entry(2, 300, 300);
      const live = [
        { entry: entry(1, 300, 300), size: { width: 2000, height: 2000 } },
      ];
      expect(placeDamageNumber(next, size, live, 0)).toEqual({ dx: 0, dy: 0 });
    });

    it("prefers the upper spot when equal free spots are equally near", () => {
      const size = { width: 40, height: 40 };
      const now = 800;
      const next = entry(2, 300, 300);
      // The other label overlaps only the lower-right corner.
      const other = { width: 40, height: 40 };
      const base = sweptBounds(next, size, now);
      const raw = sweptBounds(entry(1, 300, 300), other, now);
      const live = [
        {
          entry: entry(
            1,
            300 + (base.r - 12 - raw.l),
            300 + (base.b - 12 - raw.t),
          ),
          size: other,
        },
      ];
      expect(placeDamageNumber(next, size, live, now)).toEqual({
        dx: 0,
        dy: -20,
      });
    });
  });

  it("still clamps labels of visible targets to the camera", () => {
    const size = { width: 40, height: 28 };
    const view = { x: 0, y: 0, right: 400, bottom: 700 };
    for (const [x, y] of [
      [2, 2],
      [398, 300],
      [200, 698],
    ] as const) {
      const next = entry(2, x, y, true);
      const placed = placeDamageNumber(
        next,
        size,
        [{ entry: entry(1, x, y, true), size }],
        0,
        view,
      );
      const box = sweptBounds(
        { ...next, layoutDx: placed.dx, layoutDy: placed.dy },
        size,
        0,
      );
      expect(box.l).toBeGreaterThanOrEqual(view.x - 1e-6);
      expect(box.r).toBeLessThanOrEqual(view.right + 1e-6);
      expect(box.t).toBeGreaterThanOrEqual(view.y - 1e-6);
      expect(box.b).toBeLessThanOrEqual(view.bottom + 1e-6);
    }
  });
});
