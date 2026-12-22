import { describe, expect, it, vi } from "vitest";
import { defenseFieldTiles } from "../config/defense";
import { createNewSave } from "../core/save/GameState";
import type { SaveGame } from "../core/save/saveTypes";
import { FortifyController } from "./fortifyController";
import { rockReservedTiles, tileKey } from "./placement";
import { getStructuresConfig } from "./structuresConfig";
import { useStructuresFixture } from "../test/structuresFixture";

const cfg = () => getStructuresConfig();

function saveWith(yard: number, gold = 500): SaveGame {
  const save = createNewSave();
  return { ...save, gold, buildings: { ...save.buildings, yard } };
}

function freeTiles(row: number, count: number): number[] {
  const reserved = rockReservedTiles();
  const out: number[] = [];
  for (let x = 0; x < defenseFieldTiles().cols && out.length < count; x++) {
    if (!reserved.has(tileKey(x, row))) out.push(x);
  }
  return out;
}

useStructuresFixture();

describe("FortifyController", () => {
  it("lists only the types the Yard level unlocks", () => {
    const l1 = new FortifyController(cfg(), saveWith(1), () => {});
    const l3 = new FortifyController(cfg(), saveWith(3), () => {});
    expect(l1.paletteTypes()).toContain("palisade");
    expect(l1.paletteTypes().length).toBeLessThan(l3.paletteTypes().length);
  });

  it("arm, place, select, move, sell round trip with a persisted save each step", () => {
    const onChange = vi.fn();
    const c = new FortifyController(cfg(), saveWith(1, 100), onChange);
    const [a, b] = freeTiles(6, 2) as [number, number];

    expect(c.tap(a, 6).kind).toBe("refused"); // nothing armed
    c.armType("palisade");
    const placed = c.tap(a, 6);
    expect(placed.kind).toBe("placed");
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(c.save.defense.structures).toHaveLength(1);
    expect(c.armedType).toBe("palisade"); // stays armed for rapid building

    expect(c.tap(a, 6).kind).toBe("selected"); // tapping a structure selects it
    expect(c.armedType).toBeNull();
    expect(c.selected()?.tileX).toBe(a);

    expect(c.beginDragMove(c.selected()!.uid)).toBe(true);
    expect(c.dropDragged(b, 6).kind).toBe("moved");
    expect(c.selected()?.tileX).toBe(b);
    expect(c.movingUid).toBeNull();

    const goldBefore = c.save.gold;
    const sold = c.sellSelected();
    expect(sold.kind).toBe("deselected");
    expect(c.save.gold).toBeGreaterThan(goldBefore);
    expect(c.save.defense.structures).toHaveLength(0);
    expect(onChange).toHaveBeenCalledTimes(3);
  });

  it("a refused tap changes nothing and does not persist", () => {
    const onChange = vi.fn();
    const c = new FortifyController(cfg(), saveWith(1, 1), onChange);
    c.armType("palisade");
    const [a] = freeTiles(6, 1) as [number];
    const r = c.tap(a, 6);
    expect(r.kind).toBe("refused");
    expect(onChange).not.toHaveBeenCalled();
    expect(c.placementProblem(a, 0)).toBe("outOfBand");
  });

  it("a drag dropped on an occupied tile is refused and changes nothing", () => {
    const onChange = vi.fn();
    const c = new FortifyController(cfg(), saveWith(1, 500), onChange);
    const [a, b] = freeTiles(6, 2) as [number, number];
    c.armType("palisade");
    c.tap(a, 6);
    c.tap(b, 6);
    const uid = c.structureAt(a, 6)!.uid;
    c.select(uid);
    expect(c.beginDragMove(uid)).toBe(true);
    expect(c.dropDragged(b, 6).kind).toBe("refused");
    expect(c.movingUid).toBeNull();
    expect(c.structureAt(a, 6)?.uid).toBe(uid); // stayed on its own tile
    expect(onChange).toHaveBeenCalledTimes(2); // the two placements only
  });

  it("classifies tiles for the overlay", () => {
    const c = new FortifyController(cfg(), saveWith(1), () => {});
    const [a] = freeTiles(6, 1) as [number];
    expect(c.tileState(a, 6)).toBe("free");
    expect(c.tileState(a, 0)).toBe("blocked");
    const hero = cfg().heroClearingColMin;
    expect(c.tileState(hero, cfg().heroClearingRowMin)).toBe("blocked");
    c.armType("palisade");
    c.tap(a, 6);
    expect(c.tileState(a, 6)).toBe("occupied");
  });

  it("reports capacity and the sell refund", () => {
    const c = new FortifyController(cfg(), saveWith(1), () => {});
    expect(c.capacity()).toEqual({
      used: 0,
      cap: cfg().maxStructuresByYardLevel[0],
    });
    const [a] = freeTiles(6, 1) as [number];
    c.armType("palisade");
    c.tap(a, 6);
    expect(c.capacity().used).toBe(1);
    c.select(c.structureAt(a, 6)!.uid);
    expect(c.sellRefund()).toBe(
      Math.floor(
        ((c.armedCost() || cfg().types.palisade.levels[0]!.cost) *
          cfg().refundPct) /
          100,
      ),
    );
  });

  it("repairs all structures and rebuilds every ruin, saving once", () => {
    const onChange = vi.fn();
    const base = saveWith(1, 300);
    const [a, b] = freeTiles(6, 2) as [number, number];
    const save: SaveGame = {
      ...base,
      defense: {
        ...base.defense,
        structures: [
          {
            uid: "s1",
            typeId: "palisade",
            tileX: a,
            tileY: 6,
            level: 1,
            hp: 50,
          },
          {
            uid: "s2",
            typeId: "palisade",
            tileX: b,
            tileY: 6,
            level: 1,
            hp: 0,
            ruined: true,
          },
        ],
      },
    };
    const c = new FortifyController(cfg(), save, onChange);
    expect(c.repairCost()).toBeGreaterThan(0);
    expect(c.rebuildCost()).toBeNull(); // nothing selected
    expect(c.repairAll().kind).toBe("deselected");
    expect(c.save.defense.structures.map((s) => s.hp)).toEqual([120, 120]);
    expect(c.save.defense.structures[1]?.ruined).toBeUndefined();
    expect(c.repairCost()).toBe(0);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("repairs only the selected structure, for its own price", () => {
    const onChange = vi.fn();
    const base = saveWith(1, 300);
    const [a, b] = freeTiles(6, 2) as [number, number];
    const save: SaveGame = {
      ...base,
      defense: {
        ...base.defense,
        structures: [
          {
            uid: "s1",
            typeId: "palisade",
            tileX: a,
            tileY: 6,
            level: 1,
            hp: 40,
          },
          {
            uid: "s2",
            typeId: "palisade",
            tileX: b,
            tileY: 6,
            level: 1,
            hp: 90,
          },
        ],
      },
    };
    const c = new FortifyController(cfg(), save, onChange);
    expect(c.selectedRepairCost()).toBe(0); // nothing selected
    expect(c.repairSelected().message).toBe("Select a structure");
    c.tap(a, 6);
    const cost = c.selectedRepairCost();
    expect(cost).toBeGreaterThan(0);
    const gold = c.save.gold;
    expect(c.repairSelected()).toMatchObject({ kind: "selected", uid: "s1" });
    expect(c.save.gold).toBe(gold - cost);
    expect(c.save.defense.structures.map((s) => s.hp)).toEqual([120, 90]);
    expect(c.selectedRepairCost()).toBe(0);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("upgrades the selected structure only when the Yard allows the tier", () => {
    const onChange = vi.fn();
    const base = saveWith(1, 300);
    const x = freeTiles(6, 1)[0]!;
    const save: SaveGame = {
      ...base,
      defense: {
        ...base.defense,
        structures: [
          {
            uid: "s1",
            typeId: "palisade",
            tileX: x,
            tileY: 6,
            level: 1,
            hp: 120,
          },
        ],
      },
    };
    const c = new FortifyController(cfg(), save, onChange);
    expect(c.upgradeQuote()).toBeNull(); // nothing selected
    expect(c.upgradeSelected().kind).toBe("refused");
    c.tap(x, 6);
    expect(c.upgradeQuote()?.blocked).toBe("Needs Yard L2");
    expect(c.upgradeSelected()).toMatchObject({
      kind: "refused",
      message: "Needs Yard L2",
    });
    expect(onChange).not.toHaveBeenCalled();
    c.replaceSave({ ...c.save, buildings: { ...c.save.buildings, yard: 2 } });
    expect(c.upgradeQuote()?.blocked).toBeNull();
    expect(c.upgradeSelected().kind).toBe("selected");
    expect(c.save.defense.structures[0]?.level).toBe(2);
    // A two-rung ladder is done at L2.
    expect(c.upgradeQuote()).toBeNull();
    expect(c.upgradeSelected()).toMatchObject({
      kind: "refused",
      message: "Already at the top tier",
    });
  });

  it("spends stone, mortar and resin to raise caps and set the trap discount", () => {
    const onChange = vi.fn();
    const save: SaveGame = {
      ...saveWith(1),
      materials: { stone: 1, mortar: 1, resin: 1 },
    };
    const c = new FortifyController(cfg(), save, onChange);
    const baseCap = cfg().maxStructuresByYardLevel[0]!;
    const baseBand = cfg().buildRowMax;
    expect(c.raiseStoneCap()).toMatchObject({ kind: "capRaised" });
    expect(c.save.materials?.stone).toBe(0);
    expect(c.capacity().cap).toBe(baseCap + 1);
    expect(c.raiseMortarCap()).toMatchObject({ kind: "capRaised" });
    expect(c.save.materials?.mortar).toBe(0);
    expect(c.band().rowMax).toBe(baseBand + 1);
    expect(c.spendResin()).toMatchObject({
      kind: "discountSet",
      message: "Trap charge discount active",
    });
    expect(c.save.materials?.resin).toBe(0);
    expect(c.save.caps?.trapChargeDiscount).toBe(true);
    expect(onChange).toHaveBeenCalledTimes(3);
    expect(c.raiseStoneCap()).toMatchObject({
      kind: "refused",
      message: "Need 1 stone (have 0)",
    });
    expect(c.raiseMortarCap()).toMatchObject({
      kind: "refused",
      message: "Need 1 mortar (have 0)",
    });
    expect(c.spendResin()).toMatchObject({
      kind: "refused",
      message: "Need 1 resin (have 0)",
    });
    expect(onChange).toHaveBeenCalledTimes(3);
  });

  it("applies the wall repair night buff discount to repair costs", () => {
    const base = saveWith(1, 300);
    const [a] = freeTiles(6, 1) as [number];
    const save: SaveGame = {
      ...base,
      nightBuffs: [{ buffId: "wall_repair_boost", nightsLeft: 1 }],
      defense: {
        ...base.defense,
        structures: [
          {
            uid: "s1",
            typeId: "palisade",
            tileX: a,
            tileY: 6,
            level: 1,
            hp: 40,
          },
        ],
      },
    };
    const { nightBuffs: _buffs, ...plainSave } = save;
    const plain = new FortifyController(cfg(), plainSave, () => {});
    const discounted = new FortifyController(cfg(), save, () => {});
    const plainCost = plain.repairCost();
    const expected = Math.ceil((plainCost * 75) / 100);
    expect(discounted.repairCost()).toBe(expected);

    discounted.select("s1");
    expect(discounted.selectedRepairCost()).toBe(expected);
    const gold = discounted.save.gold;
    expect(discounted.repairSelected().kind).toBe("selected");
    expect(discounted.save.gold).toBe(gold - expected);

    const all = new FortifyController(cfg(), save, () => {});
    expect(all.repairAll().kind).toBe("deselected");
    expect(all.save.gold).toBe(300 - expected);
  });

  it("applies the resin trap charge discount to trap repair costs", () => {
    const base = saveWith(1, 300);
    const [a] = freeTiles(6, 1) as [number];
    const trap: SaveGame["defense"]["structures"][number] = {
      uid: "t1",
      typeId: "spike_trap",
      tileX: a,
      tileY: 6,
      level: 2,
      hp: 0,
      charges: 0,
    };
    const defense = { ...base.defense, structures: [trap] };
    const plain = new FortifyController(cfg(), { ...base, defense }, () => {});
    const discounted = new FortifyController(
      cfg(),
      { ...base, defense, caps: { trapChargeDiscount: true } },
      () => {},
    );
    const plainCost = plain.repairCost();
    const cutCost = discounted.repairCost();
    expect(plainCost).toBeGreaterThan(0);
    expect(cutCost).toBeLessThan(plainCost);
    discounted.select("t1");
    expect(discounted.selectedRepairCost()).toBe(cutCost);
    const gold = discounted.save.gold;
    expect(discounted.repairSelected().kind).toBe("selected");
    expect(discounted.save.gold).toBe(gold - cutCost);
    const all = new FortifyController(
      cfg(),
      { ...base, defense, caps: { trapChargeDiscount: true } },
      () => {},
    );
    expect(all.repairAll().kind).toBe("deselected");
    expect(all.save.gold).toBe(300 - cutCost);

    const kegDefense = {
      ...base.defense,
      structures: [
        {
          uid: "k1",
          typeId: "powder_keg" as const,
          tileX: a,
          tileY: 6,
          level: 1,
          hp: 0,
          ruined: true,
        },
      ],
    };
    const plainKeg = new FortifyController(
      cfg(),
      { ...base, defense: kegDefense },
      () => {},
    );
    plainKeg.select("k1");
    const resinKeg = new FortifyController(
      cfg(),
      { ...base, defense: kegDefense, caps: { trapChargeDiscount: true } },
      () => {},
    );
    resinKeg.select("k1");
    const fullKeg = plainKeg.rebuildCost()!;
    const cutKeg = resinKeg.rebuildCost()!;
    expect(cutKeg).toBeLessThan(fullKeg);
    const kegGold = resinKeg.save.gold;
    expect(resinKeg.rebuildSelected().kind).toBe("selected");
    expect(resinKeg.save.gold).toBe(kegGold - cutKeg);
  });
});

describe("FortifyController refusals and idle getters", () => {
  const ctl = (yard = 3, gold = 900) =>
    new FortifyController(cfg(), saveWith(yard, gold), () => {});

  it("nothing armed or selected: costs are zero and actions refuse", () => {
    const c = ctl();
    expect(c.placementProblem(0, 6)).toBeNull();
    expect(c.armedCost()).toBe(0);
    expect(c.sellRefund()).toBe(0);
    expect(c.rebuildCost()).toBeNull();
    expect(c.upgradeQuote()).toBeNull();
    expect(c.repairCost()).toBe(0);
    expect(c.beginDragMove("s1")).toBe(false);
    expect(c.upgradeSelected().kind).toBe("refused");
    expect(c.rebuildSelected().message).toBe("Select a ruin");
    expect(c.sellSelected().message).toBe("Select a structure");
    expect(c.repairAll()).toMatchObject({
      kind: "refused",
      message: "Nothing to repair",
    });
    expect(c.tap(0, 6).message).toBe("Pick a structure below");
  });

  it("armed: reports price and placement problems; a refused place keeps its message", () => {
    const poor = ctl(3, 1);
    poor.armType("ballista");
    expect(poor.armedCost()).toBeGreaterThan(1);
    expect(poor.placementProblem(0, 0)).not.toBeNull();
    const x = freeTiles(6, 1)[0]!;
    expect(poor.tap(x, 6)).toMatchObject({ kind: "refused" });
  });

  it("selected ruin: rebuild, refused upgrade and sell for nothing", () => {
    const x = freeTiles(6, 1)[0]!;
    const save = saveWith(3, 3);
    const c = new FortifyController(
      cfg(),
      {
        ...save,
        defense: {
          ...save.defense,
          structures: [
            {
              uid: "s1",
              typeId: "palisade",
              tileX: x,
              tileY: 6,
              level: 1,
              hp: 0,
              ruined: true,
            },
          ],
        },
      },
      () => {},
    );
    c.select("s1");
    expect(c.rebuildCost()).toBeGreaterThan(0);
    expect(c.beginDragMove("s1")).toBe(false); // a ruin cannot be moved
    expect(c.upgradeSelected().kind).toBe("refused");
    expect(c.rebuildSelected().kind).toBe("refused"); // 3g is not enough
    expect(c.sellSelected().message).toBe("Cleared");
    // tapping empty ground with a selection just deselects
    c.select(null);
    c.select("zz");
    expect(c.tap(x, 6)).toMatchObject({ kind: "deselected" });
  });

  it("placementMap follows the armed type, and a moving structure ignores its own tiles", () => {
    const c = new FortifyController(cfg(), saveWith(1, 100), () => {});
    const cols = defenseFieldTiles().cols;
    expect(c.placementMap()).toBeNull();
    const [a, b] = freeTiles(6, 2) as [number, number];
    c.armType("palisade");
    c.tap(a, 6);
    const map = c.placementMap()!;
    expect(map[6 * cols + a]).toBe("overlap");
    expect(map[6 * cols + b]).toBeNull();
    expect(c.terrainMap()[6 * cols + a]).toBeNull();
    c.armType(null);
    c.tap(a, 6);
    expect(c.beginDragMove(c.selected()!.uid)).toBe(true);
    expect(c.placementMap()![6 * cols + a]).toBeNull(); // its own tile is free to it
    expect(c.placementProblem(b, 6)).toBeNull();
    expect(c.placingSize()).toEqual({ w: 1, h: 1 });
  });
});
