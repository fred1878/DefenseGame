import { describe, expect, it } from "vitest";
import { gearFixture } from "../test/gearFixture";
import type {
  AffixDef,
  FamilyDef,
  GearCatalog,
  ItemInstance,
  SetBonus,
  SetDef,
  UniqueDef,
} from "./gearTypes";
import { resolveItem, sumItemStats } from "./itemStats";
import { setProgressLabel, setProgressLines, setTotals } from "./setBonuses";

const frostAffix = (id: string): AffixDef => ({
  id,
  label: id,
  position: "suffix",
  types: ["meleeWeapon"],
  weight: 1,
  pool: "stat",
  trigger: "hit",
  family: "frost",
  tiers: [{ minItemLevel: 1, min: 1, max: 1 }],
  effect: { stat: "armour" },
});

const frostBonus: SetBonus[] = [
  {
    pieces: 2,
    label: "+5 armour",
    modifiers: [{ stat: "armour", value: 5 }],
  },
  {
    pieces: 3,
    label: "attackers take 3",
    mechanics: [{ kind: "thorns", flat: 3 }],
  },
];

const northBonus: SetBonus[] = [
  { pieces: 1, label: "+10 max HP", modifiers: [{ stat: "maxHp", value: 10 }] },
];

const families: Record<string, FamilyDef> = {
  frost: { id: "frost", label: "Frostbound", bonuses: frostBonus },
};

const sets: Record<string, SetDef> = {
  north: {
    id: "north",
    name: "Wall of the North",
    members: ["north_plate"],
    bonuses: northBonus,
  },
};

const northPlate: UniqueDef = {
  id: "north_plate",
  name: "North Plate",
  rarity: "rare",
  baseId: "cap",
  itemLevel: 1,
  price: 10,
  modifiers: [],
  procs: [],
  mechanics: [],
  active: null,
  setId: "north",
  note: "",
};

const catalog: GearCatalog = {
  ...gearFixture(),
  affixes: {
    ...gearFixture().affixes,
    frost_a: frostAffix("frost_a"),
    frost_b: frostAffix("frost_b"),
  },
  families,
  sets,
  uniques: { ...gearFixture().uniques, north_plate: northPlate },
};

const item = (uid: number, ids: string[], uniqueId?: string): ItemInstance => ({
  uid,
  baseId: "blade",
  rarity: "rare",
  itemLevel: 1,
  affixes: ids.map((id) => ({ id, value: 1 })),
  ...(uniqueId ? { uniqueId } : {}),
});

describe("set totals", () => {
  it("counts a family per affix, not per item", () => {
    const r = resolveItem(catalog, item(1, ["frost_a", "frost_b"]))!;
    const totals = setTotals(catalog, [r]);
    expect(totals.progress).toHaveLength(1);
    expect(totals.progress[0]!.pieces).toBe(2);
    expect(totals.modifiers).toEqual([{ stat: "armour", value: 5 }]);
    // The 3-piece mechanic is not live yet.
    expect(totals.mechanics).toEqual([]);
    expect(totals.progress[0]!.next?.pieces).toBe(3);
  });

  it("grants the three-piece mechanic across items", () => {
    const items = [
      resolveItem(catalog, item(1, ["frost_a", "frost_b"]))!,
      resolveItem(catalog, item(2, ["frost_a"]))!,
    ];
    const totals = setTotals(catalog, items);
    expect(totals.progress[0]!.pieces).toBe(3);
    expect(totals.progress[0]!.next).toBeNull();
    expect(totals.mechanics).toEqual([{ kind: "thorns", flat: 3 }]);
  });

  it("counts an authored set per equipped member", () => {
    const totals = setTotals(catalog, [
      resolveItem(catalog, item(1, [], "north_plate"))!,
    ]);
    expect(totals.progress[0]!.kind).toBe("set");
    expect(totals.progress[0]!.label).toBe("Wall of the North");
    expect(totals.modifiers).toEqual([{ stat: "maxHp", value: 10 }]);
  });

  it("ignores items with no family or set", () => {
    const totals = setTotals(catalog, [resolveItem(catalog, item(1, []))!]);
    expect(totals.progress).toEqual([]);
    expect(totals.modifiers).toEqual([]);
  });
});

describe("set stats", () => {
  it("adds family modifiers and mechanics into the summed stats", () => {
    const stats = sumItemStats(catalog, [
      resolveItem(catalog, item(1, ["frost_a", "frost_b"]))!,
      resolveItem(catalog, item(2, ["frost_a"]))!,
    ]);
    expect(stats.flat.armour).toBeGreaterThanOrEqual(5);
    expect(stats.mechanics.some((m) => m.kind === "thorns")).toBe(true);
  });

  it("merges a set's stacking rows under the set as their source", () => {
    const stacking: GearCatalog = {
      ...catalog,
      families: {
        ...families,
        frost: {
          ...families.frost!,
          bonuses: [
            {
              pieces: 1,
              mechanics: [
                {
                  kind: "momentum",
                  perStackPct: 2,
                  maxStacks: 5,
                  durationMs: 6000,
                },
              ],
            },
          ],
        },
      },
    };
    const totals = setTotals(stacking, [
      resolveItem(stacking, item(1, ["frost_a"]))!,
      resolveItem(stacking, item(2, ["frost_a"]))!,
    ]);
    // One row per set, never one per piece.
    expect(totals.mechanics).toHaveLength(1);
    expect(totals.mechanics[0]).toMatchObject({ source: "set:frost" });
  });
});

describe("set text", () => {
  it("prints progress against the top threshold", () => {
    const r = resolveItem(catalog, item(1, ["frost_a"]))!;
    const progress = setTotals(catalog, [r]).progress[0]!;
    expect(setProgressLabel(progress)).toBe("Frostbound 1/3");
  });

  it("lists the focused item's own family first", () => {
    const north = resolveItem(catalog, item(1, [], "north_plate"))!;
    const frost = resolveItem(catalog, item(2, ["frost_a"]))!;
    const lines = setProgressLines(catalog, [north, frost], frost);
    expect(lines[0]).toContain("Frostbound 1/3");
    expect(lines[1]).toContain("Wall of the North 1/1");
  });
});
