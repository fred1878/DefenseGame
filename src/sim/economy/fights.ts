import type { SaveGame } from "../../core/save/saveTypes";
import { talentAbilities, talentBonus } from "../../talents/talentLogic";
import {
  consumableBoost,
  DEFAULT_POWER_MODEL,
  nightPressure,
  playerPower,
  type ConsumableBoost,
  type NightPressure,
  type PlayerPower,
  type PowerModel,
} from "./power";
import type { NightDifficulty, SimData } from "./simData";

/**
 * Real-fight harness helpers (`npm run sim:fights`): the power model's view
 * of a saved night start, and predicted-vs-real summaries of replayed fights.
 */

/** Potions and bombs the save carries (the fight bot uses them all). */
export function carriedBoost(data: SimData, save: SaveGame): ConsumableBoost {
  return consumableBoost(data.consumables.items, save.consumables);
}

/** The night a save starts (clamped to the last defined night). */
export function nightFor(data: SimData, night: number): NightDifficulty {
  const idx = Math.min(Math.max(1, night), data.nights.length) - 1;
  return data.nights[idx]!;
}

/** Model pressure for the night `save` is about to play, gear + talents + carried consumables. */
export function savePressure(
  data: SimData,
  save: SaveGame,
  model: PowerModel,
): NightPressure {
  const power = playerPower(
    data.catalog,
    save.gear,
    model,
    talentBonus(data.talents, save.talents),
    talentAbilities(data.talents, save.talents),
  );
  return nightPressure(
    power,
    nightFor(data, save.night),
    save.townWallHpMax,
    model,
    carriedBoost(data, save),
  );
}

/** One replayed fight: what the model said and what happened. */
export type FightOutcome = {
  night: number;
  strategy: string;
  tier: string;
  predicted: number;
  won: boolean;
};

export type FightCell = {
  fights: number;
  wins: number;
  /** Mean predicted win chance. */
  predicted: number;
  /** Observed win rate. */
  real: number;
  /** Predicted − real, in win-chance units (positive = the model was too kind). */
  residual: number;
};

const EPS = 1e-3;

/** Mean log loss (lower is better) of the predicted chances. */
export function logLoss(rows: readonly FightOutcome[]): number {
  if (!rows.length) return 0;
  let sum = 0;
  for (const r of rows) {
    const p = Math.min(1 - EPS, Math.max(EPS, r.predicted));
    sum -= r.won ? Math.log(p) : Math.log(1 - p);
  }
  return sum / rows.length;
}

/** Mean squared error of the predicted chances (Brier score). */
export function brierScore(rows: readonly FightOutcome[]): number {
  if (!rows.length) return 0;
  let sum = 0;
  for (const r of rows) sum += (r.predicted - (r.won ? 1 : 0)) ** 2;
  return sum / rows.length;
}

function cell(rows: readonly FightOutcome[]): FightCell {
  const wins = rows.filter((r) => r.won).length;
  const predicted = rows.length
    ? rows.reduce((a, r) => a + r.predicted, 0) / rows.length
    : 0;
  const real = rows.length ? wins / rows.length : 0;
  return {
    fights: rows.length,
    wins,
    predicted,
    real,
    residual: predicted - real,
  };
}

function groupBy<K extends string | number>(
  rows: readonly FightOutcome[],
  key: (r: FightOutcome) => K,
): Map<K, FightOutcome[]> {
  const out = new Map<K, FightOutcome[]>();
  for (const r of rows) {
    const k = key(r);
    const list = out.get(k) ?? [];
    list.push(r);
    out.set(k, list);
  }
  return out;
}

export type FightSummary = {
  fights: number;
  logLoss: number;
  brier: number;
  overall: FightCell;
  byNight: Array<{ night: number } & FightCell>;
  byStrategy: Array<{ strategy: string } & FightCell>;
  /** Night × strategy cells, nights ascending. */
  byNightStrategy: Array<{ night: number; strategy: string } & FightCell>;
};

