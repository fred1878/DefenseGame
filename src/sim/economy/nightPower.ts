import { DEFAULT_POWER_MODEL, type PowerModel } from "./power";

/**
 * What the real fights say each night is worth, and how much of that belongs
 * to each enemy base.
 *
 * The win model prices a night from its HP, damage and counts, so a night's
 * predicted chance is the model's reading of the same wave data the enemies
 * are authored against. The fights give a second reading: the log-odds shift
 * that makes the model's chance match the night's win rate. That shift is one
 * number per night and is well determined (a night has many fights), while a
 * per-enemy value is not: the waves move every class together, so the counts
 * cannot separate one body from another. This module reports both, and says
 * when the second reading does not beat the authored `challengeRating`.
 */

const EPS = 1e-9;
/** Clamp for the fitted log-odds shift: beyond this the sample is degenerate. */
const MAX_OFFSET = 30;
/** 95% normal quantile. */
const Z95 = 1.96;

const clampP = (p: number) => Math.min(1 - 1e-6, Math.max(1e-6, p));
const logit = (p: number) => Math.log(clampP(p) / (1 - clampP(p)));
const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));

/** One replayed fight, as the night fit reads it. */
export type NightFight = {
  night: number;
  predicted: number;
  won: boolean;
};

/** A night's measured difficulty next to the model's. */
export type NightPower = {
  night: number;
  fights: number;
  /** Mean win chance the model gave the night's fights. */
  predicted: number;
  /** Observed win rate on the same fights. */
  real: number;
  /**
   * Log-odds shift that makes the model's chance match the fights:
   * `sigmoid(logit(predicted) + offset)` averaged over the night. Positive
   * means the fights were easier than the model said.
   */
  offset: number;
  /** Standard error of `offset`, from the fit's own information. */
  se: number;
  /**
   * Measured difficulty ÷ the model's: the factor by which the night's
   * totals would have to rise to bring its chance down to the observed rate.
   * 1 = the model agrees; above 1 = harder than it says.
   */
  factor: number;
  factorLo: number;
  factorHi: number;
  /** Sum of `count × challengeRating` on the night (the authored budget). */
  authored: number;
  /** The authored budget scaled by the measured factor (0 when not in the fit). */
  measured: number;
  /**
   * Whether the base fit could use the night. An all-win or all-loss night has
   * no log-odds shift it can read, so it keeps its authored budget in the
   * table and is left out of the ridge.
   */
  inFit: boolean;
};

/** One enemy body's count on one night. */
export type EnemyCount = {
  night: number;
  enemyId: string;
  count: number;
};

/** Authored `challengeRating` per enemy id. */
export type EnemyPrior = Readonly<Record<string, number>>;

/** One base's measured correction to its authored rating. */
export type BasePower = {
  /** Enemy id without its tier suffix (`grunt_t2` → `grunt`). */
  base: string;
  /** Authored rating of the base body (`grunt`, or the lowest tier seen). */
  prior: number;
  /** Correction the fights give the base's authored rating; 1 = agree. */
  correction: number;
  correctionLo: number;
  correctionHi: number;
  /** `prior × correction`, the measured rating. */
  measured: number;
  /** Bodies of this base across the counted nights. */
  bodies: number;
};

/** The night and base readings together, with the fit's own check. */
export type EnemyPower = {
  /** Every measured night; an all-win night keeps its budget but no factor. */
  nights: NightPower[];
  bases: BasePower[];
  /** Log-odds per unit of ln difficulty: `steepness × (o + d + w)`. */
  coupling: number;
  /**
   * Whether the ridge could be identified: at least as many readable nights
   * as bases. Below that the fit is underdetermined and stays at the ratings.
   */
  identified: boolean;
  /** Ridge strength chosen by leave-one-night-out. */
  lambda: number;
  /** LOO error in log space: this fit, and the authored ratings alone. */
  loo: number;
  priorLoo: number;
  /** Nights the base fit used (nights with a budget and a measured factor). */
  counted: number;
};

