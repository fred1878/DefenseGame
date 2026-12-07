import { describe, expect, it } from "vitest";
import { createRng } from "../core/rng";
import { gearFixture } from "../test/gearFixture";
import { resolveAffixParams } from "./itemGen";
import { gearStatsFor, resolveItem } from "./itemStats";
import type { AffixDef, GearCatalog, ItemInstance } from "./gearTypes";

const catalog: GearCatalog = gearFixture();

const RIDER_DEF: AffixDef = {
  id: "sturdy_rider",
  label: "Sturdy",
  position: "prefix",
  types: ["helm"],
  weight: 10,
  pool: "stat",
  trigger: "hit",
  effect: {
    stat: "armour",
    rider: {
      condition: "whileBelowHpPct",
      args: { pct: { min: 50, max: 60 } },
      value: { min: 8, max: 11 },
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

describe("rider rolls", () => {
  it("draws the rider value and its condition args from bands", () => {
    const withBands = defFor(RIDER_DEF);
    const params = resolveAffixParams(
      withBands.affixes.sturdy_rider!,
      createRng(9),
    )!;
    expect(params["rider.value"]).toBeGreaterThanOrEqual(8);
    expect(params["rider.value"]).toBeLessThanOrEqual(11);
    expect(params["rider.args.pct"]).toBeGreaterThanOrEqual(50);
    expect(params["rider.args.pct"]).toBeLessThanOrEqual(60);
  });

  it("is deterministic for the same seed and field order", () => {
    const withBands = defFor(RIDER_DEF);
    const a = resolveAffixParams(
      withBands.affixes.sturdy_rider!,
      createRng(123),
    );
    const b = resolveAffixParams(
      withBands.affixes.sturdy_rider!,
      createRng(123),
    );
    expect(a).toEqual(b);
  });

  it("keeps rider bonuses out of the static totals", () => {
    const withBands = defFor(RIDER_DEF);
    const item = helm([
      {
        id: "sturdy_rider",
        value: 6,
        params: { "rider.value": 9, "rider.args.pct": 55 },
      },
    ]);
    const resolved = resolveItem(withBands, item)!;
    expect(resolved.riders).toEqual([
      {
        condition: "whileBelowHpPct",
        args: { pct: 55 },
        modifier: { stat: "armour", value: 9 },
      },
    ]);
    const stats = gearStatsFor(withBands, {
      items: [item],
      equipped: { helm: 1 },
      nextUid: 2,
    });
    // The base 6 armour is on the sheet; the conditional 9 is not.
    const bare = gearStatsFor(withBands, {
      items: [helm([])],
      equipped: { helm: 1 },
      nextUid: 2,
    });
    expect(stats.flat.armour).toBe(bare.flat.armour + 6);
    expect(stats.riders).toHaveLength(1);
  });

  it("reads the band midpoint for rolls saved before params existed", () => {
    const withBands = defFor(RIDER_DEF);
    const item = helm([{ id: "sturdy_rider", value: 6 }]);
    const resolved = resolveItem(withBands, item)!;
    // The rider value is a stat, so its midpoint keeps 2 decimals.
    expect(resolved.riders[0]!.modifier.value).toBe(9.5);
    expect(resolved.riders[0]!.args.pct).toBe(55);
  });

  it("emits no rider for a plain stat effect", () => {
    const plain: AffixDef = {
      ...RIDER_DEF,
      id: "plain",
      effect: { stat: "armour" },
    };
    const resolved = resolveItem(
      defFor(plain),
      helm([{ id: "plain", value: 4 }]),
    )!;
    expect(resolved.riders).toEqual([]);
  });
});
