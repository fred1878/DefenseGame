import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  bootBreachNight,
  endBreachNight,
  spawnSouthOf,
  type BreachNight,
} from "../../test/scene/breachBoot";

const KINDS = [
  "grunt",
  "skirmisher",
  "charger",
  "slow_siege",
  "sentry_archer",
  "arrow_rain_archer",
  "javelineer",
  "lobber",
  "reaver",
];

describe("every enemy kind attacks a structure in a sealed field (real Phaser)", () => {
  let b: BreachNight;
  beforeAll(async () => {
    b = await bootBreachNight([]);
  });
  afterAll(() => endBreachNight(b));

  it("each kind plans a breach and swings at a structure", () => {
    const lanes = KINDS.map((defId, col) => ({
      defId,
      enemy: spawnSouthOf(b.defense, col, defId),
      planned: false,
      swung: false,
    }));
    for (let i = 0; i < 2400; i++) {
      b.boot.h.step(1);
      for (const lane of lanes) {
        if (!lane.enemy.damageable.alive) continue;
        const target = lane.enemy.nav.breach;
        if (!target) continue;
        lane.planned = true;
        if (lane.enemy.combat.phase !== "idle") lane.swung = true;
      }
      if (lanes.every((l) => l.swung)) break;
    }
    const summary = lanes.map((l) => `${l.defId}:${l.planned}/${l.swung}`);
    expect(summary).toEqual(KINDS.map((k) => `${k}:true/true`));
  });
});