/**
 * Log-odds change per unit of ln difficulty. A night whose totals all rise by
 * a factor `m` lowers the offence, defence and wall ratios by `m`, so the
 * model's log-odds fall by `steepness × (o + d + w) × ln m`.
 */
export function difficultyCoupling(model: PowerModel): number {
  // `logitCoefficients` (fights.ts) reports these three products; the sum is
  // the whole of the model's log-odds response to a proportional difficulty
  // change, so it is computed here rather than imported as three values.
  return (
    model.steepness *
    (model.offenceWeight + model.defenceWeight + model.wallWeight)
  );
}

/** The score Σ(y − p) at one offset; it falls strictly with the offset. */
function offsetScore(
  list: readonly NightFight[],
  eta: readonly number[],
  offset: number,
): number {
  let score = 0;
  for (let j = 0; j < list.length; j++) {
    score += (list[j]!.won ? 1 : 0) - sigmoid(eta[j]! + offset);
  }
  return score;
}

/**
 * The offset that makes the night's fights match the model, by bisection.
 * Newton diverges here: a night the model called near-certain but split its
 * fights takes a first step of tens of log-odds and oscillates.
 */
function fitOffset(
  list: readonly NightFight[],
  eta: readonly number[],
): number {
  const scoreAt = (offset: number) => offsetScore(list, eta, offset);
  if (scoreAt(-MAX_OFFSET) <= 0) return -MAX_OFFSET;
  if (scoreAt(MAX_OFFSET) >= 0) return MAX_OFFSET;
  let lo = -MAX_OFFSET;
  let hi = MAX_OFFSET;
  for (let i = 0; i < 100; i++) {
    const mid = (lo + hi) / 2;
    if (scoreAt(mid) > 0) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Fisher information of the night's offset: Σ p (1 − p). */
function offsetInformation(
  list: readonly NightFight[],
  eta: readonly number[],
  offset: number,
): number {
  let information = 0;
  for (let j = 0; j < list.length; j++) {
    const p = sigmoid(eta[j]! + offset);
    information += p * (1 - p);
  }
  return information;
}

/**
 * Fit one log-odds shift per night, with the model's own win chance fixed.
 * This is the same maximisation the model's fit does, with the night as the
 * only free parameter: a night with a real win rate above its mean predicted
 * chance gets a positive offset (the model was too hard on it). One parameter
 * per night is determined by that night's fights, not by the campaign's.
 */
export function fitNightPower(
  rows: readonly NightFight[],
  model: PowerModel = DEFAULT_POWER_MODEL,
): NightPower[] {
  const coupling = difficultyCoupling(model);
  if (!(coupling > 0)) return [];
  const byNight = new Map<number, NightFight[]>();
  for (const row of rows) {
    if (!Number.isFinite(row.predicted)) continue;
    const list = byNight.get(row.night) ?? [];
    list.push(row);
    byNight.set(row.night, list);
  }
  const out: NightPower[] = [];
  for (const [night, list] of [...byNight.entries()].sort(
    (a, b) => a[0] - b[0],
  )) {
    const eta = list.map((r) => logit(r.predicted));
    const offset = fitOffset(list, eta);
    const information = offsetInformation(list, eta, offset);
    const se = information > EPS ? 1 / Math.sqrt(information) : Infinity;
    const factor = Math.exp(-offset / coupling);
    out.push({
      night,
      fights: list.length,
      predicted:
        list.reduce((a, r) => a + clampP(r.predicted), 0) / list.length,
      real: list.filter((r) => r.won).length / list.length,
      offset,
      se,
      factor,
      factorLo: Math.exp(-Math.min(MAX_OFFSET, offset + Z95 * se) / coupling),
      factorHi: Math.exp(-Math.max(-MAX_OFFSET, offset - Z95 * se) / coupling),
      authored: 0,
      measured: 0,
      inFit: false,
    });
  }
  return out;
}

const baseOf = (enemyId: string) => enemyId.replace(/_t\d+$/, "");

/** The authored rating of a base: its untiered body, else its lowest tier. */
function basePrior(base: string, prior: EnemyPrior): number {
  if (prior[base] !== undefined) return prior[base]!;
  const ids = Object.keys(prior)
    .filter((id) => baseOf(id) === base)
    .sort();
  return ids.length ? (prior[ids[0]!] ?? 0) : 0;
}

/** Index of the row with the largest |value| in `col`; −1 when it is zero. */
function pivotRow(m: number[][], col: number): number {
  let pivot = col;
  for (let row = col + 1; row < m.length; row++) {
    if (Math.abs(m[row]![col]!) > Math.abs(m[pivot]![col]!)) pivot = row;
  }
  return Math.abs(m[pivot]![col]!) < 1e-12 ? -1 : pivot;
}

/** Subtract `factor` × `pivotRow` from `row`, from column `col` on. */
function subtractRow(
  row: number[],
  pivotRowValues: number[],
  factor: number,
  col: number,
): void {
  for (let j = col; j < row.length; j++) {
    row[j] = row[j]! - factor * pivotRowValues[j]!;
  }
}

/**
 * Gauss-Jordan elimination with partial pivoting on an augmented matrix.
 * Returns the reduced rows, or null when a pivot is (near) zero.
 */
function reduceRows(m: number[][]): number[][] | null {
  const n = m.length;
  const width = m[0]?.length ?? 0;
  for (let col = 0; col < n; col++) {
    const pivot = pivotRow(m, col);
    if (pivot < 0) return null;
    [m[col], m[pivot]] = [m[pivot]!, m[col]!];
    const lead = m[col]![col]!;
    for (let j = col; j < width; j++) m[col]![j] = m[col]![j]! / lead;
    for (let row = 0; row < n; row++) {
      if (row === col) continue;
      const f = m[row]![col]!;
      if (Math.abs(f) < 1e-15) continue;
      subtractRow(m[row]!, m[col]!, f, col);
    }
  }
  return m;
}

/** Solve `A x = b` by Gauss-Jordan with partial pivoting; null if singular. */
function solve(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  const reduced = reduceRows(A.map((row, i) => [...row, b[i]!]));
  return reduced ? reduced.map((row) => row[n]!) : null;
}

/** Inverse of a square matrix (Gauss-Jordan); null if singular. */
function invert(A: number[][]): number[][] | null {
  const n = A.length;
  const reduced = reduceRows(
    A.map((row, i) => [
      ...row,
      ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)),
    ]),
  );
  return reduced ? reduced.map((row) => row.slice(n)) : null;
}

