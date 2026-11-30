import type { StrategyId } from "./simulate";

/**
 * Fixed-seed regression bands for the economy sim.
 *
 * A seeded sim is deterministic, so a change in a headline number means
 * balance or sim code changed, not luck. The band file records what a known
 * seed produced; `--bands FILE` re-runs it and reports every metric outside
 * its tolerance. It is advisory: report the drift, do not fail a release on
 * it until the bands have proven stable (see docs/ECONOMY_SIM.md).
 *
 * Tolerances are sized from the 29 November 2026 refit: the same seed's
 * 60-run and 300-run samples of the 27 strategies. Their medians move by up
 * to ~4 nights and ~20% of the final power ratio just by adding runs, so a
 * band tighter than that fires on reshuffles rather than on balance. A metric
 * this coarse also misses a global shift that moves every strategy a little,
 * which the pooled cross-strategy checks catch instead.
 */
export type BandMetric = {
  /** Allowed absolute drift (points, gold, nights, …). */
  abs: number;
  /** Allowed relative drift as a fraction of the expected value. */
  rel: number;
};

export type BandEntry = Record<string, number>;

export type BandsMeta = {
  seed: number;
  runs: number;
  winModel: string;
  winRate: number;
  nights: number;
};

export type BandsFile = {
  meta: BandsMeta;
  /** strategy id → metric name → value. */
  strategies: Record<string, BandEntry>;
  /**
   * Fitted allowed drift, strategy id → metric name → absolute drift. When a
   * metric has one it replaces the `BAND_METRICS` rule (see `fitTolerances`).
   */
  tolerances?: Record<string, BandEntry>;
  /** How `tolerances` was fitted (for the docs and the next refit). */
  tolerancesFrom?: { reseeds: number[]; method: string };
  /** Cross-strategy aggregates; absent files from before 29 Nov 2026. */
  pooled?: Record<string, number>;
};

/** Absolute slack so a value that matches to float precision never drifts. */
const FLOAT_SLACK = 1e-9;

/** Round `v` up to `digits` significant digits (never below `v`). */
function ceilSig(v: number, digits = 3): number {
  if (v <= 0) return 0;
  const m = 10 ** (digits - 1 - Math.floor(Math.log10(v)));
  return Math.ceil(v * m - 1e-9) / m;
}

/**
 * Per-strategy, per-metric allowed drift from the same sim re-run on other
 * seeds: the largest |reseed − base| seen. With n reseeds the chance that one
 * more seed lands further out is about 1 ÷ (n + 1), so 19 reseeds give a
 * one-sided bound near 95%. A metric no reseed moved gets 0: any move is a
 * real change, not seed noise.
 */
export function fitTolerances(
  base: BandsFile,
  reseeds: readonly BandsFile[],
): Record<string, BandEntry> {
  const out: Record<string, BandEntry> = {};
  for (const [strategy, want] of Object.entries(base.strategies)) {
    const entry: BandEntry = {};
    for (const [metric, value] of Object.entries(want)) {
      let worst = 0;
      for (const r of reseeds) {
        const got = r.strategies[strategy]?.[metric];
        if (got === undefined) {
          throw new Error(
            `reseed seed ${r.meta.seed} lacks ${strategy}.${metric}`,
          );
        }
        worst = Math.max(worst, Math.abs(got - value));
      }
      entry[metric] = ceilSig(worst);
    }
    out[strategy] = entry;
  }
  return out;
}

/**
 * Per-metric fallback tolerances; anything unset uses the default. The
 * allowed drift is `max(abs, |expected| × rel)`. A fitted per-strategy
 * tolerance (`tolerances`, see `fitTolerances`) wins over these.
 */
