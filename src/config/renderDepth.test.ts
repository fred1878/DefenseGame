import { describe, expect, it } from "vitest";
import { DEFENSE_RENDER_DEPTH } from "./renderDepth";

describe("DEFENSE_RENDER_DEPTH", () => {
  it("keeps the foot-y band over the floor and under the projectiles", () => {
    expect(DEFENSE_RENDER_DEPTH.footSortFar).toBeGreaterThan(
      DEFENSE_RENDER_DEPTH.structureFloor,
    );
    expect(DEFENSE_RENDER_DEPTH.footSortNear).toBeGreaterThan(
      DEFENSE_RENDER_DEPTH.footSortFar,
    );
    expect(DEFENSE_RENDER_DEPTH.footSortNear).toBeLessThan(
      DEFENSE_RENDER_DEPTH.projectile,
    );
  });

  it("draws floating damage numbers above enemy nameplates", () => {
    expect(DEFENSE_RENDER_DEPTH.damageNumber).toBeGreaterThan(
      DEFENSE_RENDER_DEPTH.enemyNameplate,
    );
    expect(DEFENSE_RENDER_DEPTH.allyNameplate).toBeGreaterThan(
      DEFENSE_RENDER_DEPTH.enemyNameplate,
    );
    expect(DEFENSE_RENDER_DEPTH.damageNumber).toBeGreaterThan(
      DEFENSE_RENDER_DEPTH.allyNameplate,
    );
  });
});
