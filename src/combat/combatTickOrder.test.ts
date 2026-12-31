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
      steps[phase] = () => {
        order.push(phase);
      };
    }
    expect(runCombatTickOrder(steps)).toBe(true);
    expect(order).toEqual([...COMBAT_TICK_PHASES]);
  });

  it("skips phases with no step", () => {
    const order: CombatTickPhase[] = [];
    expect(
      runCombatTickOrder({
        move: () => {
          order.push("move");
        },
        enemy: () => {
          order.push("enemy");
        },
      }),
    ).toBe(true);
    expect(runCombatTickOrder({})).toBe(true);
    expect(order).toEqual(["move", "enemy"]);
  });

  it("stops later phases when a step returns false", () => {
    const order: CombatTickPhase[] = [];
    expect(
      runCombatTickOrder({
        status: () => {
          order.push("status");
          return false;
        },
        move: () => {
          order.push("move");
        },
        attack: () => {
          order.push("attack");
        },
        enemy: () => {
          order.push("enemy");
        },
      }),
    ).toBe(false);
    expect(order).toEqual(["status"]);
  });
});