export const BAND_METRICS: Record<string, BandMetric> = {
  finishedPct: { abs: 4, rel: 0.15 },
  nightsPlayedP50: { abs: 0.6, rel: 0.05 },
  lossesP50: { abs: 0.6, rel: 0.25 },
  totalEarnedP50: { abs: 40, rel: 0.1 },
  totalSalesP50: { abs: 40, rel: 0.2 },
  totalSpentGearP50: { abs: 40, rel: 0.2 },
  totalSpentWallP50: { abs: 30, rel: 0.2 },
  finalGoldP50: { abs: 40, rel: 0.25 },
  finalAvgItemLevelP50: { abs: 1, rel: 0.1 },
  finalPowerRatioP50: { abs: 0.35, rel: 0.15 },
  deficitPct: { abs: 4, rel: 0.15 },
  purchasingPowerP50: { abs: 0.25, rel: 0.2 },
  lateLossPct: { abs: 6, rel: 0.2 },
  /** Nights flagged too easy (ratio ≥ --easy) / too hard (ratio < --hard). */
  easyNights: { abs: 2, rel: 0.3 },
  hardNights: { abs: 2, rel: 0.2 },
};

const DEFAULT_BAND: BandMetric = { abs: 1, rel: 0.2 };

/**
 * Cross-strategy checks: the mean (or, for the power ratio, the median) over
 * every strategy. Twenty-seven noisy medians average out, so these are much
 * tighter than a per-strategy band and catch a shift that touches everyone.
 * Per strategy, a 3-night cap tolerance on nights played hides a 2-night
 * global slowdown; here it shows up as ~0.5 of a night on the mean.
 */
export const BAND_POOLED: Record<string, BandMetric> = {
  meanFinishedPct: { abs: 2, rel: 0.02 },
  meanNightsPlayedP50: { abs: 1.5, rel: 0.03 },
  meanLossesP50: { abs: 1.5, rel: 0.05 },
  meanTotalEarnedP50: { abs: 120, rel: 0.03 },
  meanDeficitPct: { abs: 2, rel: 0.03 },
  meanEasyNights: { abs: 1, rel: 0.15 },
  meanHardNights: { abs: 1, rel: 0.15 },
  medianFinalPowerRatioP50: { abs: 0.02, rel: 0.04 },
};

export type BandsSummary = {
  strategy: string;
  finishedPct: number;
  nightsPlayed: { p50: number };
  losses: { p50: number };
  totalEarned: { p50: number };
  totalSales: { p50: number };
  totalSpentGear: { p50: number };
  totalSpentWall: { p50: number };
  finalGold: { p50: number };
  finalAvgItemLevel: { p50: number };
  finalPowerRatio: { p50: number };
  deficitPct: number;
  purchasingPower: { p50: number };
  lateLossPct: number;
  easyNights: readonly number[];
  hardNights: readonly number[];
};

/** Flatten strategy summaries to the handful of numbers a band file keeps. */
export function bandsFrom(
  summaries: readonly BandsSummary[],
  meta: BandsMeta,
): BandsFile {
  const strategies = Object.fromEntries(
    summaries.map((s) => [
      s.strategy as StrategyId,
      {
        finishedPct: s.finishedPct,
        nightsPlayedP50: s.nightsPlayed.p50,
        lossesP50: s.losses.p50,
        totalEarnedP50: s.totalEarned.p50,
        totalSalesP50: s.totalSales.p50,
        totalSpentGearP50: s.totalSpentGear.p50,
        totalSpentWallP50: s.totalSpentWall.p50,
        finalGoldP50: s.finalGold.p50,
        finalAvgItemLevelP50: s.finalAvgItemLevel.p50,
        finalPowerRatioP50: s.finalPowerRatio.p50,
        deficitPct: s.deficitPct,
        purchasingPowerP50: s.purchasingPower.p50,
        lateLossPct: s.lateLossPct,
        easyNights: s.easyNights.length,
        hardNights: s.hardNights.length,
      },
    ]),
  );
  return { meta, strategies, pooled: pooledBands(strategies) };
}

const mean = (xs: readonly number[]) =>
  xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);

/** Middle value of a sorted copy (the lower one for an even count). */
function median(xs: readonly number[]): number {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor((s.length - 1) / 2)]!;
}

