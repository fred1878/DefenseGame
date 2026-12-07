import { describe, expect, it } from "vitest";
import { createRng } from "../core/rng";
import { gearFixture } from "../test/gearFixture";
import { resolveAffixParams } from "./itemGen";
import { gearStatsFor, resolveItem } from "./itemStats";
import type { AffixDef, GearCatalog, ItemInstance } from "./gearTypes";

const catalog: GearCatalog = gearFixture();

const RAMP_DEF: AffixDef = {
  id: "haste_ramp",
  label: "Haste Ramp",
  position: "suffix",
  types: ["helm"],
  weight: 1,
  pool: "stat",
  trigger: "hit",
  effect: {
    stat: "attackSpeedPct",
    ramp: {
      source: "consecutiveHit",
      perStack: { min: 2, max: 3 },
      maxStacks: { min: 4, max: 6 },
      decayMs: { min: 1500, max: 2000 },
    },
  },
  tiers: [{ minItemLevel: 1, min: 5, max: 8 }],
};

const defFor = (def: AffixDef): GearCatalog => ({
  ...catalog,
  affixes: { ...catalog.affixes, [def.id]: def },
});

const helm = (affixes: ItemInstance["affixes"]): ItemInstance => ({
  uid: 1,
  baseId: "cap",
  rarity: "common",
  itemLevel: 1,
  affixes,
});

describe("ramp rolls", () => {
  it("draws per-stack, max-stack and decay bands from the seed", () => {
    const withBands = defFor(RAMP_DEF);
    const params = resolveAffixParams(
      withBands.affixes.haste_ramp!,
      createRng(9),
    )!;
    expect(params["ramp.perStack"]).toBeGreaterThanOrEqual(2);
    expect(params["ramp.perStack"]).toBeLessThanOrEqual(3);
    expect(params["ramp.maxStacks"]).toBeGreaterThanOrEqual(4);
    expect(params["ramp.maxStacks"]).toBeLessThanOrEqual(6);
    expect(params["ramp.decayMs"]).toBeGreaterThanOrEqual(1500);
    expect(params["ramp.decayMs"]).toBeLessThanOrEqual(2000);
  });

  it("rolls the per-stack bonus to 2 decimals, and its counts whole", () => {
    const withBands = defFor(RAMP_DEF);
    const rolls = Array.from(
      { length: 12 },
      (_, i) =>
        resolveAffixParams(withBands.affixes.haste_ramp!, createRng(i + 1))!,
    );
    for (const params of rolls) {
      expect(params["ramp.perStack"]).toBeGreaterThanOrEqual(2);
      expect(params["ramp.perStack"]).toBeLessThanOrEqual(3);
      expect(Math.round(params["ramp.perStack"]! * 100) / 100).toBe(
        params["ramp.perStack"],
      );
      expect(Number.isInteger(params["ramp.maxStacks"])).toBe(true);
      expect(Number.isInteger(params["ramp.decayMs"])).toBe(true);
    }
    // The per-stack stat keeps fractions; stack caps and ms windows never do.
    expect(
      rolls.some((params) => !Number.isInteger(params["ramp.perStack"])),
    ).toBe(true);
  });

  it("is deterministic for the same seed and field order", () => {
    const withBands = defFor(RAMP_DEF);
    const a = resolveAffixParams(withBands.affixes.haste_ramp!, createRng(123));
    const b = resolveAffixParams(withBands.affixes.haste_ramp!, createRng(123));
    expect(a).toEqual(b);
  });

  it("resolves the persisted ramp, keyed by item and affix", () => {
    const withBands = defFor(RAMP_DEF);
    const item = helm([
      {
        id: "haste_ramp",
        value: 6,
        params: {
          "ramp.perStack": 3,
          "ramp.maxStacks": 5,
          "ramp.decayMs": 1800,
        },
      },
    ]);
    const resolved = resolveItem(withBands, item)!;
    expect(resolved.ramps).toEqual([
      {
        key: "1:haste_ramp",
        source: "consecutiveHit",
        perStack: 3,
        maxStacks: 5,
        decayMs: 1800,
        modifier: { stat: "attackSpeedPct", value: 3 },
      },
    ]);
    // The base tier value is the static stat; ramp stacks stay separate.
    expect(resolved.modifiers).toContainEqual({
      stat: "attackSpeedPct",
      value: 6,
    });
    const stats = gearStatsFor(withBands, {
      items: [item],
      equipped: { helm: 1 },
      nextUid: 2,
    });
    expect(stats.flat.attackSpeedPct).toBe(6);
    expect(stats.ramps).toEqual(resolved.ramps);
  });

  it("reads band midpoints for rolls saved before params existed", () => {
    const withBands = defFor(RAMP_DEF);
    const resolved = resolveItem(
      withBands,
      helm([{ id: "haste_ramp", value: 6 }]),
    )!;
    // The per-stack stat keeps the 2-decimal midpoint; counts stay whole.
    expect(resolved.ramps[0]).toMatchObject({
      perStack: 2.5,
      maxStacks: 5,
      decayMs: 1750,
    });
  });

  it("emits no ramp for a plain stat effect", () => {
    const plain: AffixDef = {
      ...RAMP_DEF,
      id: "plain",
      effect: { stat: "attackSpeedPct" },
    };
    const resolved = resolveItem(
      defFor(plain),
      helm([{ id: "plain", value: 4 }]),
    )!;
    expect(resolved.ramps).toEqual([]);
  });

  it("keeps per-spell ramp stats on the rolled spell", () => {
    const spell: AffixDef = {
      ...RAMP_DEF,
      id: "spell_ramp",
      effect: {
        stat: "spellDamagePct",
        spells: ["fire_bolt", "ice_bolt"],
        ramp: {
          source: "skillUsed",
          perStack: 4,
          maxStacks: 3,
          decayMs: 6000,
        },
      },
    };
    const resolved = resolveItem(
      defFor(spell),
      helm([{ id: "spell_ramp", value: 12, spell: "ice_bolt" }]),
    )!;
    expect(resolved.ramps[0]!.modifier).toEqual({
      stat: "spellDamagePct",
      spell: "ice_bolt",
      value: 4,
    });
  });
});
