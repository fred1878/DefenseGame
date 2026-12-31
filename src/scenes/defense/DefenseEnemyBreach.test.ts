import { describe, expect, it, vi } from "vitest";
import { createRng } from "../../core/rng";
import {
  createDefenseTickHarness,
  sealedStructureRects,
} from "../../test/defenseTickHarness";

/**
 * A slow or busy CI runner can take longer than Vitest's 5 s default for these
 * headless fights; the timeout is not part of the behaviour under test.
 */
const TEST_TIMEOUT_MS = 30_000;

describe("tickDefenseEnemies with structures (headless)", () => {
  function run(frames: number) {
    // Enemy kits roll their crit chance on Math.random, like the game does, so
    // seed it for the run: the same seed has to replay the same fight.
    const random = vi.spyOn(Math, "random").mockImplementation(createRng(7));
    try {
      const h = createDefenseTickHarness(40, 7, sealedStructureRects(18));
      for (let i = 0; i < frames; i++) h.step(16);
      return h;
    } finally {
      random.mockRestore();
    }
  }

  it("enemies bash a sealed field without throwing and wear the structures down", {
    timeout: TEST_TIMEOUT_MS,
  }, () => {
    const h = run(900);
    const damaged = h.structures.filter((s) => s.hp < s.hpMax);
    expect(damaged.length).toBeGreaterThan(0);
    // Enemies share damage, they do not all pick different walls forever.
    expect(damaged.length).toBeLessThan(h.structures.length);
  });

  it("is deterministic for a given seed", { timeout: TEST_TIMEOUT_MS }, () => {
    expect(run(300).digest()).toBe(run(300).digest());
  });
});