/** The pooled (cross-strategy) numbers of a set of per-strategy entries. */
export function pooledBands(
  strategies: Record<string, BandEntry>,
): Record<string, number> {
  const values = Object.values(strategies);
  const column = (metric: string) =>
    values.map((e) => e[metric]).filter((v): v is number => v !== undefined);
  return {
    meanFinishedPct: mean(column("finishedPct")),
    meanNightsPlayedP50: mean(column("nightsPlayedP50")),
    meanLossesP50: mean(column("lossesP50")),
    meanTotalEarnedP50: mean(column("totalEarnedP50")),
    meanDeficitPct: mean(column("deficitPct")),
    meanEasyNights: mean(column("easyNights")),
    meanHardNights: mean(column("hardNights")),
    medianFinalPowerRatioP50: median(column("finalPowerRatioP50")),
  };
}

const round = (v: number, digits = 3) => {
  const m = 10 ** digits;
  return Math.round(v * m) / m;
};

/** Allowed drift for one metric at one expected value. */
const allowance = (band: BandMetric, expected: number) =>
  Math.max(band.abs, Math.abs(expected) * band.rel);

/** One metric's drift line, or null when it is inside its band. */
function driftLine(
  label: string,
  value: number | undefined,
  expected: number,
  band: BandMetric | undefined,
): string | null {
  if (value === undefined) return `${label}: missing`;
  const allowed = allowance(band ?? DEFAULT_BAND, expected);
  if (Math.abs(value - expected) <= allowed + FLOAT_SLACK) return null;
  return `${label}: ${round(value, 2)} (bands ${round(expected, 2)} ±${round(allowed, 2)})`;
}

/** Per-strategy drifts, including strategies added to or dropped from a run. */
function strategyDrift(
  actual: BandsFile,
  expected: BandsFile,
  metrics: Record<string, BandMetric>,
): string[] {
  const out: string[] = [];
  for (const [strategy, want] of Object.entries(expected.strategies)) {
    const got = actual.strategies[strategy];
    if (!got) {
      out.push(`${strategy}: missing from this run`);
      continue;
    }
    for (const [metric, expectedValue] of Object.entries(want)) {
      const value = got[metric];
      if (value === undefined) {
        out.push(`${strategy}.${metric}: missing`);
        continue;
      }
      const fitted = expected.tolerances?.[strategy]?.[metric];
      const allowed =
        fitted ?? allowance(metrics[metric] ?? DEFAULT_BAND, expectedValue);
      if (Math.abs(value - expectedValue) > allowed + FLOAT_SLACK) {
        out.push(
          `${strategy}.${metric}: ${round(value, 2)} (bands ${round(expectedValue, 2)} ±${round(allowed, 2)})`,
        );
      }
    }
  }
  for (const strategy of Object.keys(actual.strategies)) {
    if (!expected.strategies[strategy]) {
      out.push(`${strategy}: new strategy, not in the band file`);
    }
  }
  return out;
}

/** Human-readable drifts between a run and its bands (empty = within bands). */
export function bandDrift(
  actual: BandsFile,
  expected: BandsFile,
  metrics: Record<string, BandMetric> = BAND_METRICS,
  pooledMetrics: Record<string, BandMetric> = BAND_POOLED,
): string[] {
  const out: string[] = [];
  const metaKeys = ["seed", "runs", "winModel", "winRate", "nights"] as const;
  for (const k of metaKeys) {
    if (actual.meta[k] !== expected.meta[k]) {
      out.push(`meta.${k}: ${actual.meta[k]} (bands ${expected.meta[k]})`);
    }
  }
  out.push(...strategyDrift(actual, expected, metrics));
  // Pooled checks: only against a band file that records them (older files
  // have none), and from the run's own strategies if it wrote no pooled block.
  const got = actual.pooled ?? pooledBands(actual.strategies);
  for (const [metric, expectedValue] of Object.entries(expected.pooled ?? {})) {
    const line = driftLine(
      `pooled.${metric}`,
      got[metric],
      expectedValue,
      pooledMetrics[metric],
    );
    if (line) out.push(line);
  }
  return out;
}
