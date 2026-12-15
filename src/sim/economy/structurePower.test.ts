import { describe, expect, it } from "vitest";
import { structuresFixture } from "../../test/structuresFixture";
import {
  applyFortifyBuy,
  DEFAULT_STRUCTURE_MODEL,
  fortifyCandidates,
  nightRepairGold,
  structureBoost,
  type FortState,
} from "./structurePower";
import type { StructureLevelStats } from "../../structures/structureTypes";
import {
  structureInvestedGold,
  structureRebuildCost,
} from "../../structures/structureEconomy";
import type { NightDifficulty } from "./simData";

/** Inline structures config: the prices and HP below belong to this test. */
const cfg = structuresFixture();
const night: NightDifficulty = {
  night: 10,
  rewardGold: 100,
  enemyCount: 30,
  totalHp: 3000,
  totalDamage: 300,
  totalWallDamage: 150,
  spawnSpanSec: 60,
};

describe("structureBoost", () => {
  it("is zero for an empty base", () => {
    expect(structureBoost(cfg, [], night)).toEqual({ damage: 0, wallHp: 0 });
  });

  it("palisades add wall HP only; turrets add damage and a little wall", () => {
    const wall = structureBoost(cfg, [{ typeId: "palisade", level: 1 }], night);
    expect(wall.damage).toBe(0);
    expect(wall.wallHp).toBeGreaterThan(0);
    const turret = structureBoost(
      cfg,
      [{ typeId: "arrow_turret", level: 1 }],
      night,
    );
    expect(turret.damage).toBeGreaterThan(0);
  });

  it("higher tiers deal more, and tar pits lift turret damage", () => {
    const at = (level: number) =>
      structureBoost(cfg, [{ typeId: "arrow_turret", level }], night).damage;
    expect(at(2)).toBeGreaterThan(at(1));
    expect(at(3)).toBeGreaterThan(at(2));
    const plain = structureBoost(
      cfg,
      [{ typeId: "arrow_turret", level: 1 }],
      night,
    ).damage;
    const tarred = structureBoost(
      cfg,
      [
        { typeId: "arrow_turret", level: 1 },
        { typeId: "tar_pit", level: 1 },
      ],
      night,
    ).damage;
    expect(tarred).toBeGreaterThan(plain);
  });

  it("never kills more than maxKillShare of the night's HP", () => {
    const many = Array.from({ length: 20 }, () => ({
      typeId: "ballista" as const,
      level: 3,
    }));
    expect(structureBoost(cfg, many, night).damage).toBeLessThanOrEqual(
      night.totalHp * 0.5 + 1e-9,
    );
  });

  it("ruins lower solid power but not a trap's charge-limited damage", () => {
    const ruined = { ...DEFAULT_STRUCTURE_MODEL, ruinShare: 0.4 };
    const wall = { typeId: "palisade" as const, level: 3 };
    expect(structureBoost(cfg, [wall], night, ruined).wallHp).toBeLessThan(
      structureBoost(cfg, [wall], night).wallHp,
    );
    const trap = { typeId: "spike_trap" as const, level: 1 };
    expect(structureBoost(cfg, [trap], night, ruined).damage).toBe(
      structureBoost(cfg, [trap], night).damage,
    );
  });

  it("a trap is limited by its charges", () => {
    const small = { ...night, enemyCount: 1000 };
    const one = structureBoost(
      cfg,
      [{ typeId: "spike_trap", level: 1 }],
      small,
    );
    expect(one.damage).toBe(12 * 20);
  });
});