/** Predicted vs real win rates overall, per night, per strategy and per both. */
export function summarizeFights(rows: readonly FightOutcome[]): FightSummary {
  const nights = [...groupBy(rows, (r) => r.night)].sort((a, b) => a[0] - b[0]);
  const strategies = [...groupBy(rows, (r) => r.strategy)].sort((a, b) =>
    a[0].localeCompare(b[0]),
  );
  return {
    fights: rows.length,
    logLoss: logLoss(rows),
    brier: brierScore(rows),
    overall: rows.length
      ? cell(rows)
      : { fights: 0, wins: 0, predicted: 0, real: 0, residual: 0 },
    byNight: nights.map(([night, list]) => ({ night, ...cell(list) })),
    byStrategy: strategies.map(([strategy, list]) => ({
      strategy,
      ...cell(list),
    })),
    byNightStrategy: nights.flatMap(([night, list]) =>
      [...groupBy(list, (r) => r.strategy)]
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([strategy, l]) => ({ night, strategy, ...cell(l) })),
    ),
  };
}

const pct = (x: number) => `${Math.round(x * 100)}%`;
/** A residual in win-chance points, signed (positive = the model was too kind). */
const pts = (x: number) => `${x >= 0 ? "+" : ""}${Math.round(x * 100)} pts`;

/** Mean absolute residual of a group of cells, for the report's summary line. */
function meanAbsResidual(cells: readonly FightCell[]): number {
  if (!cells.length) return 0;
  return cells.reduce((a, c) => a + Math.abs(c.residual), 0) / cells.length;
}

/** Markdown tables for a summary (predicted / real / residual per night and strategy). */
export function fightSummaryMarkdown(s: FightSummary): string {
  const lines = [
    `Fights: ${s.fights}. Predicted ${pct(s.overall.predicted)}, real ${s.overall.fights ? pct(s.overall.real) : "–"}. Log loss ${s.logLoss.toFixed(3)}, Brier ${s.brier.toFixed(3)}.`,
    "",
    "| Night | Fights | Predicted | Real | Residual |",
    "|---|---|---|---|---|",
    ...s.byNight.map(
      (c) =>
        `| ${c.night} | ${c.fights} | ${pct(c.predicted)} | ${pct(c.real)} | ${pts(c.residual)} |`,
    ),
    "",
    "| Strategy | Fights | Predicted | Real | Residual |",
    "|---|---|---|---|---|",
    ...s.byStrategy.map(
      (c) =>
        `| ${c.strategy} | ${c.fights} | ${pct(c.predicted)} | ${pct(c.real)} | ${pts(c.residual)} |`,
    ),
    "",
    "| Night | Strategy | Fights | Predicted | Real | Residual |",
    "|---|---|---|---|---|---|",
    ...s.byNightStrategy.map(
      (c) =>
        `| ${c.night} | ${c.strategy} | ${c.fights} | ${pct(c.predicted)} | ${pct(c.real)} | ${pts(c.residual)} |`,
    ),
    "",
    `Residuals (predicted minus real): ${pts(s.overall.residual)} overall, mean absolute ${pts(meanAbsResidual(s.byNight))} per night and ${pts(meanAbsResidual(s.byStrategy))} per strategy.`,
  ];
  return `${lines.join("\n")}\n`;
}

/** Model inputs for one fight that don't depend on the model's knobs. */
export type FightSample = {
  power: PlayerPower;
  night: NightDifficulty;
  wallHpMax: number;
  boost: ConsumableBoost;
};

export function fightSample(data: SimData, save: SaveGame): FightSample {
  return {
    power: playerPower(
      data.catalog,
      save.gear,
      DEFAULT_POWER_MODEL,
      talentBonus(data.talents, save.talents),
      talentAbilities(data.talents, save.talents),
    ),
    night: nightFor(data, save.night),
    wallHpMax: save.townWallHpMax,
    boost: carriedBoost(data, save),
  };
}

export type FitSample = FightSample & { won: boolean };

/** Mean log loss of the model's win chances on fight samples. */
export function modelLogLoss(
  samples: readonly FitSample[],
  model: PowerModel,
): number {
  return logLoss(
    samples.map((s) => ({
      night: s.night.night,
      strategy: "",
      tier: "",
      won: s.won,
      predicted: nightPressure(s.power, s.night, s.wallHpMax, model, s.boost)
        .winChance,
    })),
  );
}

export type NumericKnob = Exclude<
  keyof PowerModel,
  "offenceWeight" | "defenceWeight" | "wallWeight"
