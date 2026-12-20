import { describe, expect, it } from "vitest";
import type Phaser from "phaser";
import { fakeGameObject } from "../../test/fakeScene";
import { strokeExclusivePickOneRing } from "./talentPickOneRing";

describe("strokeExclusivePickOneRing", () => {
  it("draws a dashed outer ring in twelve segments", () => {
    const g = fakeGameObject("graphics");
    strokeExclusivePickOneRing(
      g as unknown as Phaser.GameObjects.Graphics,
      100,
      200,
      35,
      0xffaa00,
      2,
    );
    const strokes = g.callsTo("strokePath");
    expect(strokes).toHaveLength(12);
    const arcs = g.callsTo("arc");
    expect(arcs).toHaveLength(12);
    expect(arcs[0]![0]).toBe(100);
    expect(arcs[0]![1]).toBe(200);
    expect(arcs[0]![2]).toBe(35);
  });
});