describe("fortify policy helpers", () => {
  it("offers nothing before the Yard, then types by Yard level under the cap", () => {
    expect(fortifyCandidates(cfg, { yard: 0, items: [] })).toEqual([]);
    const y1 = fortifyCandidates(cfg, { yard: 1, items: [] }).map(
      (c) => c.typeId,
    );
    expect(y1).toContain("palisade");
    expect(y1).not.toContain("ballista");
    const y2 = fortifyCandidates(cfg, { yard: 2, items: [] }).map(
      (c) => c.typeId,
    );
    expect(y2).toContain("ballista");
  });

  it("stops building at the cap and gates upgrades by the Yard tier", () => {
    const full: FortState = {
      yard: 1,
      items: Array.from({ length: cfg.maxStructuresByYardLevel[0]! }, () => ({
        typeId: "arrow_turret" as const,
        level: 1,
      })),
    };
    const c = fortifyCandidates(cfg, full);
    expect(c.every((x) => x.kind === "upgrade")).toBe(true);
    expect(c).toHaveLength(0); // tier 2 needs Yard 2
    expect(fortifyCandidates(cfg, { ...full, yard: 2 }).length).toBeGreaterThan(
      0,
    );
  });

  it("applies builds and upgrades and prices them", () => {
    let s: FortState = { yard: 2, items: [] };
    const [l1, l2] = cfg.types.arrow_turret.levels;
    s = applyFortifyBuy(s, {
      kind: "build",
      typeId: "arrow_turret",
      cost: l1!.cost,
    });
    s = applyFortifyBuy(s, {
      kind: "upgrade",
      typeId: "arrow_turret",
      index: 0,
      cost: l2!.cost,
    });
    expect(s.items).toEqual([{ typeId: "arrow_turret", level: 2 }]);
    expect(structureInvestedGold(cfg, s.items[0]!)).toBe(l1!.cost + l2!.cost);
  });

  it("repair gold grows with what is built", () => {
    const small = nightRepairGold(cfg, [{ typeId: "palisade", level: 1 }]);
    const big = nightRepairGold(cfg, [
      { typeId: "palisade", level: 3 },
      { typeId: "spike_trap", level: 3 },
      { typeId: "powder_keg", level: 1 },
    ]);
    expect(big).toBeGreaterThan(small);
    expect(nightRepairGold(cfg, [])).toBe(0);
  });

  it("prices a keg rebuy with the game's rule for every tier (review I3)", () => {
    for (const level of [1, 2, 3]) {
      const keg = { typeId: "powder_keg" as const, level };
      expect(nightRepairGold(cfg, [keg])).toBe(structureRebuildCost(cfg, keg));
    }
  });

  it("prices a share of the standing base as ruins", () => {
    const wall = { typeId: "palisade" as const, level: 1 };
    const rebuild = structureRebuildCost(cfg, wall);
    const none = nightRepairGold(cfg, [wall], {
      ...DEFAULT_STRUCTURE_MODEL,
      ruinShare: 0,
    });
    const half = nightRepairGold(cfg, [wall], {
      ...DEFAULT_STRUCTURE_MODEL,
      ruinShare: 0.5,
    });
    expect(half).toBeGreaterThan(none);
    expect(half - none).toBeGreaterThanOrEqual(Math.floor(0.5 * rebuild));
  });

  it("charges ruins on solids only: a trap never becomes one", () => {
    const model = { ...DEFAULT_STRUCTURE_MODEL, ruinShare: 0.5 };
    const noRuins = { ...model, ruinShare: 0 };
    const trap = { typeId: "spike_trap" as const, level: 1 };
    expect(nightRepairGold(cfg, [trap], model)).toBe(
      nightRepairGold(cfg, [trap], noRuins),
    );
    const wall = { typeId: "palisade" as const, level: 1 };
    expect(nightRepairGold(cfg, [wall], model)).toBeGreaterThan(
      nightRepairGold(cfg, [wall], noRuins),
    );
  });

  it("charges each structure in whole gold, like Repair all", () => {
    const model = { ...DEFAULT_STRUCTURE_MODEL, ruinShare: 0.5 };
    const wall = { typeId: "palisade" as const, level: 1 };
    const turret = { typeId: "arrow_turret" as const, level: 2 };
    expect(nightRepairGold(cfg, [wall, turret], model)).toBe(
      nightRepairGold(cfg, [wall], model) +
        nightRepairGold(cfg, [turret], model),
    );
  });

  it("does not charge a keg twice: it is spent and re-bought already", () => {
    const keg = { typeId: "powder_keg" as const, level: 3 };
    expect(
      nightRepairGold(cfg, [keg], {
        ...DEFAULT_STRUCTURE_MODEL,
        ruinShare: 0.5,
      }),
    ).toBe(structureRebuildCost(cfg, keg));
  });
});

describe("structurePower with bare level stats", () => {
  const bareLevel = { hp: 10, cost: 5 } as StructureLevelStats;
  const bare = {
    ...cfg,
    types: Object.fromEntries(
      Object.entries(cfg.types).map(([id, def]) => [
        id,
        { ...def, rebuyPct: undefined, levels: [bareLevel] },
      ]),
    ) as unknown as typeof cfg.types,
  };

  it("missing damage, cooldown, charges and slow count as zero", () => {
    const all = structureBoost(
      bare,
      [
        { typeId: "ballista", level: 1 },
        { typeId: "arrow_turret", level: 1 },
        { typeId: "spike_trap", level: 1 },
        { typeId: "tar_pit", level: 1 },
        { typeId: "powder_keg", level: 1 },
      ],
      night,
    );
    expect(all.damage).toBe(0);
    expect(all.wallHp).toBeGreaterThan(0);
  });

  it("repair gold: keg at the ruin price, traps without charges free", () => {
    const keg = nightRepairGold(bare, [{ typeId: "powder_keg", level: 1 }]);
    expect(keg).toBe(Math.ceil((5 * cfg.ruinRebuildPct) / 100));
    // No wear and no charges to refill: the ruin share is the only bill.
    expect(
      nightRepairGold(bare, [{ typeId: "spike_trap", level: 1 }], {
        ...DEFAULT_STRUCTURE_MODEL,
        ruinShare: 0,
      }),
    ).toBe(0);
  });
});
