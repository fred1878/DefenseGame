import { describe, expect, it } from "vitest";
import {
  COMBAT_TICK_PHASES,
  runCombatTickOrder,
  type CombatTickPhase,
  type CombatTickSteps,
} from "./combatTickOrder";

describe("runCombatTickOrder", () => {
  it("lists the shared phases in combat order", () => {
    expect(COMBAT_TICK_PHASES).toEqual([
      "status",
      "move",
      "attack",
      "spell",
      "enemy",
      "projectile",
    ]);
  });

  it("runs every supplied step in the shared order", () => {
    const order: CombatTickPhase[] = [];
    const steps: CombatTickSteps = {};
    for (const phase of [...COMBAT_TICK_PHASES].reverse()) {
      steps[phase] = () => order.push(phase);
    }
    runCombatTickOrder(steps);
    expect(order).toEqual([...COMBAT_TICK_PHASES]);
  });

  it("skips phases with no step", () => {
    const order: CombatTickPhase[] = [];
    runCombatTickOrder({
      move: () => order.push("move"),
      enemy: () => order.push("enemy"),
    });
    runCombatTickOrder({});
    expect(order).toEqual(["move", "enemy"]);
  });
});
