import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  bootBreachNight,
  endBreachNight,
  spawnSouthOf,
  type BreachNight,
} from "../../test/scene/breachBoot";

describe("breach AI with a sealed field (real Phaser)", () => {
  let b: BreachNight;
  beforeAll(async () => {
    b = await bootBreachNight([]);
  });
  afterAll(() => endBreachNight(b));

  it("a sapper bashes through a fully sealed row and the grid opens", () => {
    const sapper = spawnSouthOf(b.defense, 4, "fast_sapper");
    b.boot.h.step(1);
    const grid = b.defense.getNavGrid();
    expect(grid.breach?.profileFor("fast_sapper")).toBeDefined();
    let sawBreach = false;
    for (let i = 0; i < 1200; i++) {
      b.boot.h.step(1);
      if (sapper.nav.breach) sawBreach = true;
      if (b.e2e.structureStates().some((s) => !s.alive)) break;
    }
    expect(sawBreach).toBe(true);
    const states = b.e2e.structureStates();
    expect(states.some((s) => s.hp < s.hpMax)).toBe(true);
    expect(states.some((s) => !s.alive)).toBe(true);
  });
});
