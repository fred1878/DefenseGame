import { describe, expect, it } from "vitest";
import { defenseFieldTiles } from "../config/defense";
import { createNewSave } from "../core/save/GameState";
import type { SaveGame } from "../core/save/saveTypes";
import type { PlacedStructure } from "./structureTypes";
import { rockReservedTiles, tileKey } from "./placement";
import {
  baseRules,
  isFortifyOpen,
  moveStructure,
  nextStructureUid,
  placeStructure,
  rebuildStructure,
  repairAllCost,
  repairAllFullCost,
  repairAllStructures,
  repairStructure,
  sellStructure,
  structureRebuildCost,
  structureRepairCost,
  structureBuildCost,
  structureInvestedGold,
  structureSellRefund,
  structureSlotsLeft,
  structureUpgradeQuote,
  upgradeStructure,
  yardLevel,
  yardLevelForTier,
} from "./structureEconomy";
import { getStructuresConfig } from "./structuresConfig";
import { useStructuresFixture } from "../test/structuresFixture";

const cfg = () => getStructuresConfig();

function saveWith(yard: number, gold = 500): SaveGame {
  const save = createNewSave();
  return { ...save, gold, buildings: { ...save.buildings, yard } };
}

/** Free build-band tiles on a row (rocks excluded). */
function freeTiles(row: number, count: number): number[] {
  const reserved = rockReservedTiles();
  const out: number[] = [];
  for (let x = 0; x < defenseFieldTiles().cols && out.length < count; x++) {
    if (!reserved.has(tileKey(x, row))) out.push(x);
  }
  return out;
}

useStructuresFixture();

