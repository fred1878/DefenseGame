import { describe, expect, it } from "vitest";
import { createNewSave } from "../core/save/GameState";
import type { SaveGame } from "../core/save/saveTypes";
import {
  useStructuresFixture,
  structuresFixture,
} from "../test/structuresFixture";
import {
  breachCostHp,
  createNavBreach,
  enemyWallCycleMs,
  structureBreachCells,
} from "./breach";
import type { ResolvedEnemyCombat } from "../core/enemyTuning";
import { FortifyController } from "./fortifyController";
import { maxTier, structureCap } from "./placement";
import { normalizeSaveDefense } from "./saveDefense";
import { getStructuresConfig, setStructuresConfig } from "./structuresConfig";
import {
  rebuildStructure,
  structureCondition,
  upgradeStructure,
} from "./structureEconomy";
import {
  settleStructuresAtNightEnd,
  structureSummaryText,
  wearForWonNight,
} from "./structureNightEnd";
import { levelStats, type PlacedStructure } from "./structureTypes";

useStructuresFixture();

const cfg = () => getStructuresConfig();

function saveWith(yard: number, gold = 500): SaveGame {
  const save = createNewSave();
  return { ...save, gold, buildings: { ...save.buildings, yard } };
}

const BREACH = {
  defaultDetourCells: 30,
  detourScale: 1,
  referenceHp: 120,
  hysteresis: 0.75,
  committedDiscount: 0.5,
  maxDetourCells: 200,
  structureDmgMul: 2,
  stallBreachMs: 1500,
  sapperTurretPathMarginCells: 4,
};

describe("saveDefense fallbacks", () => {
  it("fills a missing level, missing hp and layout defaults", () => {
    const out = normalizeSaveDefense({
      structures: [
        {
          uid: "a",
          typeId: "palisade",
          tileX: 1,
          tileY: 5,
          hp: "not-a-number",
        },
      ],
      layouts: [
        null,
        { name: "No id", structures: "not-an-array" },
        { id: "", name: "Empty id", structures: [] },
      ],
    });
    expect(out.structures[0]).toMatchObject({
      uid: "a",
      level: 1,
      hp: cfg().types.palisade.levels[0]!.hp,
    });
    expect(out.layouts).toEqual([
      { id: "layout-2", name: "No id", structures: [] },
      { id: "layout-3", name: "Empty id", structures: [] },
    ]);
  });
});

describe("structureEconomy edge branches", () => {
  it("treats a ruined structure as zero condition", () => {
    expect(
      structureCondition(cfg(), {
        typeId: "palisade",
        level: 1,
        hp: 120,
        ruined: true,
      }),
    ).toBe(0);
  });

  it("keeps every other structure unchanged when rebuilding one ruin", () => {
    const base = saveWith(1, 500);
    const structures: PlacedStructure[] = [
      {
        uid: "s1",
        typeId: "palisade",
        tileX: 0,
        tileY: 6,
        level: 1,
        hp: 0,
        ruined: true,
      },
      {
        uid: "s2",
        typeId: "palisade",
        tileX: 1,
        tileY: 6,
        level: 1,
        hp: 90,
      },
    ];
    const save = { ...base, defense: { ...base.defense, structures } };
    const r = rebuildStructure(cfg(), save, "s1");
    expect(r.ok).toBe(true);
    expect(r.save.defense.structures[1]).toBe(structures[1]);
  });

  it("handles zero max HP and undefined level charges during upgrades", () => {
    const base = cfg();
    const custom = {
      ...base,
      types: {
        ...base.types,
        palisade: {
          ...base.types.palisade,
          levels: [
            { hp: 0, cost: 8 },
            { hp: 10, cost: 20 },
          ],
        },
        spike_trap: {
          ...base.types.spike_trap,
          levels: [
            { hp: 0, cost: 10, damage: 20, cooldownMs: 700 },
            {
              hp: 0,
              cost: 15,
              damage: 32,
              cooldownMs: 700,
              charges: 10,
            },
          ],
        },
      },
    };
    const save = saveWith(2, 500);
    const structures: PlacedStructure[] = [
      {
        uid: "s1",
        typeId: "palisade",
        tileX: 0,
        tileY: 6,
        level: 1,
        hp: 0,
      },
      {
        uid: "t1",
        typeId: "spike_trap",
        tileX: 1,
        tileY: 6,
        level: 1,
        hp: 0,
      },
    ];
    const withLayout = {
      ...save,
      defense: { ...save.defense, structures },
    };
    const wall = upgradeStructure(custom, withLayout, "s1");
    expect(wall.ok).toBe(true);
    expect(wall.save.defense.structures[0]?.hp).toBe(10);
    const trap = upgradeStructure(custom, wall.save, "t1");
    expect(trap.ok).toBe(true);
    expect(trap.save.defense.structures[1]?.charges).toBe(10);
  });
});