/** Normal equations of the standardised night system, at one ridge value. */
function normalEquations(
  shares: readonly (readonly number[])[],
  y: readonly number[],
  weights: readonly number[],
  lambda: number,
  dims: number,
) {
  const A = Array.from({ length: dims }, () => new Array<number>(dims).fill(0));
  // The penalty pulls each correction toward 1, so its rhs is λ once.
  const b = new Array<number>(dims).fill(lambda);
  for (let n = 0; n < shares.length; n++) {
    const row = shares[n]!;
    const w = weights[n]!;
    for (let i = 0; i < dims; i++) {
      b[i] = b[i]! + w * row[i]! * y[n]!;
      for (let j = 0; j < dims; j++)
        A[i]![j] = A[i]![j]! + w * row[i]! * row[j]!;
    }
  }
  for (let i = 0; i < dims; i++) A[i]![i] = A[i]![i]! + lambda;
  return { A, b };
}

/**
 * Ridge solve with a non-negativity constraint (a negative correction would
 * say a body heals the night). Clamped coefficients are fixed at 0 and the
 * rest refit, which is the active set for this small problem.
 */
function fitCorrections(
  shares: readonly (readonly number[])[],
  y: readonly number[],
  weights: readonly number[],
  lambda: number,
  dims: number,
): number[] {
  const { A, b } = normalEquations(shares, y, weights, lambda, dims);
  const fixed = new Map<number, number>();
  let c = new Array<number>(dims).fill(0);
  for (let pass = 0; pass <= dims; pass++) {
    const free = Array.from({ length: dims }, (_, i) => i).filter(
      (i) => !fixed.has(i),
    );
    c = new Array<number>(dims).fill(0);
    for (const [i, v] of fixed) c[i] = v;
    if (free.length) {
      const Af = free.map((i) => free.map((j) => A[i]![j]!));
      const bf = free.map((j) => {
        let value = b[j]!;
        for (const [i, v] of fixed) value -= A[j]![i]! * v;
        return value;
      });
      const solved = solve(Af, bf);
      if (!solved) break;
      free.forEach((i, k) => {
        c[i] = solved[k]!;
      });
    }
    const negative = free.filter((i) => c[i]! < 0);
    if (!negative.length) break;
    for (const i of negative) fixed.set(i, 0);
  }
  return c;
}

