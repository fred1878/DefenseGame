import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  bootBreachNight,
  endBreachNight,
  spawnSouthOf,
  type BreachNight,
} from "../../test/scene/breachBoot";

describe("per-enemy breach thresholds with a far gap (real Phaser)", () => {
  let b: BreachNight;
  beforeAll(async () => {
    b = await bootBreachNight([7, 8]);
  });
  afterAll(() => endBreachNight(b));

  it("a sapper bashes the wall while a reaver walks to the gap", () => {
    const sapper = spawnSouthOf(b.defense, 1, "fast_sapper");
    const reaver = spawnSouthOf(b.defense, 2, "reaver");
    const reaverStartX = reaver.sprite.x;
    let sapperBreached = false;
    let reaverBreached = false;
    for (let i = 0; i < 90; i++) {
      b.boot.h.step(1);
      if (sapper.nav.breach) sapperBreached = true;
      if (reaver.nav.breach) reaverBreached = true;
    }
    expect(sapperBreached).toBe(true);
    expect(reaverBreached).toBe(false);
    expect(reaver.sprite.x).toBeGreaterThan(reaverStartX + 20);
    expect(
      b.e2e.structureStates().every((s) => s.hp === s.hpMax || s.uid !== "p2"),
    ).toBe(true);
  });
});