describe("structureEconomy", () => {
  it("needs the Yard before anything can be built", () => {
    const save = saveWith(0);
    expect(yardLevel(save)).toBe(0);
    expect(isFortifyOpen(save)).toBe(false);
    const r = placeStructure(cfg(), save, "palisade", 0, 6);
    expect(r.ok).toBe(false);
    expect(r.save).toBe(save);
  });

  it("charges the discounted Yard price when yard_discount is owned", () => {
    const save = {
      ...saveWith(1, 100),
      permanents: ["yard_discount"],
    };
    const x = freeTiles(6, 1)[0]!;
    const list = structureBuildCost(cfg(), "palisade");
    const cost = structureBuildCost(cfg(), "palisade", save);
    expect(cost).toBe(Math.round(list * 0.8));
    const r = placeStructure(cfg(), save, "palisade", x, 6);
    expect(r.ok).toBe(true);
    expect(r.save.gold).toBe(100 - cost);
  });

  it("builds a palisade for its price and records full hp", () => {
    const save = saveWith(1, 100);
    const x = freeTiles(6, 1)[0]!;
    const r = placeStructure(cfg(), save, "palisade", x, 6);
    expect(r.ok).toBe(true);
    const cost = structureBuildCost(cfg(), "palisade");
    expect(r.save.gold).toBe(100 - cost);
    const placed = r.save.defense.structures[0]!;
    expect(placed).toMatchObject({
      typeId: "palisade",
      tileX: x,
      tileY: 6,
      level: 1,
      hp: cfg().types.palisade.levels[0]!.hp,
    });
    expect(placed.uid).toBe("s1");
    // The input save is never mutated.
    expect(save.defense.structures).toHaveLength(0);
    expect(save.gold).toBe(100);
  });

  it("refuses without enough gold, off the band and on top of another structure", () => {
    const x = freeTiles(6, 1)[0]!;
    const broke = placeStructure(cfg(), saveWith(1, 1), "palisade", x, 6);
    expect(broke.ok).toBe(false);
    expect(broke.message).toMatch(/Need/);
    const off = placeStructure(cfg(), saveWith(1), "palisade", x, 0);
    expect(off.ok).toBe(false);
    const first = placeStructure(cfg(), saveWith(1), "palisade", x, 6);
    const again = placeStructure(cfg(), first.save, "palisade", x, 6);
    expect(again.ok).toBe(false);
    expect(again.save.gold).toBe(first.save.gold);
  });

  it("the infinite-gold debug policy places for free and keeps the balance", () => {
    const x = freeTiles(6, 1)[0]!;
    const r = placeStructure(cfg(), saveWith(1, 0), "palisade", x, 6, {
      infiniteGold: true,
    });
    expect(r.ok).toBe(true);
    expect(r.save.gold).toBe(0);
  });

  it("sell refunds refundPct of the invested gold; ruins refund nothing", () => {
    const x = freeTiles(6, 1)[0]!;
    const built = placeStructure(cfg(), saveWith(1, 100), "palisade", x, 6);
    const uid = built.save.defense.structures[0]!.uid;
    const sold = sellStructure(cfg(), built.save, uid);
    expect(sold.ok).toBe(true);
    const cost = structureBuildCost(cfg(), "palisade");
    expect(sold.save.gold).toBe(
      built.save.gold + Math.floor((cost * cfg().refundPct) / 100),
    );
    expect(sold.save.defense.structures).toHaveLength(0);
    expect(
      structureSellRefund(cfg(), {
        typeId: "palisade",
        level: 1,
        hp: 0,
        ruined: true,
      }),
    ).toBe(0);
    expect(sellStructure(cfg(), built.save, "nope").ok).toBe(false);
  });

  it("invested gold adds the upgrade increments", () => {
    const l = cfg().types.palisade.levels;
    expect(structureInvestedGold(cfg(), { typeId: "palisade", level: 1 })).toBe(
      l[0]!.cost,
    );
    expect(
      structureInvestedGold(cfg(), { typeId: "palisade", level: l.length }),
    ).toBe(l.reduce((sum, row) => sum + row.cost, 0));
  });

  it("moving is free, keeps hp, and re-validates the target", () => {
    const [a, b, c] = freeTiles(6, 3) as [number, number, number];
    let save = placeStructure(cfg(), saveWith(1), "palisade", a, 6).save;
    save = placeStructure(cfg(), save, "palisade", b, 6).save;
    const first = save.defense.structures[0]!;
    const damaged: SaveGame = {
      ...save,
      defense: {
        ...save.defense,
        structures: save.defense.structures.map((s) =>
          s.uid === first.uid ? { ...s, hp: 40 } : s,
        ),
      },
    };
    const onto = moveStructure(cfg(), damaged, first.uid, b, 6);
    expect(onto.ok).toBe(false);
    const moved = moveStructure(cfg(), damaged, first.uid, c, 6);
    expect(moved.ok).toBe(true);
    expect(moved.save.gold).toBe(damaged.gold);
    expect(
      moved.save.defense.structures.find((s) => s.uid === first.uid),
    ).toMatchObject({ tileX: c, tileY: 6, hp: 40 });
    // Moving onto its own tile is legal (a no-op).
    expect(moveStructure(cfg(), damaged, first.uid, a, 6).ok).toBe(true);
  });

  it("caps the layout by Yard level", () => {
    let save = saveWith(1, 10_000);
    const cap = cfg().maxStructuresByYardLevel[0]!;
    const reserved = rockReservedTiles();
    let placed = 0;
    for (let y = 2; y <= 17 && placed < cap + 2; y++) {
      for (let x = 0; x < defenseFieldTiles().cols && placed < cap + 2; x++) {
        if (reserved.has(tileKey(x, y))) continue;
        const r = placeStructure(cfg(), save, "palisade", x, y);
        if (r.ok) {
          save = r.save;
          placed += 1;
        }
      }
    }
    expect(save.defense.structures).toHaveLength(cap);
    expect(structureSlotsLeft(cfg(), save)).toBe(0);
    const higher = structureSlotsLeft(cfg(), {
      ...save,
      buildings: { ...save.buildings, yard: 2 },
    });
    expect(higher).toBe(cfg().maxStructuresByYardLevel[1]! - cap);
    expect(baseRules(save).sandbox).toBe(false);
  });

  it("allocates unique uids even after deletions", () => {
    expect(nextStructureUid([])).toBe("s1");
    expect(nextStructureUid([{ uid: "s1" }, { uid: "s7" }, { uid: "x" }])).toBe(
      "s8",
    );
  });

  describe("repair and rebuild", () => {
    const palisade = (
      extra: Partial<PlacedStructure> = {},
    ): PlacedStructure => ({
      uid: "s1",
      typeId: "palisade",
      tileX: 0,
      tileY: 6,
      level: 1,
      hp: 120,
      ...extra,
    });
    const withLayout = (
      structures: PlacedStructure[],
      gold = 500,
    ): SaveGame => {
      const s = saveWith(1, gold);
      return { ...s, defense: { ...s.defense, structures } };
    };

    it("scales hp repair with upgrade investment", () => {
      const l2 = {
        uid: "w1",
        typeId: "wall" as const,
        tileX: 0,
        tileY: 6,
        level: 2,
        hp: 180,
      };
      const invested = structureInvestedGold(cfg(), l2);
      expect(invested).toBeGreaterThan(
        structureInvestedGold(cfg(), { typeId: "wall", level: 1 }),
      );
      const cost = structureRepairCost(cfg(), l2);
      expect(cost).toBe(
        Math.ceil(((360 - 180) / 360) * ((invested * cfg().repairHpPct) / 100)),
      );
    });

    it("prices hp repair by missing hp share of invested gold and charges by the missing share", () => {
      expect(structureRepairCost(cfg(), palisade())).toBe(0);
      const hurt = palisade({ hp: 60 });
      const invested = structureInvestedGold(cfg(), hurt);
      expect(structureRepairCost(cfg(), hurt)).toBe(
        Math.ceil(((120 - 60) / 120) * ((invested * cfg().repairHpPct) / 100)),
      );
      const spike: PlacedStructure = {
        uid: "t",
        typeId: "spike_trap",
        tileX: 1,
        tileY: 6,
        level: 1,
        hp: 0,
        charges: 6, // half of 12
      };
      const built = structureInvestedGold(cfg(), spike);
      expect(structureRepairCost(cfg(), spike)).toBe(
        Math.ceil((built * cfg().repairChargePct) / 100 / 2),
      );
    });

    it("ruins are not repaired, they are rebuilt", () => {
      const ruin = palisade({ hp: 0, ruined: true });
      expect(structureRepairCost(cfg(), ruin)).toBe(0);
      expect(structureRebuildCost(cfg(), ruin)).toBe(
        Math.ceil(
          (structureInvestedGold(cfg(), ruin) * cfg().ruinRebuildPct) / 100,
        ),
      );
    });

    it("repair all pays once for every structure, repairs it and rebuilds the ruin", () => {
      const save = withLayout([
        palisade({ uid: "a", hp: 60 }),
        palisade({ uid: "b", tileX: 1, hp: 100 }),
        palisade({ uid: "c", tileX: 2, hp: 0, ruined: true }),
      ]);
      const cost = repairAllFullCost(cfg(), save.defense.structures);
      expect(cost).toBeGreaterThan(
        repairAllCost(cfg(), save.defense.structures),
      );
      const r = repairAllStructures(cfg(), save);
      expect(r.ok).toBe(true);
      expect(r.save.gold).toBe(500 - cost);
      expect(r.save.defense.structures.map((s) => s.hp)).toEqual([
        120, 120, 120,
      ]);
      expect(r.save.defense.structures[2]?.ruined).toBeUndefined();
    });

    it("repairs one structure only, priced like its share of Repair all", () => {
      const save = withLayout([
        palisade({ uid: "a", hp: 60 }),
        palisade({ uid: "b", tileX: 1, hp: 90 }),
        palisade({ uid: "c", tileX: 2, hp: 0, ruined: true }),
      ]);
      const cost = structureRepairCost(cfg(), save.defense.structures[0]!);
      const r = repairStructure(cfg(), save, "a");
      expect(r.ok).toBe(true);
      expect(r.save.gold).toBe(500 - cost);
      expect(r.save.defense.structures.map((s) => s.hp)).toEqual([120, 90, 0]);
      expect(r.message).toMatch(/repaired for/);
      // Nothing else charges: the others are untouched, a repair has a price.
      expect(repairAllCost(cfg(), r.save.defense.structures)).toBe(
        repairAllCost(cfg(), save.defense.structures) - cost,
      );
    });

    it("applies a repair discount percent to costs and payments", () => {
      const save = withLayout([palisade({ uid: "a", hp: 60 })]);
      const full = repairAllFullCost(cfg(), save.defense.structures);
      const discounted = repairAllFullCost(cfg(), save.defense.structures, 25);
      expect(discounted).toBe(Math.ceil((full * 75) / 100));
      expect(structureRepairCost(cfg(), save.defense.structures[0]!, 25)).toBe(
        discounted,
      );

      const all = repairAllStructures(cfg(), save, undefined, 25);
      expect(all.ok).toBe(true);
      expect(all.save.gold).toBe(500 - discounted);

      const one = repairStructure(cfg(), save, "a", undefined, 25);
      expect(one.ok).toBe(true);
      expect(one.save.gold).toBe(500 - discounted);
    });

    it("applies the resin trap charge discount to trap charge refills", () => {
      const spike: PlacedStructure = {
        uid: "t",
        typeId: "spike_trap",
        tileX: 1,
        tileY: 6,
        level: 2,
        hp: 0,
        charges: 0,
      };
      const save = withLayout([spike]);
      const full = repairAllFullCost(cfg(), save.defense.structures);
      const cut = repairAllFullCost(cfg(), save.defense.structures, 0, 25);
      expect(cut).toBeLessThan(full);
      expect(structureRepairCost(cfg(), spike, 0, 25)).toBe(cut);
      const resin = { ...save, caps: { trapChargeDiscount: true } };
      const all = repairAllStructures(cfg(), resin);
      expect(all.ok).toBe(true);
      expect(all.save.gold).toBe(500 - cut);
      const one = repairStructure(cfg(), resin, "t");
      expect(one.ok).toBe(true);
      expect(one.save.gold).toBe(500 - cut);
    });

    it("applies the resin discount to a consumed keg's rebuy, not a wall ruin", () => {
      const keg: PlacedStructure = {
        uid: "k",
        typeId: "powder_keg",
        tileX: 1,
        tileY: 6,
        level: 2,
        hp: 0,
        ruined: true,
      };
      const wallRuin = palisade({ uid: "w", tileX: 2, hp: 0, ruined: true });
      const save = withLayout([keg, wallRuin]);
      const fullKeg = structureRebuildCost(cfg(), keg);
      const cutKeg = structureRebuildCost(cfg(), keg, 25);
      expect(cutKeg).toBeLessThan(fullKeg);
      expect(structureRebuildCost(cfg(), wallRuin, 25)).toBe(
        structureRebuildCost(cfg(), wallRuin),
      );
      const full = repairAllFullCost(cfg(), save.defense.structures);
      const cut = repairAllFullCost(cfg(), save.defense.structures, 0, 25);
      expect(cut).toBe(full - fullKeg + cutKeg);
      const resin = { ...save, caps: { trapChargeDiscount: true } };
      const all = repairAllStructures(cfg(), resin);
      expect(all.ok).toBe(true);
      expect(all.save.gold).toBe(500 - cut);
      const one = rebuildStructure(cfg(), resin, "k");
      expect(one.ok).toBe(true);
      expect(one.save.gold).toBe(500 - cutKeg);
    });

    it("refuses to repair a ruin, a missing uid, or an undamaged structure", () => {
      const save = withLayout([palisade({ hp: 0, ruined: true })]);
      expect(repairStructure(cfg(), save, "s1").message).toBe(
        "Rebuild it instead",
      );
      expect(repairStructure(cfg(), save, "nope").message).toBe(
        "Nothing there",
      );
      const fine = withLayout([palisade()]);
      expect(repairStructure(cfg(), fine, "s1").message).toBe(
        "Nothing to repair",
      );
    });

    it("refuses to repair one structure when the gold is short", () => {
      const broke = withLayout([palisade({ hp: 60 })], 1);
      const cost = structureRepairCost(cfg(), broke.defense.structures[0]!);
      const r = repairStructure(cfg(), broke, "s1");
      expect(r.ok).toBe(false);
      expect(r.message).toBe(`Need ${cost}g (have 1g)`);
      expect(r.save).toBe(broke);
    });

    it("refuses repair when broke or when nothing is damaged", () => {
      const broke = withLayout([palisade({ hp: 1 })], 2);
      const r = repairAllStructures(cfg(), broke);
      expect(r.ok).toBe(false);
      expect(r.save).toBe(broke);
      const fine = withLayout([palisade()]);
      expect(repairAllStructures(cfg(), fine).ok).toBe(false);
    });

    it("rebuilds a ruin in place at full hp for the rebuild price", () => {
      const save = withLayout([palisade({ hp: 0, ruined: true })]);
      const cost = structureRebuildCost(cfg(), save.defense.structures[0]!);
      const r = rebuildStructure(cfg(), save, "s1");
      expect(r.ok).toBe(true);
      expect(r.save.gold).toBe(500 - cost);
      const s = r.save.defense.structures[0]!;
      expect(s.hp).toBe(120);
      expect(s.ruined).toBeUndefined();
      expect(rebuildStructure(cfg(), r.save, "s1").ok).toBe(false); // no longer a ruin
      expect(
        rebuildStructure(
          cfg(),
          withLayout([palisade({ hp: 0, ruined: true })], 1),
          "s1",
        ).ok,
      ).toBe(false);
    });
  });
});

