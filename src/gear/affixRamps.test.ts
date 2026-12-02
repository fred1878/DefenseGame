import { afterEach, describe, expect, it } from "vitest";
import {
  activeRampModifiers,
  clearRampSource,
  configureRamps,
  liveRamps,
  noteRampEvent,
  rampStacks,
  rampTick,
  resetRamps,
} from "./affixRamps";
import type { AffixRampState } from "./gearTypes";

const ramp = (
  key: string,
  overrides: Partial<AffixRampState> = {},
): AffixRampState => ({
  key,
  source: "consecutiveHit",
  perStack: 2,
  maxStacks: 4,
  decayMs: 1500,
  modifier: { stat: "attackSpeedPct", value: 2 },
  ...overrides,
});

afterEach(() => configureRamps([]));

describe("affixRamps", () => {
  it("stacks on its own event, caps, and scales the modifier", () => {
    configureRamps([ramp("1:of_haste")]);
    expect(noteRampEvent("consecutiveHit", 100)).toBe(true);
    expect(noteRampEvent("skillUsed", 200)).toBe(false);
    noteRampEvent("consecutiveHit", 300);
    noteRampEvent("consecutiveHit", 400);
    noteRampEvent("consecutiveHit", 500);
    expect(rampStacks()).toEqual([
      {
        key: "1:of_haste",
        source: "consecutiveHit",
        stacks: 4,
        maxStacks: 4,
        decayMs: 1500,
        lastAt: 500,
      },
    ]);
    expect(activeRampModifiers()).toEqual([
      { stat: "attackSpeedPct", value: 8 },
    ]);
    expect(liveRamps()).toEqual([
      {
        key: "1:of_haste",
        source: "consecutiveHit",
        perStack: 2,
        maxStacks: 4,
        decayMs: 1500,
        stacks: 4,
        lastAt: 500,
        modifier: { stat: "attackSpeedPct", value: 2 },
      },
    ]);
    // At the cap, another hit refreshes the timer but does not change stats.
    expect(noteRampEvent("consecutiveHit", 700)).toBe(false);
    expect(rampStacks()[0]!.lastAt).toBe(700);
  });

  it("keeps two items' ramps separate and ignores other sources", () => {
    configureRamps([
      ramp("1:of_haste"),
      ramp("2:of_haste", { perStack: 4 }),
      ramp("3:of_reprisal", {
        source: "hitTaken",
        perStack: 5,
        modifier: { stat: "damagePct", value: 5 },
      }),
    ]);
    noteRampEvent("consecutiveHit", 100);
    noteRampEvent("consecutiveHit", 100);
    noteRampEvent("hitTaken", 100);
    expect(rampStacks().map((s) => [s.key, s.stacks])).toEqual([
      ["1:of_haste", 2],
      ["2:of_haste", 2],
      ["3:of_reprisal", 1],
    ]);
    expect(activeRampModifiers()).toEqual([
      { stat: "attackSpeedPct", value: 4 },
      { stat: "attackSpeedPct", value: 8 },
      { stat: "damagePct", value: 5 },
    ]);
  });

  it("drops the whole stack set when decay elapses, and refreshes on a new event", () => {
    configureRamps([ramp("1:of_haste")]);
    noteRampEvent("consecutiveHit", 1000);
    noteRampEvent("consecutiveHit", 1200);
    expect(rampTick(2699)).toBe(false);
    expect(rampStacks()[0]!.stacks).toBe(2);
    expect(rampTick(2700)).toBe(true);
    expect(rampStacks()).toEqual([]);
    expect(activeRampModifiers()).toEqual([]);
  });

  it("clears a broken consecutive chain but leaves other sources", () => {
    configureRamps([
      ramp("1:of_haste"),
      ramp("2:of_reprisal", { source: "hitTaken" }),
    ]);
    noteRampEvent("consecutiveHit", 100);
    noteRampEvent("hitTaken", 100);
    expect(clearRampSource("consecutiveHit")).toBe(true);
    expect(rampStacks().map((s) => s.key)).toEqual(["2:of_reprisal"]);
    expect(clearRampSource("consecutiveHit")).toBe(false);
  });

  it("resetRamps clears all stacks and reports whether any were live", () => {
    configureRamps([ramp("1:of_haste")]);
    expect(resetRamps()).toBe(false);
    noteRampEvent("consecutiveHit", 100);
    expect(resetRamps()).toBe(true);
    expect(rampStacks()).toEqual([]);
  });

  it("scales element, class and per-spell modifiers without losing their key", () => {
    configureRamps([
      ramp("e", {
        perStack: 3,
        modifier: { stat: "elementDamagePct", element: "fire", value: 3 },
      }),
      ramp("c", {
        perStack: 4,
        modifier: { stat: "classDamagePct", class: "magic", value: 4 },
      }),
      ramp("s", {
        perStack: 5,
        modifier: { stat: "spellDamagePct", spell: "meteor", value: 5 },
      }),
    ]);
    noteRampEvent("consecutiveHit", 100);
    noteRampEvent("consecutiveHit", 200);
    expect(activeRampModifiers()).toEqual([
      { stat: "elementDamagePct", element: "fire", value: 6 },
      { stat: "classDamagePct", class: "magic", value: 8 },
      { stat: "spellDamagePct", spell: "meteor", value: 10 },
    ]);
  });

  it("configured ramps without a stack emit nothing", () => {
    configureRamps([ramp("1:of_haste")]);
    expect(rampStacks()).toEqual([]);
    expect(activeRampModifiers()).toEqual([]);
  });
});