>;

/**
 * Values tried per knob by `fitPowerModel`. `rangedThreat` is signed: the fit
 * can decide that a night's ranged share makes it harder (reach shoots over
 * the wall) or easier (ranged bodies are cheaper to answer than the line they
 * replace).
 *
 * `steepness` is the sigmoid's slope, so its grid reaches below the old
 * minimum of 1 (0.25 / 0.5 / 0.75): a fit at 1 is no longer an edge of the
 * search. The three `WEIGHT_GRID` ratios stop at 0, so a fit at 0 is the edge
 * again — the negative half (searched on the widened 5 Dec run) did not
 * improve held-out log loss. `exposure` is an exponent that
 * multiplies incoming damage, so it starts from a physical floor of 0 (a
 * negative exponent would say fast kills take more damage) and `atBound`
 * reporting `exposure=0` means the search stopped at that floor.
 */
export const FIT_GRID: Partial<Record<NumericKnob, number[]>> = {
  steepness: [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4, 5, 6, 8],
  crowdAreaWu2: [5000, 10000, 20000, 40000, 80000, 160000, 320000, 640000],
  castStillShare: [0.05, 0.1, 0.2, 0.35, 0.5, 0.75, 1],
  castMovingShare: [0.1, 0.25, 0.5, 0.75, 1],
  // `meleeUptime`, `rangedUptime` and `lifestealUptime` are shares capped at
  // 1, so both edges are physical: a fit at 1 means "always in contact", not
  // "wants to go further". They are deliberately not widened.
  meleeUptime: [0.3, 0.5, 0.65, 0.8, 1],
  rangedUptime: [0.15, 0.3, 0.5, 0.75, 1],
  weaponCrowd: [0, 0.25, 0.5, 1],
  // Exponent on kill time ÷ fight time, multiplying damage taken: 0 (flat
  // threat) is the physical floor, so a fit at 0 is reported by `atBound`.
  exposure: [0, 0.5, 1, 1.5, 2],
  threatScale: [0.02, 0.05, 0.1, 0.2, 0.35, 0.5, 0.75, 1],
  lifestealUptime: [0, 0.25, 0.5, 1],
  crowdControl: [0, 0.3, 0.6, 1],
  graceSec: [10, 20, 30, 45],
  rangedThreat: [-1, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1, 1.5, 2],
};

/**
 * Grid each power-ratio exponent is searched over. The three are fitted as
 * independent coefficients (no simplex, no floor on the wall), because the
 * only thing the data can identify is the log-odds contribution of each
 * ratio: `ln odds = steepness × (o·ln O + d·ln D + w·ln W)`. A coefficient can
 * therefore legitimately fit to 0 — including the wall, which the previous
 * fit held at 0.1 by hand. The grid stops there: the widened 5 Dec run that
 * searched negative weights did not improve held-out log loss, so `atBound`
 * names a weight at 0 as the edge of the search.
 */
export const WEIGHT_GRID = [
  0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.1, 1.2, 1.3, 1.4, 1.5,
  1.6,
];

export const WEIGHT_KNOBS = [
  "offenceWeight",
  "defenceWeight",
  "wallWeight",
] as const;

type WeightKnob = (typeof WEIGHT_KNOBS)[number];

/**
 * The identifiable coefficients: each ratio's contribution to the log-odds of
 * winning. Use these to read the fit (e.g. "wall adds 0.00") rather than the
 * unnormalised exponents.
 */
export function logitCoefficients(
  model: PowerModel,
): Record<WeightKnob, number> {
  return {
    offenceWeight: model.offenceWeight * model.steepness,
    defenceWeight: model.defenceWeight * model.steepness,
    wallWeight: model.wallWeight * model.steepness,
  };
}

export type FitResult = {
  model: PowerModel;
  logLoss: number;
  startLogLoss: number;
  /** Fitted log-odds contribution of each ratio (see `logitCoefficients`). */
  coefficients: Record<WeightKnob, number>;
  /**
   * Knobs the search left on the edge of their grid, as `name=value`. Their
   * best value may lie outside the range searched, so read them as "at least
   * this" rather than as estimates (the 29 Nov 2026 refit ended several here).
   */
  atBound: string[];
};

