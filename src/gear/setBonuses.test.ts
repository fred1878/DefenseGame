import { describe, expect, it } from "vitest";
import { gearFixture } from "../test/gearFixture";
import type {
  AffixDef,
  FamilyDef,
  GearCatalog,
  ItemInstance,
  SetBonus,
  SetDef,
  SubtypeSetDef,
  UniqueDef,
} from "./gearTypes";
import { resolveItem, sumItemStats } from "./itemStats";
import { setProgressDetails, setProgressLabel, setTotals } from "./setBonuses";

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
  maxItemLevel: 6,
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

const item = (
  uid: number,
  ids: string[],
  uniqueId?: string,
  baseId = "blade",
): ItemInstance => ({
  uid,
  baseId,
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
    expect(totals.progress[0]!.bonuses.map((b) => b.pieces)).toEqual([2, 3]);
  });

  it("grants the three-piece mechanic across items", () => {
    const items = [
      resolveItem(catalog, item(1, ["frost_a", "frost_b"]))!,
      resolveItem(catalog, item(2, ["frost_a"]))!,
    ];
    const totals = setTotals(catalog, items);
    expect(totals.progress[0]!.pieces).toBe(3);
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

describe("set bans", () => {
  // Two frost affixes that are not armour, so Hollow's ban has no affix to
  // reroll and the set row is the only thing the trait can reach.
  const withSapping: GearCatalog = {
    ...catalog,
    affixes: {
      ...catalog.affixes,
      frost_c: { ...frostAffix("frost_c"), effect: { stat: "maxHp" } },
      frost_d: { ...frostAffix("frost_d"), effect: { stat: "maxHp" } },
    },
    traits: {
      sapping: {
        id: "sapping",
        label: "Sapping",
        weight: 10,
        minRarity: "magic",
        stackable: true,
        learnable: false,
        pricePoints: 0,
        effects: { banStats: ["armour"] },
      },
    },
  };

  it("drops a set row that a piece's trait bans", () => {
    const r = resolveItem(withSapping, {
      ...item(1, ["frost_c", "frost_d"]),
      traits: ["sapping"],
    })!;
    const totals = setTotals(withSapping, [r]);
    expect(totals.progress[0]!.pieces).toBe(2);
    // The 2-piece armour row is gone; the 3-piece mechanic row still stands.
    expect(totals.modifiers).toEqual([]);
    expect(totals.progress[0]!.bonuses.map((b) => b.pieces)).toEqual([3]);
    expect(sumItemStats(withSapping, [r]).flat.armour).toBe(0);
  });

  it("keeps a set row no piece bans", () => {
    const plain = resolveItem(withSapping, item(2, ["frost_c", "frost_d"]))!;
    expect(setTotals(withSapping, [plain]).modifiers).toEqual([
      { stat: "armour", value: 5 },
    ]);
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

const subtypeSets: Record<string, SubtypeSetDef> = {
  bladed: {
    id: "bladed",
    label: "Blade",
    // The fixture's sword subtype keeps its default `sword` family.
    match: { family: "sword" },
    bonuses: [
      {
        pieces: 2,
        label: "+4 armour",
        modifiers: [{ stat: "armour", value: 4 }],
      },
      {
        pieces: 3,
        label: "attack speed per kill",
        mechanics: [
          { kind: "momentum", perStackPct: 3, maxStacks: 5, durationMs: 6000 },
        ],
      },
    ],
  },
  bows: {
    id: "bows",
    label: "Bow",
    match: { subtypes: ["bow"] },
    bonuses: [
      {
        pieces: 1,
        label: "+2 max HP",
        modifiers: [{ stat: "maxHp", value: 2 }],
      },
    ],
  },
};

const subtypeCatalog: GearCatalog = { ...catalog, subtypeSets };

describe("subtype sets", () => {
  it("counts equipped items by their base subtype", () => {
    const totals = setTotals(subtypeCatalog, [
      resolveItem(subtypeCatalog, item(1, []))!,
      resolveItem(subtypeCatalog, item(2, []))!,
      resolveItem(subtypeCatalog, item(3, [], undefined, "bow"))!,
    ]);
    const blades = totals.progress.find((p) => p.id === "bladed")!;
    expect(blades.kind).toBe("subtype");
    expect(blades.pieces).toBe(2);
    expect(totals.modifiers).toContainEqual({ stat: "armour", value: 4 });
    // The one bow also meets its own one-piece threshold.
    expect(totals.progress.find((p) => p.id === "bows")!.pieces).toBe(1);
    expect(totals.modifiers).toContainEqual({ stat: "maxHp", value: 2 });
  });

  it("counts a matching subtype tag", () => {
    const tagged: GearCatalog = {
      ...subtypeCatalog,
      subtypes: {
        ...subtypeCatalog.subtypes,
        sword: { ...subtypeCatalog.subtypes.sword!, tags: ["fast"] },
      },
      subtypeSets: {
        fast: {
          id: "fast",
          label: "Fast",
          match: { tags: ["fast"] },
          bonuses: [
            {
              pieces: 1,
              label: "+1 armour",
              modifiers: [{ stat: "armour", value: 1 }],
            },
          ],
        },
      },
    };
    const totals = setTotals(tagged, [
      resolveItem(tagged, item(1, []))!,
      resolveItem(tagged, item(2, [], undefined, "bow"))!,
    ]);
    expect(totals.progress[0]!.pieces).toBe(1);
    expect(totals.modifiers).toEqual([{ stat: "armour", value: 1 }]);
  });

  it("sources a subtype set's stacking rows under the set", () => {
    const totals = setTotals(subtypeCatalog, [
      resolveItem(subtypeCatalog, item(1, []))!,
      resolveItem(subtypeCatalog, item(2, []))!,
      resolveItem(subtypeCatalog, item(3, []))!,
    ]);
    expect(totals.progress[0]!.pieces).toBe(3);
    expect(totals.mechanics).toEqual([
      {
        kind: "momentum",
        perStackPct: 3,
        maxStacks: 5,
        durationMs: 6000,
        source: "set:bladed",
      },
    ]);
  });

  it("adds subtype-set stats into the summed gear", () => {
    const stats = sumItemStats(subtypeCatalog, [
      resolveItem(subtypeCatalog, item(1, []))!,
      resolveItem(subtypeCatalog, item(2, []))!,
    ]);
    expect(stats.flat.armour).toBeGreaterThanOrEqual(4);
  });

  it("lists only the focused item's own sets", () => {
    const blade = resolveItem(subtypeCatalog, item(1, []))!;
    const bow = resolveItem(subtypeCatalog, item(2, [], undefined, "bow"))!;
    const details = setProgressDetails(subtypeCatalog, [blade, bow], blade);
    expect(details.map((d) => d.label)).toEqual(["Blade 1/3"]);
    expect(details[0]!.bonuses).toEqual([
      { text: "2 pieces · +4 armour", met: false },
      { text: "3 pieces · attack speed per kill", met: false },
    ]);
    expect(details[0]!.complete).toBe(false);
  });

  it("marks the thresholds the equipped pieces have reached", () => {
    const blade = resolveItem(subtypeCatalog, item(1, []))!;
    const details = setProgressDetails(subtypeCatalog, [blade], blade);
    expect(details[0]!.bonuses.map((b) => b.met)).toEqual([false, false]);
    const pair = [blade, resolveItem(subtypeCatalog, item(2, []))!];
    expect(
      setProgressDetails(subtypeCatalog, pair, blade)[0]!.bonuses.map(
        (b) => b.met,
      ),
    ).toEqual([true, false]);
    expect(setProgressDetails(subtypeCatalog, pair, blade)[0]!.complete).toBe(
      false,
    );
  });

  it("counts an item in every subtype set it matches", () => {
    const overlapping: GearCatalog = {
      ...subtypeCatalog,
      subtypeSets: {
        family: {
          id: "family",
          label: "A",
          match: { family: "sword" },
          bonuses: [],
        },
        list: {
          id: "list",
          label: "B",
          match: { subtypes: ["sword"] },
          bonuses: [],
        },
      },
    };
    const totals = setTotals(overlapping, [
      resolveItem(overlapping, item(1, []))!,
    ]);
    expect(totals.progress.map((p) => [p.id, p.pieces])).toEqual([
      ["family", 1],
      ["list", 1],
    ]);
  });

  it("ignores jewellery, which has no subtype", () => {
    const totals = setTotals(subtypeCatalog, [
      resolveItem(subtypeCatalog, item(1, [], undefined, "band"))!,
    ]);
    expect(totals.progress).toEqual([]);
  });
});

describe("set text", () => {
  it("prints progress against the top threshold", () => {
    const r = resolveItem(catalog, item(1, ["frost_a"]))!;
    const progress = setTotals(catalog, [r]).progress[0]!;
    expect(setProgressLabel(progress)).toBe("Frostbound 1/3");
  });

  it("leaves other equipped sets off an item that is not in them", () => {
    const north = resolveItem(catalog, item(1, [], "north_plate"))!;
    const frost = resolveItem(catalog, item(2, ["frost_a"]))!;
    expect(
      setProgressDetails(catalog, [north, frost], frost).map((d) => d.label),
    ).toEqual(["Frostbound 1/3"]);
    expect(
      setProgressDetails(catalog, [north, frost], north).map((d) => d.label),
    ).toEqual(["Wall of the North 1/1"]);
  });

  it("counts pieces no higher than the top threshold", () => {
    const four = [1, 2, 3, 4].map(
      (uid) => resolveItem(subtypeCatalog, item(uid, []))!,
    );
    const details = setProgressDetails(subtypeCatalog, four, four[0]!);
    expect(details[0]!.label).toBe("Blade 3/3");
    expect(details[0]!.complete).toBe(true);
    expect(details[0]!.bonuses.every((b) => b.met)).toBe(true);
  });
});
