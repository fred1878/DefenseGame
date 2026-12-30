import { describe, expect, it } from "vitest";
import { damageNumbersConfig } from "../../config/damageNumbers";
import {
  createDamageNumberState,
  spawnOrAggregateDamageNumber,
  damageNumberPose,
  type ActiveDamageNumber,
} from "./damageNumbers";
import {
  displacementForDamageNumber,
  placeDamageNumber,
  sweptBounds,
} from "./damageNumberLayout";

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
    const a = placeDamageNumber(next, size, [{ entry: live, size }], 0);
    const b = placeDamageNumber(next, size, [{ entry: live, size }], 0);
    expect(a).toEqual(b);
    if (!a) throw new Error("expected a free spot");
    expect(a.dx !== 0 || a.dy !== 0).toBe(true);
    const placed = { ...next, layoutDx: a.dx, layoutDy: a.dy };
    expect(
      overlap(sweptBounds(placed, size, 0), sweptBounds(live, size, 0)),
    ).toBe(false);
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
    if (!placed) throw new Error("expected a free spot");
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

  it("chooses the fewest and oldest labels to displace", () => {
    const view = { x: 0, y: 0, right: 100, bottom: 100 };
    const size = { width: 100, height: 100 };
    const older = { ...entry(1, 50, 50), spawnedAtMs: 0 };
    const newer = { ...entry(2, 50, 50), spawnedAtMs: 10 };
    const next = entry(3, 50, 50);
    expect(
      placeDamageNumber(next, size, [{ entry: older, size }], 20, view),
    ).toBeNull();
    const d = displacementForDamageNumber(
      next,
      size,
      [
        { entry: older, size },
        { entry: newer, size },
      ],
      20,
      view,
    );
    expect(d.removeIds).toEqual([1, 2]);

    // Every candidate is blocked. Prefer to remove older labels when the
    // number of removed labels is equal.
    const tall = { x: 0, y: 0, right: 60, bottom: 300 };
    const layers = [
      { y: 30, at: 40 },
      { y: 120, at: 5 },
      { y: 210, at: 20 },
      { y: 300, at: 20 },
    ].map((layer, i) => ({
      entry: { ...entry(10 + i, 30, layer.y), spawnedAtMs: layer.at },
      size: { width: 60, height: 60 },
    }));
    const chosen = displacementForDamageNumber(
      entry(14, 30, 30),
      { width: 60, height: 35 },
      layers,
      40,
      tall,
    );
    expect(chosen.removeIds).toEqual([11, 12]);
    const remaining = layers.filter(
      (l) => !chosen.removeIds.includes(l.entry.id),
    );
    const placed = {
      ...entry(14, 30, 30),
      layoutDx: chosen.dx,
      layoutDy: chosen.dy,
    };
    for (const l of remaining) {
      expect(
        overlap(
          sweptBounds(placed, { width: 60, height: 35 }, 40),
          sweptBounds(l.entry, l.size, 40),
        ),
      ).toBe(false);
    }
  });
});
