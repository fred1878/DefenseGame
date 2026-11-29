import { describe, expect, it } from "vitest";
import { normalizeStructures } from "../../core/data/normalizeStructures";
import structuresJson from "../../../public/data/structures.json";
import {
  applyFortifyBuy,
  fortifyCandidates,
  nightRepairGold,
  simInvested,
  simStructureCap,
  simTierCap,
  structureBoost,
  type FortState,
} from "./structurePower";
import type { StructureLevelStats } from "../../structures/structureTypes";
import type { NightDifficulty } from "./simData";

const cfg = normalizeStructures(structuresJson);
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
      items: Array.from({ length: simStructureCap(cfg, 1) }, () => ({
        typeId: "arrow_turret" as const,
        level: 1,
      })),
    };
    const c = fortifyCandidates(cfg, full);
    expect(c.every((x) => x.kind === "upgrade")).toBe(true);
    expect(simTierCap(cfg, 1)).toBe(1);
    expect(c).toHaveLength(0); // tier 2 needs Yard 2
    expect(fortifyCandidates(cfg, { ...full, yard: 2 }).length).toBeGreaterThan(
      0,
    );
  });

  it("applies builds and upgrades and prices them", () => {
    let s: FortState = { yard: 2, items: [] };
    s = applyFortifyBuy(s, { kind: "build", typeId: "arrow_turret", cost: 45 });
    s = applyFortifyBuy(s, {
      kind: "upgrade",
      typeId: "arrow_turret",
      index: 0,
      cost: 60,
    });
    expect(s.items).toEqual([{ typeId: "arrow_turret", level: 2 }]);
    expect(simInvested(cfg, s.items[0]!)).toBe(105);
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
});

describe("structurePower with bare level stats", () => {
  const bareLevel = { hp: 10, cost: 5 } as StructureLevelStats;
  const bare = {
    ...cfg,
    maxStructuresByYardLevel: [],
    tierByYardLevel: [],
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

  it("falls back to no cap and tier 1 when the tables are empty", () => {
    expect(simStructureCap(bare, 2)).toBe(0);
    expect(simTierCap(bare, 2)).toBe(1);
  });

  it("repair gold: keg at full price, traps without charges free", () => {
    const keg = nightRepairGold(bare, [{ typeId: "powder_keg", level: 1 }]);
    expect(keg).toBe(5);
    expect(nightRepairGold(bare, [{ typeId: "spike_trap", level: 1 }])).toBe(0);
  });
});