/** Leave-one-night-out error in log space (a factor is multiplicative). */
function looError(
  shares: readonly (readonly number[])[],
  y: readonly number[],
  weights: readonly number[],
  lambda: number,
  dims: number,
): number {
  if (shares.length < 3) return Infinity;
  let sum = 0;
  for (let held = 0; held < shares.length; held++) {
    const keep = shares.map((_, i) => i).filter((i) => i !== held);
    const c = fitCorrections(
      keep.map((i) => shares[i]!),
      keep.map((i) => y[i]!),
      keep.map((i) => weights[i]!),
      lambda,
      dims,
    );
    const predicted = shares[held]!.reduce((a, s, j) => a + s * c[j]!, 0);
    sum +=
      (Math.log(Math.max(EPS, predicted)) -
        Math.log(Math.max(EPS, y[held]!))) **
      2;
  }
  return sum / shares.length;
}

type NightSystem = {
  bases: string[];
  shares: number[][];
  targets: number[];
  weights: number[];
  used: NightPower[];
};

/** One equation per night: the share of its authored budget each base holds. */
function nightSystem(
  nights: readonly NightPower[],
  counts: readonly EnemyCount[],
  prior: EnemyPrior,
  coupling: number,
): NightSystem {
  const bases = [...new Set(counts.map((c) => baseOf(c.enemyId)))].sort();
  const index = new Map(bases.map((b, i) => [b, i]));
  const byNight = new Map<number, EnemyCount[]>();
  for (const c of counts) {
    const list = byNight.get(c.night) ?? [];
    list.push(c);
    byNight.set(c.night, list);
  }
  const shares: number[][] = [];
  const targets: number[] = [];
  const weights: number[] = [];
  const used: NightPower[] = [];
  for (const night of nights) {
    const list = byNight.get(night.night) ?? [];
    let budget = 0;
    for (const c of list)
      budget += Math.max(0, c.count) * (prior[c.enemyId] ?? 0);
    // The table keeps every measured night's budget, even when the fit cannot
    // use the night (an all-win night has no shift to read).
    night.authored = budget;
    if (!Number.isFinite(night.factor) || !(night.se < MAX_OFFSET)) continue;
    if (!(budget > 0)) continue;
    const row = new Array<number>(bases.length).fill(0);
    for (const c of list) {
      const i = index.get(baseOf(c.enemyId));
      if (i === undefined) continue;
      row[i] =
        row[i]! + (Math.max(0, c.count) * (prior[c.enemyId] ?? 0)) / budget;
    }
    // A night's factor is m = exp(−offset / coupling); its error follows the
    // offset's standard error by the delta method.
    const variance = ((night.factor * night.se) / coupling) ** 2;
    shares.push(row);
    targets.push(night.factor);
    weights.push(1 / Math.max(variance, EPS));
    night.measured = budget * night.factor;
    night.inFit = true;
    used.push(night);
  }
  return { bases, shares, targets, weights, used };
}