/** Knobs left on the minimum or maximum of their search grid. */
function knobsAtBound(
  model: PowerModel,
  grid: Partial<Record<NumericKnob, number[]>>,
): string[] {
  const out: string[] = [];
  for (const [knob, values] of Object.entries(grid) as Array<
    [NumericKnob, number[]]
  >) {
    const value = model[knob];
    const lo = Math.min(...values);
    const hi = Math.max(...values);
    if (value === lo || value === hi) out.push(`${knob}=${value}`);
  }
  for (const knob of WEIGHT_KNOBS) {
    // Both ends of the search. The grid stops at 0, so a ratio at 0 or at 1.6
    // is an edge the data did not pull away from.
    if (
      model[knob] === Math.min(...WEIGHT_GRID) ||
      model[knob] === Math.max(...WEIGHT_GRID)
    ) {
      out.push(`${knob}=${model[knob]}`);
    }
  }
  return out;
}

/**
 * Coordinate descent on the model's knobs (each over its `grid` values,
 * the three weights over a simplex), minimising log loss on real fights.
 */
export function fitPowerModel(
  samples: readonly FitSample[],
  start: PowerModel,
  grid: Partial<Record<NumericKnob, number[]>> = FIT_GRID,
  passes = 3,
): FitResult {
  let model = { ...start };
  const startLogLoss = modelLogLoss(samples, model);
  let best = startLogLoss;
  for (let pass = 0; pass < passes; pass++) {
    let improved = false;
    // Independent coefficient search (coordinate descent), not a simplex, so
    // an unused ratio (e.g. the wall) can fit to zero instead of inheriting
    // the weight left over by the others.
    for (const knob of WEIGHT_KNOBS) {
      for (const v of WEIGHT_GRID) {
        const m = { ...model, [knob]: v };
        const ll = modelLogLoss(samples, m);
        if (ll < best - 1e-9) {
          best = ll;
          model = m;
          improved = true;
        }
      }
    }
    for (const [knob, values] of Object.entries(grid) as Array<
      [NumericKnob, number[]]
    >) {
      for (const v of values) {
        const m = { ...model, [knob]: v };
        const ll = modelLogLoss(samples, m);
        if (ll < best - 1e-9) {
          best = ll;
          model = m;
          improved = true;
        }
      }
    }
    if (!improved) break;
  }
  return {
    model,
    logLoss: best,
    startLogLoss,
    coefficients: logitCoefficients(model),
    atBound: knobsAtBound(model, grid),
  };
}

/** One value of a single-knob sweep, with every other knob held at `model`. */
export type KnobSweepRow = {
  value: number;
  fights: number;
  /** Mean log loss at this value (lower is better). */
  logLoss: number;
  /** Log loss minus the first value's (positive = worse). */
  deltaLogLoss: number;
  /** Mean predicted win chance. */
  predicted: number;
  /** Observed win rate. */
  real: number;
};

/**
 * Log loss of one knob's candidate values while every other knob stays where
 * the model put it. A coefficient read from the full coordinate-descent fit
 * can sit on the edge of its grid because the search started there, not
 * because the sample prefers it (`atBound` cannot tell those apart), so the
 * isolation check sweeps the knob alone, on the same fights, and the caller
 * reads the curve rather than the single fitted point.
 */
export function sweepKnob(
  samples: readonly FitSample[],
  model: PowerModel,
  knob: NumericKnob,
  values: readonly number[],
): KnobSweepRow[] {
  const out: KnobSweepRow[] = [];
  let baseline: number | null = null;
  for (const value of values) {
    const m = { ...model, [knob]: value };
    const rows: FightOutcome[] = samples.map((s) => ({
      night: s.night.night,
      strategy: "",
      tier: "",
      won: s.won,
      predicted: nightPressure(s.power, s.night, s.wallHpMax, m, s.boost)
        .winChance,
    }));
    const loss = logLoss(rows);
    baseline ??= loss;
    out.push({
      value,
      fights: rows.length,
      logLoss: loss,
      deltaLogLoss: loss - baseline,
      predicted: rows.length
        ? rows.reduce((a, r) => a + r.predicted, 0) / rows.length
        : 0,
      real: rows.length ? rows.filter((r) => r.won).length / rows.length : 0,
    });
  }
  return out;
}