describe("upgradeStructure", () => {
  function withPalisade(
    yard: number,
    gold: number,
    over: Partial<PlacedStructure> = {},
  ) {
    const l1 = cfg().types.palisade.levels[0]!;
    const save = saveWith(yard, gold);
    return {
      ...save,
      defense: {
        ...save.defense,
        structures: [
          {
            uid: "s1",
            typeId: "palisade",
            tileX: 0,
            tileY: 6,
            level: 1,
            hp: l1.hp,
            ...over,
          },
        ] satisfies PlacedStructure[],
      },
    } as SaveGame;
  }

  it("maps tiers to the Yard level that unlocks them", () => {
    expect(yardLevelForTier(cfg(), 1)).toBe(1);
    expect(yardLevelForTier(cfg(), 2)).toBe(2);
    expect(yardLevelForTier(cfg(), 3)).toBe(3);
    expect(yardLevelForTier(cfg(), 4)).toBeNull();
  });

  it("gates ballista L2 on Yard 3 while the type unlocks at Yard 2", () => {
    const pick = { typeId: "ballista", level: 1, ruined: false } as const;
    const hp = cfg().types.ballista.levels[0]!.hp;
    const saveY2 = {
      ...saveWith(2, 500),
      defense: {
        ...saveWith(2, 500).defense,
        structures: [
          {
            uid: "b1",
            typeId: "ballista",
            tileX: 6,
            tileY: 12,
            level: 1,
            hp,
          },
        ],
      },
    } as SaveGame;
    expect(structureUpgradeQuote(cfg(), saveY2, pick)!.blocked).toBe(
      "Needs Yard L3",
    );
    const saveY3 = {
      ...saveY2,
      buildings: { ...saveY2.buildings, yard: 3 },
    };
    expect(structureUpgradeQuote(cfg(), saveY3, pick)!.blocked).toBeNull();
  });

  it("quotes the next tier and gates it by the Yard level", () => {
    const s = { typeId: "wall", level: 1, ruined: false } as const;
    const saveWall = (yard: number, gold: number): SaveGame =>
      withPalisade(yard, gold, {
        uid: "w1",
        typeId: "wall",
        tileX: 1,
        tileY: 6,
        level: 1,
        hp: cfg().types.wall.levels[0]!.hp,
      } as PlacedStructure);
    const q1 = structureUpgradeQuote(cfg(), saveWall(1, 500), s)!;
    expect(q1).toMatchObject({
      toLevel: 2,
      cost: cfg().types.wall.levels[1]!.cost,
    });
    expect(q1.blocked).toBe("Needs Yard L2");
    expect(
      structureUpgradeQuote(cfg(), saveWall(2, 500), s)!.blocked,
    ).toBeNull();
    expect(
      structureUpgradeQuote(cfg(), saveWall(3, 500), { ...s, level: 2 }),
    ).toBeNull();
    expect(
      structureUpgradeQuote(cfg(), saveWall(3, 500), {
        ...s,
        ruined: true,
      }),
    ).toBeNull();
  });

  it("charges the tier price and keeps the hp fraction", () => {
    const l = cfg().types.wall.levels;
    const save = withPalisade(2, 200, {
      uid: "w1",
      typeId: "wall",
      tileX: 1,
      tileY: 6,
      level: 1,
      hp: l[0]!.hp / 2,
    } as PlacedStructure);
    const r = upgradeStructure(cfg(), save, "w1");
    expect(r.ok).toBe(true);
    expect(r.save.gold).toBe(200 - l[1]!.cost);
    const up = r.save.defense.structures[0]!;
    expect(up.level).toBe(2);
    expect(up.hp).toBe(Math.round(l[1]!.hp / 2));
    // Not a free repair: the damaged fraction carries over.
    expect(up.hp).toBeLessThan(l[1]!.hp);
    // Selling after the upgrade refunds both tiers' gold, scaled by condition.
    expect(structureSellRefund(cfg(), up)).toBe(
      Math.floor(
        ((l[0]!.cost + l[1]!.cost) * cfg().refundPct * (up.hp / l[1]!.hp)) /
          100,
      ),
    );
  });

  it("keeps the charge fraction of a trap", () => {
    const l = cfg().types.spike_trap.levels;
    const save = saveWith(2, 200);
    const withTrap: SaveGame = {
      ...save,
      defense: {
        ...save.defense,
        structures: [
          {
            uid: "s1",
            typeId: "spike_trap",
            tileX: 0,
            tileY: 6,
            level: 1,
            hp: 0,
            charges: l[0]!.charges! / 2,
          },
        ],
      },
    };
    const r = upgradeStructure(cfg(), withTrap, "s1");
    expect(r.ok).toBe(true);
    expect(r.save.defense.structures[0]!.charges).toBe(
      Math.round(l[1]!.charges! / 2),
    );
  });

  it("refuses: Yard too low, no gold, ruin, top tier, unknown uid", () => {
    const wall = (over: Partial<PlacedStructure> = {}) =>
      withPalisade(1, 500, {
        uid: "w1",
        typeId: "wall",
        level: 1,
        hp: cfg().types.wall.levels[0]!.hp,
        ...over,
      });
    expect(upgradeStructure(cfg(), wall(), "w1")).toMatchObject({
      ok: false,
      message: "Needs Yard L2",
    });
    expect(
      upgradeStructure(
        cfg(),
        withPalisade(2, 1, {
          uid: "w1",
          typeId: "wall",
          level: 1,
          hp: cfg().types.wall.levels[0]!.hp,
        }),
        "w1",
      ).message,
    ).toMatch(/Need/);
    expect(
      upgradeStructure(
        cfg(),
        withPalisade(2, 500, {
          uid: "w1",
          typeId: "wall",
          level: 1,
          hp: cfg().types.wall.levels[0]!.hp,
          ruined: true,
        }),
        "w1",
      ).message,
    ).toMatch(/Rebuild/);
    expect(
      upgradeStructure(
        cfg(),
        withPalisade(3, 500, {
          uid: "w1",
          typeId: "wall",
          level: 2,
          hp: cfg().types.wall.levels[1]!.hp,
        }),
        "w1",
      ).message,
    ).toMatch(/top tier/);
    expect(upgradeStructure(cfg(), withPalisade(3, 500), "nope").ok).toBe(
      false,
    );
  });
});

