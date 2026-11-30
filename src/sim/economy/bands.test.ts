import { describe, expect, it } from "vitest";
import {
  BAND_POOLED,
  bandDrift,
  bandsFrom,
  fitTolerances,
  pooledBands,
  type BandsFile,
} from "./bands";

const summary = (strategy: string, over: Record<string, number> = {}) => ({
  strategy,
  finishedPct: over.finishedPct ?? 50,
  nightsPlayed: { p50: over.nightsPlayedP50 ?? 20 },
  losses: { p50: over.lossesP50 ?? 4 },
  totalEarned: { p50: over.totalEarnedP50 ?? 1000 },
  totalSales: { p50: over.totalSalesP50 ?? 200 },
  totalSpentGear: { p50: over.totalSpentGearP50 ?? 400 },
  totalSpentWall: { p50: over.totalSpentWallP50 ?? 100 },
  finalGold: { p50: over.finalGoldP50 ?? 50 },
  finalAvgItemLevel: { p50: over.finalAvgItemLevelP50 ?? 10 },
  finalPowerRatio: { p50: over.finalPowerRatioP50 ?? 1.2 },
  deficitPct: over.deficitPct ?? 30,
  purchasingPower: { p50: over.purchasingPowerP50 ?? 1.5 },
  lateLossPct: over.lateLossPct ?? 40,
  easyNights: new Array(over.easyNights ?? 5).fill(7),
  hardNights: new Array(over.hardNights ?? 5).fill(7),
});

const meta = {
  seed: 1,
  runs: 10,
  winModel: "power",
  winRate: 0.85,
  nights: 20,
};

describe("fixed-seed bands", () => {
  it("round-trips its own run without drift", () => {
    const bands = bandsFrom([summary("balanced")], meta);
    expect(bandDrift(bands, bands)).toEqual([]);
    expect(bands.strategies.balanced!.finalPowerRatioP50).toBe(1.2);
    expect(bands.strategies.balanced!.easyNights).toBe(5);
    expect(bands.pooled!.meanFinishedPct).toBe(50);
  });

  it("flags a shift every per-strategy band still allows", () => {
    const base = bandsFrom([summary("balanced"), summary("tank")], meta);
    // +3 points each: inside the per-strategy ±3.4 band, but the mean moves
    // past its own ±2, so a global shift cannot hide behind loose bands.
    const moved = bandsFrom(
      [
        summary("balanced", { finishedPct: 53 }),
        summary("tank", { finishedPct: 53 }),
      ],
      meta,
    );
    const drift = bandDrift(moved, base);
    // Per strategy: 3 points is inside ±3.4, so only the pooled line fires.
    expect(drift.some((d) => d.startsWith("balanced."))).toBe(false);
    expect(drift).toEqual(["pooled.meanFinishedPct: 53 (bands 50 ±2)"]);
  });

  it("pools the strategy columns", () => {
    const bands = bandsFrom(
      [summary("balanced"), summary("tank", { nightsPlayedP50: 30 })],
      meta,
    );
    expect(bands.pooled!.meanNightsPlayedP50).toBe(25);
    expect(pooledBands(bands.strategies).meanNightsPlayedP50).toBe(25);
    expect(BAND_POOLED.meanNightsPlayedP50!.abs).toBe(1.5);
  });

  it("computes pooled numbers for a run that did not write them", () => {
    const base = bandsFrom([summary("balanced"), summary("tank")], meta);
    const old: BandsFile = { meta, strategies: base.strategies };
    // A run without a pooled block, and a band file from before it existed.
    expect(bandDrift(old, base)).toEqual([]);
    expect(bandDrift(base, old)).toEqual([]);
  });

  it("reports metrics outside their band, and meta changes", () => {
    const base = bandsFrom([summary("balanced")], meta);
    const moved = bandsFrom(
      [summary("balanced", { finishedPct: 80, deficitPct: 60 })],
      { ...meta, seed: 2 },
    );
    const drift = bandDrift(moved, base);
    expect(drift.some((d) => d.includes("meta.seed"))).toBe(true);
    expect(drift.some((d) => d.includes("finishedPct"))).toBe(true);
    expect(drift.some((d) => d.includes("deficitPct"))).toBe(true);
    expect(drift.some((d) => d.includes("finalPowerRatioP50"))).toBe(false);
  });

  it("reports missing and new strategies", () => {
    const base = bandsFrom([summary("balanced"), summary("tank")], meta);
    const actual: BandsFile = {
      ...base,
      strategies: {
        balanced: base.strategies.balanced!,
        saver: { finishedPct: 1 },
      },
    };
    const drift = bandDrift(actual, base);
    expect(drift).toContain("saver: new strategy, not in the band file");
    expect(drift.some((d) => d.startsWith("tank: missing"))).toBe(true);
    const partial: BandsFile = {
      ...base,
      strategies: { balanced: { finishedPct: 50 } },
    };
    expect(
      bandDrift(partial, base).some((d) =>
        d.includes("balanced.finalPowerRatioP50: missing"),
      ),
    ).toBe(true);
  });

  it("fits each metric's tolerance to the largest reseed drift", () => {
    const base = bandsFrom([summary("balanced"), summary("tank")], meta);
    const reseeds = [
      bandsFrom(
        [
          summary("balanced", { lossesP50: 6, finalPowerRatioP50: 1.23456 }),
          summary("tank"),
        ],
        { ...meta, seed: 2 },
      ),
      bandsFrom([summary("balanced", { lossesP50: 3 }), summary("tank")], {
        ...meta,
        seed: 3,
      }),
    ];
    const tol = fitTolerances(base, reseeds);
    expect(tol.balanced!.lossesP50).toBe(2);
    // 0.03456 rounded up to three significant digits.
    expect(tol.balanced!.finalPowerRatioP50).toBe(0.0346);
    expect(tol.tank!.lossesP50).toBe(0);
    expect(() =>
      fitTolerances(base, [
        { meta: { ...meta, seed: 4 }, strategies: { balanced: {} } },
      ]),
    ).toThrow(/seed 4 lacks balanced/);
  });

  it("uses fitted tolerances over the per-metric rule", () => {
    const base: BandsFile = {
      ...bandsFrom([summary("balanced")], meta),
      tolerances: { balanced: { lossesP50: 0, finishedPct: 30 } },
    };
    // The rule would allow ±1 loss and ±7.5 finished points.
    const moved = bandsFrom(
      [summary("balanced", { lossesP50: 5, finishedPct: 75 })],
      meta,
    );
    const drift = bandDrift(moved, base);
    expect(drift.some((d) => d.includes("lossesP50"))).toBe(true);
    expect(drift.some((d) => d.includes("finishedPct"))).toBe(false);
    // Float noise on an exact match is not drift.
    const same = bandsFrom(
      [summary("balanced", { finalPowerRatioP50: 1.2 + 1e-12 })],
      meta,
    );
    expect(
      bandDrift(same, {
        ...base,
        tolerances: { balanced: { finalPowerRatioP50: 0 } },
      }),
    ).toEqual([]);
  });
});
