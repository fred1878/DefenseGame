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
  repairAllStructures,
  sellStructure,
  structureRebuildCost,
  structureRepairCost,
  structureBuildCost,
  structureInvestedGold,
  structureSellRefund,
  structureSlotsLeft,
  yardLevel,
} from "./structureEconomy";
import { getStructuresConfig } from "./structuresConfig";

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

describe("structureEconomy", () => {
  it("needs the Yard before anything can be built", () => {
    const save = saveWith(0);
    expect(yardLevel(save)).toBe(0);
    expect(isFortifyOpen(save)).toBe(false);
    const r = placeStructure(cfg(), save, "palisade", 0, 6);
    expect(r.ok).toBe(false);
    expect(r.save).toBe(save);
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
    expect(structureInvestedGold(cfg(), { typeId: "palisade", level: 3 })).toBe(
      l[0]!.cost + l[1]!.cost + l[2]!.cost,
    );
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

    it("prices hp repair per missing point and charges by the missing share", () => {
      expect(structureRepairCost(cfg(), palisade())).toBe(0);
      expect(structureRepairCost(cfg(), palisade({ hp: 60 }))).toBe(
        Math.ceil(60 * cfg().repairGoldPerHp),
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

    it("repair all pays once for every standing structure and restores them", () => {
      const save = withLayout([
        palisade({ uid: "a", hp: 60 }),
        palisade({ uid: "b", tileX: 1, hp: 100 }),
        palisade({ uid: "c", tileX: 2, hp: 0, ruined: true }),
      ]);
      const cost = repairAllCost(cfg(), save.defense.structures);
      expect(cost).toBeGreaterThan(0);
      const r = repairAllStructures(cfg(), save);
      expect(r.ok).toBe(true);
      expect(r.save.gold).toBe(500 - cost);
      expect(r.save.defense.structures.map((s) => s.hp)).toEqual([120, 120, 0]);
      expect(r.save.defense.structures[2]?.ruined).toBe(true);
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