describe("structureEconomy edge cases", () => {
  function saveOf(structures: PlacedStructure[], yard = 3, gold = 900) {
    const save = saveWith(yard, gold);
    return { ...save, defense: { ...save.defense, structures } };
  }
  const wall = (over: Partial<PlacedStructure> = {}): PlacedStructure => ({
    uid: "s1",
    typeId: "palisade",
    tileX: 0,
    tileY: 6,
    level: 1,
    hp: 10,
    ...over,
  });
  const trap = (over: Partial<PlacedStructure> = {}): PlacedStructure => ({
    uid: "t1",
    typeId: "spike_trap",
    tileX: 2,
    tileY: 6,
    level: 1,
    hp: 0,
    ...over,
  });

  it("selling a ruin says Cleared and refunds nothing", () => {
    const r = sellStructure(
      cfg(),
      saveOf([wall({ ruined: true })], 3, 5),
      "s1",
    );
    expect(r).toMatchObject({ ok: true, message: "Cleared" });
    expect(r.save.gold).toBe(5);
  });

  it("unknown uids fail for move and rebuild; standing ones are not ruins", () => {
    const save = saveOf([wall()]);
    expect(moveStructure(cfg(), save, "zz", 3, 6).message).toBe(
      "Nothing there",
    );
    expect(rebuildStructure(cfg(), save, "zz").message).toBe("Nothing there");
    expect(rebuildStructure(cfg(), save, "s1").message).toBe("Not a ruin");
  });

  it("repair-all re-fills charges and rebuilds ruins", () => {
    const l1 = cfg().types.spike_trap.levels[0]!;
    const save = saveOf([
      trap({ charges: 0 }),
      wall({ uid: "r", ruined: true }),
    ]);
    const r = repairAllStructures(cfg(), save);
    expect(r.ok).toBe(true);
    expect(r.save.defense.structures[0]?.charges).toBe(l1.charges);
    expect(r.save.defense.structures[1]?.ruined).toBeUndefined();
    expect(r.save.defense.structures[1]?.hp).toBe(120);
    // a trap never hit has all its charges: nothing to pay
    expect(structureRepairCost(cfg(), trap())).toBe(0);
  });

  it("upgrade quote at the top tier, and an unreachable tier", () => {
    expect(
      structureUpgradeQuote(cfg(), saveOf([]), {
        typeId: "wall",
        level: 2,
      }),
    ).toBeNull();
    const c = { ...cfg(), tierByYardLevel: [1, 1, 1] };
    const q = structureUpgradeQuote(c, saveOf([], 3), {
      typeId: "wall",
      level: 1,
    });
    expect(q?.blocked).toBe("Needs Yard L?");
  });

  it("upgrading a trap that never stored charges grants the new maximum", () => {
    const l = cfg().types.spike_trap.levels;
    const save = saveOf([trap({ charges: undefined, hp: 0 })]);
    const r = upgradeStructure(cfg(), save, "t1");
    expect(r.ok).toBe(true);
    expect(r.save.defense.structures[0]?.charges).toBe(l[1]!.charges);
  });
});

