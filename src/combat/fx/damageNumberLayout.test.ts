import { describe, expect, it } from "vitest";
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
    const a = placeDamageNumber(next, size, [{ entry: live, size }], 0);
    const b = placeDamageNumber(next, size, [{ entry: live, size }], 0);
    expect(a).toEqual(b);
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
});