/**
 * Measure every night's difficulty, then correct each base's authored rating
 * from the counts. The regression is a weighted ridge on the share of each
 * night's authored budget, shrunk toward the authored ratings; `lambda` is
 * chosen by leave-one-night-out, and the report says when it cannot beat the
 * authored ratings alone. Tiers of one base share its correction.
 */
export function measureEnemyPower(
  fights: readonly NightFight[],
  counts: readonly EnemyCount[],
  prior: EnemyPrior,
  model: PowerModel = DEFAULT_POWER_MODEL,
  opts: { lambdas?: readonly number[] } = {},
): EnemyPower {
  const coupling = difficultyCoupling(model);
  const nights = fitNightPower(fights, model);
  if (!(coupling > 0) || !nights.length) {
    return {
      nights,
      bases: [],
      coupling,
      identified: false,
      lambda: 0,
      loo: Infinity,
      priorLoo: Infinity,
      counted: 0,
    };
  }
  const {
    bases,
    shares,
    targets: ys,
    weights,
    used,
  } = nightSystem(nights, counts, prior, coupling);
  // The design's scale is set by the prior, so the mean weight makes the
  // ridge grid independent of the sample size.
  const meanWeight = weights.length
    ? weights.reduce((a, w) => a + w, 0) / weights.length
    : 0;
  const scaledWeights = weights.map((w) =>
    meanWeight > 0 ? w / meanWeight : w,
  );
  const dims = bases.length;
  // One equation a night: with fewer nights than bases the correction is not
  // identified, and a small LOO can still look better than the prior by chance.
  const identified = used.length >= dims;
  const lambdas = opts.lambdas ?? [
    0, 0.003, 0.01, 0.03, 0.1, 0.3, 1, 3, 10, 30, 100,
  ];
  let bestLambda = 1;
  let bestLoo = Infinity;
  for (const lambda of identified ? lambdas : []) {
    const error = looError(shares, ys, scaledWeights, lambda, dims);
    if (error < bestLoo) {
      bestLoo = error;
      bestLambda = lambda;
    }
  }
  const priorLoo = ys.length
    ? ys.reduce((a, y) => a + Math.log(Math.max(EPS, y)) ** 2, 0) / ys.length
    : Infinity;
  const corrections = identified
    ? fitCorrections(shares, ys, scaledWeights, bestLambda, dims)
    : new Array<number>(dims).fill(1);
  // Ridge covariance: σ² (A + λI)⁻¹, with σ² from the weighted residuals.
  const inverse = identified
    ? invert(normalEquations(shares, ys, scaledWeights, bestLambda, dims).A)
    : null;
  let sse = 0;
  for (let n = 0; n < shares.length; n++) {
    const predicted = shares[n]!.reduce(
      (a, s, j) => a + s * corrections[j]!,
      0,
    );
    sse += scaledWeights[n]! * (ys[n]! - predicted) ** 2;
  }
  const varianceScale =
    shares.length > dims ? sse / (shares.length - dims) : sse || 1;
  const rowsOut: BasePower[] = bases.map((base, i) => {
    const c = Math.max(0, corrections[i]!);
    const se =
      inverse && Number.isFinite(inverse[i]![i]!)
        ? Math.sqrt(Math.max(0, varianceScale * inverse[i]![i]!))
        : 0;
    const source = basePrior(base, prior);
    return {
      base,
      prior: source,
      correction: c,
      correctionLo: Math.max(0, c - Z95 * se),
      correctionHi: c + Z95 * se,
      measured: source * c,
      bodies: counts
        .filter((x) => baseOf(x.enemyId) === base)
        .reduce((a, x) => a + Math.max(0, x.count), 0),
    };
  });
  return {
    nights,
    bases: rowsOut,
    coupling,
    identified,
    lambda: bestLambda,
    loo: bestLoo,
    priorLoo,
    counted: used.length,
  };
}