describe("sell + rebuild is never a cheaper repair (review B1)", () => {
  it("holds for every type, level and condition", () => {
    const c = cfg();
    for (const [typeId, def] of Object.entries(c.types)) {
      for (let level = 1; level <= def.levels.length; level++) {
        const st = def.levels[level - 1]!;
        for (const frac of [0, 0.01, 0.25, 0.5, 0.9, 1]) {
          const s: PlacedStructure = {
            uid: "s1",
            typeId: typeId as PlacedStructure["typeId"],
            tileX: 0,
            tileY: 6,
            level,
            hp: def.solid ? Math.max(1, Math.round(st.hp * frac)) : 0,
            ...(st.charges === undefined
              ? {}
              : { charges: Math.round(st.charges * frac) }),
          };
          const resell =
            structureInvestedGold(c, s) - structureSellRefund(c, s);
          expect(structureRepairCost(c, s)).toBeLessThanOrEqual(resell);
        }
      }
    }
  });

  it("a palisade at 1 HP refunds almost nothing", () => {
    const s: PlacedStructure = {
      uid: "s1",
      typeId: "palisade",
      tileX: 0,
      tileY: 6,
      level: 1,
      hp: 1,
    };
    expect(structureSellRefund(cfg(), s)).toBe(0);
    expect(structureRepairCost(cfg(), s)).toBeLessThanOrEqual(
      structureBuildCost(cfg(), "palisade"),
    );
  });

  it("a spent spike trap refunds nothing", () => {
    const s: PlacedStructure = {
      uid: "t1",
      typeId: "spike_trap",
      tileX: 0,
      tileY: 6,
      level: 1,
      hp: 0,
      charges: 0,
    };
    expect(structureSellRefund(cfg(), s)).toBe(0);
  });
});
