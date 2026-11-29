import { describe, expect, it } from "vitest";
import {
  createDefenseTickHarness,
  sealedStructureRects,
} from "../../test/defenseTickHarness";

describe("tickDefenseEnemies with structures (headless)", () => {
  function run(frames: number) {
    const h = createDefenseTickHarness(40, 7, sealedStructureRects(18));
    for (let i = 0; i < frames; i++) h.step(16);
    return h;
  }

  it("enemies bash a sealed field without throwing and wear the structures down", () => {
    const h = run(900);
    const damaged = h.structures.filter((s) => s.hp < s.hpMax);
    expect(damaged.length).toBeGreaterThan(0);
    // Enemies share damage, they do not all pick different walls forever.
    expect(damaged.length).toBeLessThan(h.structures.length);
  });

  it("is deterministic for a given seed", () => {
    expect(run(300).digest()).toBe(run(300).digest());
  });
});