const pct = (x: number) => `${Math.round(100 * x)}%`;
const num = (x: number, digits = 0) =>
  Number.isFinite(x) ? x.toFixed(digits) : "–";
const ci = (lo: number, hi: number) =>
  Number.isFinite(lo) && Number.isFinite(hi)
    ? `${num(lo, 2)}–${num(hi, 2)}`
    : "–";

/** The per-night table: what the fights say each night is worth. */
export function nightPowerMarkdown(power: EnemyPower): string {
  if (!power.nights.length) return "No nights to measure.\n";
  const skipped = power.nights.filter((n) => !n.inFit).length;
  return [
    "| Night | Fights | Predicted | Real | Offset | Factor | 95% CI | Authored budget | Measured budget |",
    "|---|---|---|---|---|---|---|---|---|",
    ...power.nights.map((n) =>
      n.inFit
        ? `| ${n.night} | ${n.fights} | ${pct(n.predicted)} | ${pct(n.real)} | ${n.offset >= 0 ? "+" : ""}${num(n.offset, 2)} | ${num(n.factor, 2)} | ${ci(n.factorLo, n.factorHi)} | ${num(n.authored)} | ${num(n.measured)} |`
        : `| ${n.night} | ${n.fights} | ${pct(n.predicted)} | ${pct(n.real)} | – | – | – | ${num(n.authored)} | – |`,
    ),
    "",
    "Factor is measured difficulty ÷ the model's (above 1 = harder than the model says); the budget columns are the night's `count × challengeRating` sum scaled by it. The offset is the log-odds shift that matches the night's win rate.",
    ...(skipped
      ? [
          `${skipped} of ${power.nights.length} nights won or lost every fight, so the base fit left them out; their authored budget is shown and no factor is read.`,
        ]
      : []),
  ].join("\n");
}

/** The per-base table: the measured correction to the authored ratings. */
export function basePowerMarkdown(power: EnemyPower): string {
  if (!power.bases.length) return "No enemy counts to fit.\n";
  if (power.counted === 0)
    return "No night could be read (every night won or lost every fight, or had no priced budget), so every correction stays at the authored `challengeRating`.\n";
  if (power.counted < 3)
    return `Only ${power.counted} night${power.counted === 1 ? "" : "s"} could be read; a leave-one-night-out check needs 3, so no per-base correction is printed.\n`;
  if (!power.identified)
    return `Only ${power.counted} nights could be read against ${power.bases.length} bases: fewer nights than bases, so the per-base fit is not identified and no correction is printed. Read the night table only.\n`;
  const beatsPrior = power.loo < power.priorLoo;
  return [
    beatsPrior
      ? "The counts carry information the authored ratings do not: the fit's leave-one-night-out error is below the authored-rating baseline."
      : "The counts do not beat the authored ratings alone (leave-one-night-out error is not lower). Read the night table, not the corrections: the waves move every class together, so this sample cannot separate them.",
    "",
    `λ ${power.lambda}; leave-one-night-out log error ${num(power.loo, 3)} (authored ratings ${num(power.priorLoo, 3)}).`,
    "",
    "| Enemy | Authored CR | Correction | 95% CI | Measured CR | Bodies |",
    "|---|---|---|---|---|---|",
    ...[...power.bases]
      .sort((a, b) => b.prior - a.prior)
      .map(
        (b) =>
          `| ${b.base} | ${num(b.prior)} | ${num(b.correction, 2)} | ${ci(b.correctionLo, b.correctionHi)} | ${num(b.measured)} | ${b.bodies} |`,
      ),
    "",
    "Correction is the fights' reading of the body's true power ÷ its authored `challengeRating`; tiers of one base share it. The interval is the ridge fit's own, so a correction whose interval covers 1 is not a finding.",
  ].join("\n");
}