describe("structureNightEnd fallbacks", () => {
  it("leaves a charge-wearing type alone when it has no charges", () => {
    const custom = structuresFixture({
      types: {
        tar_pit: {
          wonNightChargeWearPct: 25,
          levels: [
            {
              hp: 0,
              cost: 13,
              slowPct: 45,
              slowMs: 1500,
              cooldownMs: 500,
            },
          ],
        },
      },
    });
    const pit: PlacedStructure = {
      uid: "pit",
      typeId: "tar_pit",
      tileX: 4,
      tileY: 6,
      level: 1,
      hp: 0,
      charges: 5,
    };
    expect(wearForWonNight(custom, [pit])).toEqual([pit]);
  });

  it("wears missing charges down from the level maximum", () => {
    const pit: PlacedStructure = {
      uid: "pit",
      typeId: "tar_pit",
      tileX: 4,
      tileY: 6,
      level: 1,
      hp: 0,
    };
    const worn = structuresFixture({
      types: { tar_pit: { wonNightChargeWearPct: 25 } },
    });
    const out = wearForWonNight(worn, [pit]);
    const max = levelStats(worn.types.tar_pit, 1).charges!;
    expect(out[0]?.charges).toBe(max - Math.ceil((max * 25) / 100));
  });

  it("pluralises lost types and tolerates an undefined count", () => {
    const before = [
      {
        uid: "a",
        typeId: "palisade" as const,
        tileX: 0,
        tileY: 6,
        level: 1,
        hp: 120,
      },
      {
        uid: "b",
        typeId: "palisade" as const,
        tileX: 1,
        tileY: 6,
        level: 1,
        hp: 120,
      },
    ];
    const { summary } = settleStructuresAtNightEnd(
      cfg(),
      before,
      [
        { uid: "a", hp: 0, alive: false },
        { uid: "b", hp: 0, alive: false },
      ],
      false,
    );
    expect(structureSummaryText(cfg(), summary)).toContain("Lost 2 palisades");
    expect(
      structureSummaryText(cfg(), {
        ...summary,
        lost: { palisade: undefined as unknown as number },
        lostCount: 1,
      }),
    ).toContain("Lost 0 palisades");
  });
});

describe("breach fallbacks", () => {
  it("uses the default cycle without a kit or with a zero-length kit", () => {
    expect(enemyWallCycleMs({} as ResolvedEnemyCombat)).toBe(1000);
    expect(
      enemyWallCycleMs({
        melee: { windupMs: 0, activeMs: 0, recoveryMs: 0, cooldownMs: 0 },
      } as unknown as ResolvedEnemyCombat),
    ).toBe(1000);
  });

  it("prices a zero-dps attacker and a dead target", () => {
    expect(
      structureBreachCells({ threshold: 10, dps: 0 }, 120, 0, BREACH),
    ).toBe(10);
    expect(breachCostHp(0, 100, "arrow_turret", "fast_sapper", BREACH)).toBe(0);
  });

  it("keeps a null uid for a fallen structure", () => {
    const field = createNavBreach({
      cfg: BREACH,
      structures: [
        { uid: "a", alive: true, hp: 120 },
        { uid: "b", alive: false, hp: 0 },
      ],
      attackersDps: () => [0, 0],
      infoFor: () => ({ threshold: 10, hitDamage: 1, dps: 1 }),
    });
    expect(field.uids).toEqual(["a", null]);
  });
});

describe("placement and config fallbacks", () => {
  it("falls back when the yard-level tables are empty", () => {
    const empty = {
      ...cfg(),
      maxStructuresByYardLevel: [],
      tierByYardLevel: [],
    };
    const rules = { yardLevel: 1, sandbox: false };
    expect(structureCap(empty, rules)).toBe(0);
    expect(maxTier(empty, rules)).toBe(1);
  });

  it("throws when the structures config is not loaded", () => {
    const original = cfg();
    setStructuresConfig(null as never);
    try {
      expect(() => getStructuresConfig()).toThrow(/not loaded/);
    } finally {
      setStructuresConfig(original);
    }
  });

  it("treats a zero or NaN level as the first tier", () => {
    const def = cfg().types.palisade;
    expect(levelStats(def, 0)).toEqual(def.levels[0]);
    expect(levelStats(def, Number.NaN)).toEqual(def.levels[0]);
  });
});

describe("FortifyController fallbacks", () => {
  it("ignores a dangling moving uid and handles missing selected actions", () => {
    const c = new FortifyController(cfg(), saveWith(1, 500), () => undefined);
    c.movingUid = "missing";
    expect(c.placementMap()).toBeNull();
    c.select("missing");
    expect(c.repairSelected()).toMatchObject({
      kind: "refused",
      message: "Nothing there",
    });
    expect(c.sellSelected()).toMatchObject({
      kind: "refused",
      message: "Nothing there",
    });
    expect(c.dropDragged(0, 6)).toEqual({
      kind: "refused",
      message: "Nothing is being moved",
    });
  });
});
