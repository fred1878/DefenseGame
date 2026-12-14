import { describe, expect, it } from "vitest";
import {
  basePowerMarkdown,
  difficultyCoupling,
  fitNightPower,
  measureEnemyPower,
  nightPowerMarkdown,
  type EnemyCount,
  type NightFight,
} from "./nightPower";
import { DEFAULT_POWER_MODEL } from "./power";

const COUPLING = difficultyCoupling(DEFAULT_POWER_MODEL);

describe("fitNightPower", () => {
  it("recovers the log-odds shift and its standard error", () => {
    const rows: NightFight[] = Array.from({ length: 100 }, (_, i) => ({
      night: 1,
      predicted: 0.5,
      won: i < 80,
    }));
    const [night] = fitNightPower(rows);
    expect(night).toBeDefined();
    // logit(0.8) − logit(0.5) = ln 4
    expect(night!.offset).toBeCloseTo(Math.log(4), 1);
    // 1 / sqrt(n p (1 − p)) at p = 0.8
    expect(night!.se).toBeCloseTo(1 / Math.sqrt(100 * 0.8 * 0.2), 2);
  });

  it("reads harder-than-model as a factor above 1", () => {
    const rows: NightFight[] = Array.from({ length: 100 }, (_, i) => ({
      night: 1,
      predicted: 0.8,
      won: i < 50,
    }));
    const [night] = fitNightPower(rows);
    expect(night!.offset).toBeLessThan(0);
    expect(night!.factor).toBeGreaterThan(1);
    expect(night!.factorLo).toBeLessThan(night!.factorHi);
  });

  it("fits a mixed night the model called near-certain", () => {
    const rows: NightFight[] = Array.from({ length: 4 }, (_, i) => ({
      night: 1,
      predicted: 0.99,
      won: i < 2,
    }));
    const [night] = fitNightPower(rows);
    expect(Number.isFinite(night!.offset)).toBe(true);
    expect(night!.offset).toBeLessThan(0);
    expect(night!.se).toBeLessThan(10);
    expect(night!.factor).toBeGreaterThan(1);
  });

  it("splits rows by night and counts each one", () => {
    const rows: NightFight[] = [
      { night: 2, predicted: 0.5, won: true },
      { night: 2, predicted: 0.5, won: false },
      { night: 5, predicted: 0.9, won: true },
    ];
    const nights = fitNightPower(rows);
    expect(nights.map((n) => n.night)).toEqual([2, 5]);
    expect(nights[0]!.fights).toBe(2);
    expect(nights[0]!.real).toBe(0.5);
  });
});

/** Fights whose measured night factor is `factor`, at 100 rows a night. */
function fightsFor(m: number, night: number): NightFight[] {
  const offset = -COUPLING * Math.log(m);
  const p = 1 / (1 + Math.exp(-offset));
  const wins = Math.round(p * 100);
  return Array.from({ length: 100 }, (_, i) => ({
    night,
    predicted: 0.5,
    won: i < wins,
  }));
}

describe("measureEnemyPower", () => {
  const prior = { a: 10, b: 10, c: 10 };
  const truth = { a: 2, b: 0.5, c: 1 };
  const counts: EnemyCount[] = [];
  const fights: NightFight[] = [];
  for (let night = 1; night <= 14; night++) {
    const a = night;
    const b = 15 - night;
    const c = 3;
    counts.push(
      { night, enemyId: "a", count: a },
      { night, enemyId: "b", count: b },
      { night, enemyId: "c", count: c },
    );
    const m = (a * truth.a + b * truth.b + c * truth.c) / (a + b + c);
    fights.push(...fightsFor(m, night));
  }

  it("recovers which base is worth more than its rating", () => {
    // One ridge value, so the test reads the fit rather than the LOO choice.
    const power = measureEnemyPower(
      fights,
      counts,
      prior,
      DEFAULT_POWER_MODEL,
      {
        lambdas: [0.003],
      },
    );
    const byBase = Object.fromEntries(power.bases.map((b) => [b.base, b]));
    expect(power.counted).toBe(14);
    expect(power.coupling).toBeCloseTo(COUPLING, 6);
    expect(byBase.a!.correction).toBeGreaterThan(1.3);
    expect(byBase.b!.correction).toBeLessThan(0.8);
    expect(byBase.a!.measured).toBeGreaterThan(byBase.b!.measured);
    expect(power.loo).toBeLessThan(power.priorLoo);
  });

  it("fills the night table's authored and measured budgets", () => {
    const power = measureEnemyPower(
      fights,
      counts,
      prior,
      DEFAULT_POWER_MODEL,
      {
        lambdas: [0.003],
      },
    );
    for (const night of power.nights) {
      expect(night.authored).toBeGreaterThan(0);
      expect(night.measured).toBeCloseTo(night.authored * night.factor, 6);
    }
  });

  it("keeps an all-win night in the table but out of the base fit", () => {
    const rows: NightFight[] = [];
    const counts: EnemyCount[] = [];
    for (let night = 1; night <= 5; night++) {
      counts.push(
        { night, enemyId: "a", count: 4 },
        { night, enemyId: "b", count: 3 },
        { night, enemyId: "c", count: 2 },
      );
      rows.push(
        ...(night === 5
          ? Array.from({ length: 100 }, () => ({
              night,
              predicted: 0.5,
              won: true,
            }))
          : fightsFor(1, night)),
      );
    }
    const power = measureEnemyPower(rows, counts, prior, DEFAULT_POWER_MODEL, {
      lambdas: [0.003],
    });
    const last = power.nights.find((n) => n.night === 5)!;
    expect(power.nights).toHaveLength(5);
    expect(power.counted).toBe(4);
    expect(last.inFit).toBe(false);
    expect(last.authored).toBe(90);
    expect(last.measured).toBe(0);
    expect(nightPowerMarkdown(power)).toContain("won or lost every fight");
  });

  it("withholds the base fit when the nights cannot separate the bases", () => {
    const four = { a: 10, b: 10, c: 10, d: 10 };
    const rows: NightFight[] = [];
    const counts: EnemyCount[] = [];
    for (let night = 1; night <= 3; night++) {
      counts.push(
        { night, enemyId: "a", count: 4 },
        { night, enemyId: "b", count: 3 },
        { night, enemyId: "c", count: 2 },
        { night, enemyId: "d", count: 1 },
      );
      rows.push(...fightsFor(1, night));
    }
    const power = measureEnemyPower(rows, counts, four, DEFAULT_POWER_MODEL, {
      lambdas: [0.003],
    });
    expect(power.counted).toBe(3);
    expect(power.identified).toBe(false);
    expect(power.bases.every((b) => b.correction === 1)).toBe(true);
    expect(basePowerMarkdown(power)).toContain("not identified");
  });

  it("prints both tables and names a prior-only result", () => {
    const power = measureEnemyPower(
      fights,
      counts,
      prior,
      DEFAULT_POWER_MODEL,
      {
        lambdas: [0.003],
      },
    );
    expect(nightPowerMarkdown(power)).toContain("Authored budget");
    expect(basePowerMarkdown(power)).toContain("| a |");
    const flat = measureEnemyPower([], [], prior);
    expect(basePowerMarkdown(flat)).toContain("No enemy counts");
  });

  it("uses no fit when the model prices no difficulty", () => {
    const model = {
      ...DEFAULT_POWER_MODEL,
      offenceWeight: 0,
      defenceWeight: 0,
      wallWeight: 0,
    };
    const power = measureEnemyPower(fights, counts, prior, model);
    expect(power.nights).toEqual([]);
    expect(power.bases).toEqual([]);
  });
});
