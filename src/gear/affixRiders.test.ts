import { describe, expect, it } from "vitest";
import type { AffixRiderState, RiderCondition } from "./gearTypes";
import {
  applyActiveRiders,
  riderHolds,
  type CombatContext,
} from "./affixRiders";

const rider = (
  condition: RiderCondition,
  args: AffixRiderState["args"] = {},
  value = 10,
): AffixRiderState => ({
  condition,
  args,
  modifier: { stat: "armour", value },
});

type Case = {
  condition: RiderCondition;
  args: AffixRiderState["args"];
  yes: CombatContext;
  no: CombatContext;
};

const CASES: Case[] = [
  {
    condition: "whileBelowHpPct",
    args: { pct: 50 },
    yes: { playerHpPct: 49 },
    no: { playerHpPct: 50 },
  },
  {
    condition: "whileAboveHpPct",
    args: { pct: 50 },
    yes: { playerHpPct: 51 },
    no: { playerHpPct: 50 },
  },
  {
    condition: "vsBelowHpPct",
    args: { pct: 30 },
    yes: { targetHpPct: 29 },
    no: { targetHpPct: 30 },
  },
  {
    condition: "vsAboveHpPct",
    args: { pct: 80 },
    yes: { targetHpPct: 81 },
    no: { targetHpPct: 80 },
  },
  {
    condition: "whileStationaryMs",
    args: { ms: 1000 },
    yes: { stationaryMs: 1000 },
    no: { stationaryMs: 999 },
  },
  {
    condition: "whileMoving",
    args: {},
    yes: { moving: true },
    no: { moving: false },
  },
  {
    condition: "afterMissMs",
    args: { ms: 2000 },
    yes: { sinceMissMs: 2000 },
    no: { sinceMissMs: 2001 },
  },
  {
    condition: "afterHitTakenMs",
    args: { ms: 3000 },
    yes: { sinceHitTakenMs: 0 },
    no: { sinceHitTakenMs: 3001 },
  },
  {
    condition: "afterDodgeMs",
    args: { ms: 2500 },
    yes: { sinceDodgeMs: 2500 },
    no: { sinceDodgeMs: 2501 },
  },
  {
    condition: "afterKillMs",
    args: { ms: 4000 },
    yes: { sinceKillMs: 4000 },
    no: { sinceKillMs: 4001 },
  },
  {
    condition: "noDamageTakenMs",
    args: { ms: 4000 },
    yes: { sinceDamageMs: 4000 },
    no: { sinceDamageMs: 3999 },
  },
  {
    condition: "outOfCombatMs",
    args: { ms: 3000 },
    yes: { outOfCombatMs: 3000 },
    no: { outOfCombatMs: 2999 },
  },
  {
    condition: "atRangeMin",
    args: { wu: 400 },
    yes: { rangeToTargetWu: 400 },
    no: { rangeToTargetWu: 399 },
  },
  {
    condition: "nearbyEnemiesMin",
    args: { n: 2 },
    yes: { nearbyEnemies: 2 },
    no: { nearbyEnemies: 1 },
  },
  {
    condition: "vsArmourAbove",
    args: { value: 40 },
    yes: { targetArmour: 41 },
    no: { targetArmour: 40 },
  },
  {
    condition: "vsShielded",
    args: {},
    yes: { targetShielded: true },
    no: { targetShielded: false },
  },
  {
    condition: "atFullResource",
    args: {},
    yes: { resourcePct: 100 },
    no: { resourcePct: 99 },
  },
];

describe("riderHolds", () => {
  it("covers every condition in the closed set", () => {
    expect(CASES).toHaveLength(17);
  });

  it.each(CASES)(
    "evaluates $condition against live state",
    ({ condition, args, yes, no }) => {
      expect(riderHolds(rider(condition, args), yes)).toBe(true);
      expect(riderHolds(rider(condition, args), no)).toBe(false);
    },
  );

  it.each(CASES)(
    "never pays out $condition when its state is unknown",
    ({ condition, args }) => {
      expect(riderHolds(rider(condition, args), {})).toBe(false);
    },
  );

  it("requires the condition's argument to be resolved", () => {
    expect(riderHolds(rider("whileBelowHpPct", {}), { playerHpPct: 1 })).toBe(
      false,
    );
    expect(riderHolds(rider("atRangeMin", {}), { rangeToTargetWu: 9999 })).toBe(
      false,
    );
  });
});

describe("applyActiveRiders", () => {
  it("returns only the bonuses whose conditions hold, in order", () => {
    const riders = [
      rider("whileBelowHpPct", { pct: 50 }, 8),
      rider("whileMoving", {}, 4),
      rider("vsShielded", {}, 6),
    ];
    expect(
      applyActiveRiders(riders, {
        playerHpPct: 40,
        moving: false,
        targetShielded: true,
      }),
    ).toEqual([
      { stat: "armour", value: 8 },
      { stat: "armour", value: 6 },
    ]);
  });

  it("stacks two riders with the same condition (no dedupe)", () => {
    const riders = [rider("whileMoving", {}, 4), rider("whileMoving", {}, 6)];
    expect(applyActiveRiders(riders, { moving: true })).toHaveLength(2);
  });

  it("is empty with no context and no riders", () => {
    expect(applyActiveRiders([], {})).toEqual([]);
    expect(applyActiveRiders([rider("whileMoving")], {})).toEqual([]);
  });
});
