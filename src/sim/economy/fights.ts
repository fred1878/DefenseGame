import type { SaveGame } from "../../core/save/saveTypes";
import { talentBonus } from "../../talents/talentEffects";
import { talentAbilities } from "../../talents/talentAbilities";
import {
  calibrationSteepness,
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
import { applyProfilePower, profileNoMelee } from "./simulate";
import {
  DEFAULT_WALL_DEFENSE_MODEL,
  wallDefensePower,
  type WallDefenseModel,
} from "./wallDefensePower";

/**
 * Real-fight harness helpers (`npm run sim:fights`): the power model's view
 * of a saved night start, and predicted-vs-real summaries of replayed fights.
 */

/** Potions and bombs the save carries (the fight bot uses them all). */
export function carriedBoost(data: SimData, save: SaveGame): ConsumableBoost {
  return consumableBoost(data.consumables.items, save.consumables);
}

/** Add the save's wall-level defense power to a night boost. */
function withWallDefense(
  data: SimData,
  save: SaveGame,
  boost: ConsumableBoost,
  night: NightDifficulty,
): ConsumableBoost {
  return {
    ...boost,
    wallDefense: wallDefensePower(
      data.wallDefenses,
      save.buildings.wall ?? 0,
      night,
      save.townWallHpMax,
      undefined,
      save.wallDefenseChoices,
    ),
  };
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
  strategy?: string,
): NightPressure {
  const base = playerPower(
    data.catalog,
    save.gear,
    model,
    talentBonus(data.talents, save.talents),
    talentAbilities(data.talents, save.talents),
    save.spellBar.slots,
    save.night,
  );
  const power = applyProfilePower(base, profileNoMelee(strategy ?? ""));
  const night = nightFor(data, save.night);
  return nightPressure(
    power,
    night,
    save.townWallHpMax,
    model,
    withWallDefense(data, save, carriedBoost(data, save), night),
    strategy,
  );
}

/**
 * Player power with the save's own bar, which is the bar the game replays
 * (its active page). `savePressure` prices the starting bar, so a replay that
 * changes the bar has to read this one to see the change.
 */
export function saveBarPower(
  data: SimData,
  save: SaveGame,
  model: PowerModel = DEFAULT_POWER_MODEL,
  strategy?: string,
): PlayerPower {
  const base = playerPower(
    data.catalog,
    save.gear,
    model,
    talentBonus(data.talents, save.talents),
    talentAbilities(data.talents, save.talents),
    save.spellBar.slots,
    save.night,
  );
  return applyProfilePower(base, profileNoMelee(strategy ?? ""));
}

/**
 * One enemy id's real-fight telemetry (`npm run sim:fights`): bodies that
 * appeared, attacks that removed player HP, HP removed from the night wall and
 * the summed game seconds those bodies were on the map. A blocked (aegis) hit
 * removes no HP and is not counted, the same rule `castTally.taken` uses.
 */
export type EnemyTallyRow = {
  spawned: number;
  hits: number;
  playerDamage: number;
  wallDamage: number;
  aliveSec: number;
};

/** Per-enemy telemetry of one replayed fight, keyed by enemy id. */
export type EnemyTally = Record<string, EnemyTallyRow>;

/** One replayed fight: what the model said and what happened. */
export type FightOutcome = {
  night: number;
  strategy: string;
  tier: string;
  predicted: number;
  won: boolean;
  /**
   * What ended a lost fight, from the fight's last frame: the wall fell or the
   * player died. Absent when the row has no last frame (older runs) or the
   * fight was won. A model with one win chance per night cannot tell these
   * apart, so `summarizeFights` reads the two separately.
   */
  endedOn?: "wall" | "player";
  /** Perturbation label of a `sim:fights -- perturb` variant; absent otherwise. */
  variant?: string;
  /** The unperturbed save a variant was replayed from, for the paired read. */
  source?: string;
  /** Repeat number of a replayed save (`--repeats`): 1, 2, ...; absent on old rows. */
  rep?: number;
  /** Game seconds of a fixed-step fight; wall seconds on real-time runs. */
  seconds?: number;
  /** Mean enemies alive over the sampled seconds; absent when nothing traced. */
  alive?: number;
  /** Damage the player's own weapon and spells dealt (the fight tally). */
  damage?: number;
  /** The fixed-step fight hit its time cap and was recorded as a loss. */
  timedOut?: boolean;
  /** Per-enemy telemetry; absent on runs recorded before it existed. */
  enemies?: EnemyTally;
};

/** How many fights were read, and why the others were dropped. */
export type FightQuality = {
  /** Rows the run recorded. */
  total: number;
  /** Rows scored: no invalidating telemetry. */
  kept: number;
  /** Rows dropped before scoring, by reason. */
  dropped: Record<InvalidReason, number>;
};

/** Telemetry that says a recorded fight was not a fight. */
export type InvalidReason = "timeout" | "no-enemies" | "no-damage" | "instant";

/** A win this fast is a spawn or collision bug, not a fight. */
const INSTANT_WIN_SEC = 2;

/**
 * Why a recorded row cannot be read as a fight, or null when it can. The
 * harness records telemetry the model does not score, so a broken fight (the
 * time cap hit, no enemies ever on the map, a win with nothing dealt, a win
 * in under two seconds) would otherwise count as a win and inflate the real
 * rate. Only telemetry the row carries is read: an older run without it is
 * kept.
 */
export function invalidReason(r: FightOutcome): InvalidReason | null {
  if (r.timedOut) return "timeout";
  if (r.alive === 0) return "no-enemies";
  if (r.won && r.damage !== undefined && r.damage <= 0) return "no-damage";
  if (r.won && r.seconds !== undefined && r.seconds < INSTANT_WIN_SEC)
    return "instant";
  return null;
}

/** The rows a summary may score (drops everything `invalidReason` names). */
export function validFights(rows: readonly FightOutcome[]): FightOutcome[] {
  return rows.filter((r) => invalidReason(r) === null);
}

const INVALID_REASONS: InvalidReason[] = [
  "timeout",
  "no-enemies",
  "no-damage",
  "instant",
];

/** Recorded vs read fights, with a count per drop reason. */
export function fightQuality(rows: readonly FightOutcome[]): FightQuality {
  const dropped: Record<InvalidReason, number> = {
    timeout: 0,
    "no-enemies": 0,
    "no-damage": 0,
    instant: 0,
  };
  let kept = 0;
  for (const r of rows) {
    const why = invalidReason(r);
    if (why) dropped[why] += 1;
    else kept += 1;
  }
  return { total: rows.length, kept, dropped };
}

/** Options for a bootstrap interval; fixed defaults so a report reproduces. */
export type IntervalOptions = {
  resamples?: number;
  seed?: number;
  confidence?: number;
};

/** A percentile bootstrap interval. */
export type Interval = {
  lo: number;
  hi: number;
  confidence: number;
};

/** mulberry32: a small deterministic PRNG, so a seeded report repeats. */
function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Percentile bootstrap of a statistic over rows, resampling fights with
 * replacement. The point is to read a log-loss difference (or a residual)
 * as sampling noise or not: 1,260 fights put a 95% interval of about ±0.03
 * log loss around a model, so a 0.011 "win" for one knob is not one.
 * Deterministic for a seed so a committed report can be reproduced, and
 * `null` when there is nothing to resample.
 */
export function bootstrapInterval<T>(
  rows: readonly T[],
  stat: (sample: readonly T[]) => number,
  opts: IntervalOptions = {},
): Interval | null {
  const n = rows.length;
  const resamples = opts.resamples ?? 2000;
  if (!n || resamples <= 0) return null;
  const random = seededRandom(opts.seed ?? 1);
  const confidence = opts.confidence ?? 0.95;
  const values: number[] = [];
  const sample = new Array<T>(n);
  for (let b = 0; b < resamples; b++) {
    for (let i = 0; i < n; i++) sample[i] = rows[Math.floor(random() * n)]!;
    const v = stat(sample);
    if (Number.isFinite(v)) values.push(v);
  }
  if (!values.length) return null;
  values.sort((a, b) => a - b);
  const at = (q: number) =>
    values[
      Math.min(values.length - 1, Math.max(0, Math.floor(q * values.length)))
    ]!;
  const tail = (1 - confidence) / 2;
  return { lo: at(tail), hi: at(1 - tail), confidence };
}

/** Bootstrap interval of the mean log loss on these rows. */
export function logLossInterval(
  rows: readonly FightOutcome[],
  opts: IntervalOptions = {},
): Interval | null {
  return bootstrapInterval(rows, logLoss, opts);
}

/** Bootstrap interval of the Brier score on these rows. */
export function brierInterval(
  rows: readonly FightOutcome[],
  opts: IntervalOptions = {},
): Interval | null {
  return bootstrapInterval(rows, brierScore, opts);
}

/**
 * Bootstrap interval of a paired difference: the same fights resampled once
 * and scored both ways, so the intervals cover the difference itself rather
 * than two independent intervals that happen to overlap. `first` and
 * `second` are index-aligned (the same fights in the same order).
 */
export function pairedDifferenceInterval(
  first: readonly FightOutcome[],
  second: readonly FightOutcome[],
  opts: IntervalOptions = {},
): Interval | null {
  const n = Math.min(first.length, second.length);
  if (!n) return null;
  const pairs = Array.from(
    { length: n },
    (_, i) => [first[i]!, second[i]!] as const,
  );
  return bootstrapInterval(
    pairs,
    (sample) =>
      logLoss(sample.map(([a]) => a)) - logLoss(sample.map(([, b]) => b)),
    opts,
  );
}

/**
 * Percentile bootstrap that resamples whole clusters (for example one source
 * save and all its repeats) with replacement. Repeated fights of one save
 * share that save and its rolls, so they are not independent: resampling
 * fights one at a time would read N repeats as N independent saves and make
 * the interval too narrow.
 */
export function clusterBootstrapInterval<T>(
  rows: readonly T[],
  clusterOf: (row: T) => string,
  stat: (sample: readonly T[]) => number,
  opts: IntervalOptions = {},
): Interval | null {
  if (!rows.length) return null;
  const clusters = new Map<string, T[]>();
  for (const r of rows) {
    const id = clusterOf(r);
    const list = clusters.get(id) ?? [];
    list.push(r);
    clusters.set(id, list);
  }
  return bootstrapInterval(
    [...clusters.values()],
    (sample) => stat(sample.flat()),
    opts,
  );
}

export type FightCell = {
  fights: number;
  wins: number;
  lost: number;
  /** Lost fights whose last frame had the wall at or below 0 HP. */
  wallLosses: number;
  /** Lost fights whose last frame had the player at or below 0 HP. */
  playerLosses: number;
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
  const lost = rows.length - wins;
  const wallLosses = rows.filter((r) => !r.won && r.endedOn === "wall").length;
  const playerLosses = rows.filter(
    (r) => !r.won && r.endedOn === "player",
  ).length;
  const predicted = rows.length
    ? rows.reduce((a, r) => a + r.predicted, 0) / rows.length
    : 0;
  const real = rows.length ? wins / rows.length : 0;
  return {
    fights: rows.length,
    wins,
    lost,
    wallLosses,
    playerLosses,
    predicted,
    real,
    residual: predicted - real,
  };
}

/**
 * The columns `findRegimeShift` reads: a night's losses, how many of them
 * ended with the wall gone, and its real win rate. `FightCell` carries all of
 * them; so does a night built from fit samples, which record the loss cause
 * but have no prediction to score.
 */
export type RegimeNight = {
  night: number;
  lost: number;
  wallLosses: number;
  real: number;
};

/** Share of a night's lost fights that ended with the wall gone. */
export function wallLossShare(c: RegimeNight): number {
  return c.lost ? c.wallLosses / c.lost : 0;
}

/** The two regimes a night-on-night shift in the loss cause splits off. */
export type RegimeShift = {
  /** Last night of the first regime. */
  before: number;
  /** First night of the second regime. */
  after: number;
  wallShareBefore: number;
  wallShareAfter: number;
  realBefore: number;
  realAfter: number;
};

/**
 * The adjacent pair of nights where what ends a lost fight changes most: the
 * shift in the wall's share of losses. A campaign whose difficulty ramps
 * smoothly does not move that share, so a night that starts knocking walls
 * down is a change in what the night tests (survivability → clear speed)
 * rather than a harder version of the same test. `report` splits the
 * strategies there, because a single win chance per night cannot express it.
 * Nights with fewer than three losses on either side are skipped (one loss
 * would read as a 100% share), and no shift is reported when the largest
 * move is no move at all.
 */
export function findRegimeShift(
  byNight: readonly RegimeNight[],
): RegimeShift | null {
  let best: RegimeShift | null = null;
  for (let i = 1; i < byNight.length; i++) {
    const a = byNight[i - 1]!;
    const b = byNight[i]!;
    if (a.lost < 3 || b.lost < 3) continue;
    const move = wallLossShare(b) - wallLossShare(a);
    const widest = best
      ? Math.abs(best.wallShareAfter - best.wallShareBefore)
      : -1;
    if (Math.abs(move) > widest) {
      best = {
        before: a.night,
        after: b.night,
        wallShareBefore: wallLossShare(a),
        wallShareAfter: wallLossShare(b),
        realBefore: a.real,
        realAfter: b.real,
      };
    }
  }
  return best && best.wallShareAfter !== best.wallShareBefore ? best : null;
}

/** z of the change in win rate between two cells (pooled proportion). */
function proportionZ(a: FightCell, b: FightCell): number {
  if (!a.fights || !b.fights) return 0;
  const p = (a.wins + b.wins) / (a.fights + b.fights);
  const se = Math.sqrt(p * (1 - p) * (1 / a.fights + 1 / b.fights));
  return se ? (b.real - a.real) / se : 0;
}

/** One strategy's record on either side of a `RegimeShift`. */
export type RegimeRow = {
  strategy: string;
  before: FightCell;
  after: FightCell;
  /** Change in real win rate across the shift. */
  deltaReal: number;
  /** z of that change; −2 is a step down, not a place in the ranking. */
  z: number;
};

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
  /** Where the loss cause steps, or null when it does not move. */
  regimeShift: RegimeShift | null;
  /** Each strategy on either side of the shift, worst z first. */
  byRegime: RegimeRow[];
  /** 95% interval of the mean log loss (null for no fights). */
  logLossInterval: Interval | null;
  /** 95% interval of the Brier score (null for no fights). */
  brierInterval: Interval | null;
  /** Recorded vs read fights, and why the rest were dropped. */
  quality: FightQuality;
};

/** Predicted vs real win rates overall, per night, per strategy and per both. */
export function summarizeFights(
  rows: readonly FightOutcome[],
  opts: IntervalOptions = {},
): FightSummary {
  // Rows whose telemetry says the fight did not happen are dropped before
  // scoring: a bot regression or a time cap would otherwise read as a win.
  const read = validFights(rows);
  const nights = [...groupBy(read, (r) => r.night)].sort((a, b) => a[0] - b[0]);
  const strategies = [...groupBy(read, (r) => r.strategy)].sort((a, b) =>
    a[0].localeCompare(b[0]),
  );
  const byNight = nights.map(([night, list]) => ({ night, ...cell(list) }));
  const shift = findRegimeShift(byNight);
  return {
    quality: fightQuality(rows),
    logLossInterval: logLossInterval(read, opts),
    brierInterval: brierInterval(read, opts),
    fights: read.length,
    logLoss: logLoss(read),
    brier: brierScore(read),
    overall: cell(read),
    byNight,
    byStrategy: strategies.map(([strategy, list]) => ({
      strategy,
      ...cell(list),
    })),
    byNightStrategy: nights.flatMap(([night, list]) =>
      [...groupBy(list, (r) => r.strategy)]
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([strategy, l]) => ({ night, strategy, ...cell(l) })),
    ),
    regimeShift: shift,
    byRegime: shift
      ? strategies
          .map(([strategy, list]) => {
            const before = cell(list.filter((r) => r.night <= shift.before));
            const after = cell(list.filter((r) => r.night >= shift.after));
            return {
              strategy,
              before,
              after,
              deltaReal: after.real - before.real,
              z: proportionZ(before, after),
            };
          })
          .filter((r) => r.before.fights > 0 && r.after.fights > 0)
          .sort((a, b) => a.z - b.z)
      : [],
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
  const shift = s.regimeShift;
  const causes = s.byNight.some((c) => c.wallLosses + c.playerLosses > 0);
  const unknown = s.byNight.some((c) => c.lost > c.wallLosses + c.playerLosses);
  const ci = (i: Interval | null) =>
    i
      ? ` (${Math.round(i.confidence * 100)}% CI ${i.lo.toFixed(3)}–${i.hi.toFixed(3)})`
      : "";
  const dropped = INVALID_REASONS.filter((why) => s.quality.dropped[why] > 0);
  const label: Record<InvalidReason, string> = {
    timeout: "hit the time cap",
    "no-enemies": "had no enemies on the map",
    "no-damage": "won without dealing damage",
    instant: `won in under ${INSTANT_WIN_SEC} s`,
  };
  const lines = [
    `Fights: ${s.fights}. Predicted ${pct(s.overall.predicted)}, real ${s.overall.fights ? pct(s.overall.real) : "–"}. Log loss ${s.logLoss.toFixed(3)}${ci(s.logLossInterval)}, Brier ${s.brier.toFixed(3)}${ci(s.brierInterval)}.`,
    ...(dropped.length
      ? [
          `Dropped ${s.quality.total - s.quality.kept} of ${s.quality.total} recorded fights before scoring: ${dropped.map((why) => `${s.quality.dropped[why]} ${label[why]}`).join(", ")}.`,
          "",
        ]
      : []),
    "",
    "| Night | Fights | Predicted | Real | Residual |",
    "|---|---|---|---|---|",
    ...s.byNight.map(
      (c) =>
        `| ${c.night} | ${c.fights} | ${pct(c.predicted)} | ${pct(c.real)} | ${pts(c.residual)} |`,
    ),
    ...(causes
      ? [
          "",
          "| Night | Losses | Wall fell | Player died |",
          "|---|---|---|---|",
          ...s.byNight.map(
            (c) =>
              `| ${c.night} | ${c.lost} | ${c.wallLosses} | ${c.playerLosses} |`,
          ),
          ...(unknown
            ? [
                "",
                "Losses with neither side at 0 HP on the last frame (a capped night) count in Losses only.",
              ]
            : []),
        ]
      : []),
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
    ...(shift
      ? [
          `Regime shift at ${shift.before} → ${shift.after}: the wall's share of losses moves ${pct(shift.wallShareBefore)} → ${pct(shift.wallShareAfter)} while the real win rate moves ${pct(shift.realBefore)} → ${pct(shift.realAfter)}.`,
          "",
          "| Strategy | Before | After | Δ | z |",
          "|---|---|---|---|---|",
          ...s.byRegime.map(
            (r) =>
              `| ${r.strategy} | ${pct(r.before.real)} | ${pct(r.after.real)} | ${pts(r.deltaReal)} | ${r.z.toFixed(1)} |`,
          ),
          "",
        ]
      : []),
    `Residuals (predicted minus real): ${pts(s.overall.residual)} overall, mean absolute ${pts(meanAbsResidual(s.byNight))} per night and ${pts(meanAbsResidual(s.byStrategy))} per strategy.`,
  ];
  return `${lines.join("\n")}\n`;
}

/** A win-rate trend over the campaign's nights. */
export type NightTrend = {
  fights: number;
  firstNight: number;
  lastNight: number;
  /** Win-rate change per night, in win-chance points (100 = every fight). */
  slope: number;
  /** Standard error of `slope`, in points; null for fewer than 3 fights. */
  se: number | null;
};

/** Least-squares slope of `points` (`y` over `x`), with its standard error. */
function leastSquares(points: readonly { x: number; y: number }[]): {
  slope: number;
  se: number | null;
} {
  const n = points.length;
  if (!n) return { slope: 0, se: null };
  let meanX = 0;
  let meanY = 0;
  for (const p of points) {
    meanX += p.x;
    meanY += p.y;
  }
  meanX /= n;
  meanY /= n;
  let sxx = 0;
  let sxy = 0;
  for (const p of points) {
    const dx = p.x - meanX;
    sxx += dx * dx;
    sxy += dx * (p.y - meanY);
  }
  if (sxx <= 0) return { slope: 0, se: null };
  const slope = sxy / sxx;
  if (n < 3) return { slope, se: null };
  let sse = 0;
  for (const p of points) {
    const fit = meanY + slope * (p.x - meanX);
    sse += (p.y - fit) ** 2;
  }
  return { slope, se: Math.sqrt(sse / (n - 2) / sxx) };
}

/**
 * Per-enemy real-fight table: what each body did over the fights it appeared
 * in, next to its authored challenge price. `Damage per alive s` is the player
 * and wall damage it dealt over the game seconds it stood, so a body that is
 * cheap to answer but shoots over the wall reads differently from one that
 * only walks into melee. Empty when no row carries the tally.
 */
export function enemyPowerMarkdown(rows: readonly FightOutcome[]): string {
  type Acc = { fights: number } & EnemyTallyRow;
  const acc = new Map<string, Acc>();
  for (const row of rows) {
    if (!row.enemies) continue;
    for (const [defId, tally] of Object.entries(row.enemies)) {
      const a = acc.get(defId) ?? {
        fights: 0,
        spawned: 0,
        hits: 0,
        playerDamage: 0,
        wallDamage: 0,
        aliveSec: 0,
      };
      a.fights += 1;
      a.spawned += tally.spawned;
      a.hits += tally.hits;
      a.playerDamage += tally.playerDamage;
      a.wallDamage += tally.wallDamage;
      a.aliveSec += tally.aliveSec;
      acc.set(defId, a);
    }
  }
  if (!acc.size) return "";
  const per = (value: number, by: number) => (by > 0 ? value / by : 0);
  const one = (value: number) => value.toFixed(1);
  const sorted = [...acc.entries()].sort(
    (a, b) =>
      b[1].playerDamage +
      b[1].wallDamage -
      (a[1].playerDamage + a[1].wallDamage),
  );
  return [
    "| Enemy | Fights | Bodies | Player hits/body | Player dmg/body | Wall dmg/body | Mean alive s | Damage per alive s |",
    "|---|---|---|---|---|---|---|---|",
    ...sorted.map(([defId, a]) => {
      const dmgPerSec = per(a.playerDamage + a.wallDamage, a.aliveSec);
      return `| ${defId} | ${a.fights} | ${a.spawned} | ${one(per(a.hits, a.spawned))} | ${one(per(a.playerDamage, a.spawned))} | ${one(per(a.wallDamage, a.spawned))} | ${one(per(a.aliveSec, a.spawned))} | ${one(dmgPerSec)} |`;
    }),
  ].join("\n");
}

/**
 * The real win rate's slope over nights, in win-chance points per night. The
 * campaign's difficulty ramp is this slope; a perturbation that changes one
 * input should move the slope, not just the level, if the input matters more
 * on the harder nights. `report` prints it both on its own and paired against
 * the baseline save.
 */
export function nightTrend(
  rows: readonly { night: number; won: boolean }[],
): NightTrend {
  if (!rows.length) {
    return { fights: 0, firstNight: 0, lastNight: 0, slope: 0, se: null };
  }
  const nights = rows.map((r) => r.night);
  const trend = leastSquares(
    rows.map((r) => ({ x: r.night, y: r.won ? 1 : 0 })),
  );
  return {
    fights: rows.length,
    firstNight: Math.min(...nights),
    lastNight: Math.max(...nights),
    slope: trend.slope * 100,
    se: trend.se === null ? null : trend.se * 100,
  };
}

/**
 * Key of one replayed fight: its source save id and repeat number. Repeats of
 * the same save are different fights with different fixed-step seeds, so a
 * variant pairs with the baseline fight of the same save and repeat.
 */
export function fightPairKey(source: string, rep?: number): string {
  return `${source}#${rep ?? 1}`;
}

/**
 * The win-rate slope of a perturbed replay next to the same save's baseline,
 * paired save by save: the same snapshot (and fixed-step seed) is played with
 * one input changed, so the difference in wins is the input's own effect and
 * its slope over nights says whether that effect grows with difficulty.
 */
export type PairedTrend = {
  pairs: number;
  /** Win-rate change per night against the baseline, in win-chance points. */
  slope: number;
  /** Standard error of `slope`, in points; null for fewer than 3 pairs. */
  se: number | null;
  /** Saves the variant won that the baseline lost, and the reverse. */
  won: number;
  lost: number;
};

function pairedTrend(
  rows: readonly FightOutcome[],
  baselineWins: ReadonlyMap<string, boolean>,
): PairedTrend | null {
  const points: Array<{ x: number; y: number }> = [];
  let won = 0;
  let lost = 0;
  for (const r of rows) {
    if (!r.source) continue;
    const base = baselineWins.get(fightPairKey(r.source, r.rep));
    if (base === undefined) continue;
    const diff = (r.won ? 1 : 0) - (base ? 1 : 0);
    if (diff > 0) won += 1;
    if (diff < 0) lost += 1;
    points.push({ x: r.night, y: diff });
  }
  if (!points.length) return null;
  const trend = leastSquares(points);
  return {
    pairs: points.length,
    slope: trend.slope * 100,
    se: trend.se === null ? null : trend.se * 100,
    won,
    lost,
  };
}

/** One `sim:fights -- perturb` variant's win rates. */
export type Perturbation = {
  variant: string;
  fights: number;
  /** Observed win rate. */
  real: number;
  trend: NightTrend;
  /** Real win rate per night, nights ascending. */
  byNight: Array<{ night: number; fights: number; real: number }>;
  /**
   * The same saves' paired comparison with the baseline; null unless the
   * baseline replayed every source save (otherwise it compares two fights).
   */
  paired: PairedTrend | null;
};

export type PerturbationSummary = {
  baseline: Perturbation;
  /** The other variants, sorted by label. */
  variants: Perturbation[];
  /**
   * Baseline saves that replayed the way the source run played them. Fewer
   * than all of them means a replayed save is not the same fight again, so a
   * paired slope compares two different fights and understates its error.
   */
  reproduced: { agree: number; total: number };
};

/**
 * One-covariate replay summary: the win rate, its slope over nights and the
 * paired change, per variant next to the baseline. Only rows from `sim:fights
 * -- perturb` carry a variant; ordinary replays summarise as the baseline.
 * `source` is the run's own result per save: the baseline's pairs are only
 * reported when it reproduced every one of them, because a save that replays
 * as a different fight makes the paired slope a comparison of two fights.
 * Returns null when no baseline rows are present.
 */
/**
 * The save a row played, as both the source run and its replay label it: the
 * night, the build, the power tier and the repeat. The build has to be in the
 * key, because a run with more than one strategy has several fights per night
 * and tier: keyed by night and tier alone, the last row written stood for all
 * of them and every other build was scored against a stranger's outcome. Only
 * repeat 1 replays the source fight; later repeats use other fixed-step seeds,
 * so they are new fights and are not checked as reproductions.
 */
const sourceKey = (r: FightOutcome): string =>
  `${r.night}/${r.strategy}/${r.tier}#${r.rep ?? 1}`;

export function summarizePerturbations(
  rows: readonly FightOutcome[],
  baseline = "baseline",
  source: readonly FightOutcome[] = [],
): PerturbationSummary | null {
  const groups = groupBy(rows, (r) => r.variant ?? baseline);
  const base = groups.get(baseline);
  if (!base?.length) return null;
  const baselineWins = new Map<string, boolean>();
  for (const r of base)
    if (r.source) baselineWins.set(fightPairKey(r.source, r.rep), r.won);
  const forecast = (variant: string, list: FightOutcome[]): Perturbation => {
    const wins = list.filter((r) => r.won).length;
    const nights = [...groupBy(list, (r) => r.night)].sort(
      (a, b) => a[0] - b[0],
    );
    return {
      variant,
      fights: list.length,
      real: wins / list.length,
      trend: nightTrend(list),
      byNight: nights.map(([night, l]) => ({
        night,
        fights: l.length,
        real: l.filter((r) => r.won).length / l.length,
      })),
      paired: variant === baseline ? null : pairedTrend(list, baselineWins),
    };
  };
  const sourceWins = new Map<string, boolean>();
  for (const r of source) sourceWins.set(sourceKey(r), r.won);
  const reproduced = { agree: 0, total: 0 };
  for (const r of base) {
    const won = sourceWins.get(sourceKey(r));
    if (won === undefined) continue;
    reproduced.total += 1;
    if (won === r.won) reproduced.agree += 1;
  }
  // Paired slopes need the baseline to be the same fight again on every
  // save: until then they compare two fights and are not a clean read.
  const exact = reproduced.total > 0 && reproduced.agree === reproduced.total;
  return {
    baseline: forecast(baseline, base),
    variants: [...groups.entries()]
      .filter(([variant]) => variant !== baseline)
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([variant, list]) => {
        const p = forecast(variant, list);
        return exact ? p : { ...p, paired: null };
      }),
    reproduced,
  };
}

/** Baseline win per source save and repeat, for the paired enemy-grid read. */
export function baselineWinsByFight(
  rows: readonly FightOutcome[],
): Map<string, boolean> {
  const wins = new Map<string, boolean>();
  for (const r of rows) {
    if ((r.variant ?? "baseline") === "baseline" && r.source)
      wins.set(fightPairKey(r.source, r.rep), r.won);
  }
  return wins;
}

/**
 * One variant's paired replays: each fight next to the baseline fight of the
 * same source save and repeat. `source` is the save id alone, the cluster key
 * the bootstrap resamples.
 */
export function variantPairs(
  rows: readonly FightOutcome[],
  name: string,
  baseline: ReadonlyMap<string, boolean>,
): Array<{ base: boolean; variant: boolean; source: string }> {
  const pairs: Array<{ base: boolean; variant: boolean; source: string }> = [];
  for (const r of rows) {
    if (r.variant !== name || !r.source) continue;
    const base = baseline.get(fightPairKey(r.source, r.rep));
    if (base === undefined) continue;
    pairs.push({ base, variant: r.won, source: r.source });
  }
  return pairs;
}

/** Variant wins per source save and repeat, for the paired pair/single read. */
export function variantWinsByFight(
  rows: readonly FightOutcome[],
): Map<string, Map<string, boolean>> {
  const maps = new Map<string, Map<string, boolean>>();
  for (const r of rows) {
    if (!r.variant || !r.source) continue;
    let wins = maps.get(r.variant);
    if (!wins) {
      wins = new Map();
      maps.set(r.variant, wins);
    }
    wins.set(fightPairKey(r.source, r.rep), r.won);
  }
  return maps;
}

/** Model inputs for one fight that don't depend on the model's knobs. */
export type FightSample = {
  power: PlayerPower;
  night: NightDifficulty;
  wallHpMax: number;
  boost: ConsumableBoost;
  /** The build or strategy the save belongs to, for its calibration offset. */
  strategy?: string;
};

export function fightSample(
  data: SimData,
  save: SaveGame,
  strategy?: string,
): FightSample {
  const night = nightFor(data, save.night);
  const base = playerPower(
    data.catalog,
    save.gear,
    DEFAULT_POWER_MODEL,
    talentBonus(data.talents, save.talents),
    talentAbilities(data.talents, save.talents),
    save.spellBar.slots,
    save.night,
  );
  return {
    power: applyProfilePower(base, profileNoMelee(strategy ?? "")),
    night,
    wallHpMax: save.townWallHpMax,
    boost: withWallDefense(data, save, carriedBoost(data, save), night),
    ...(strategy !== undefined ? { strategy } : {}),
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
      predicted: nightPressure(
        s.power,
        s.night,
        s.wallHpMax,
        model,
        s.boost,
        s.strategy,
      ).winChance,
    })),
  );
}

/** A fitted log-odds calibration layer: one offset per night and strategy. */
type CalibrationFit = {
  nights: Record<string, number>;
  strategies: Record<string, number>;
  /** Train log loss before the offsets. */
  startLogLoss: number;
  /** Train log loss with the offsets. */
  logLoss: number;
  nightLambda: number;
  strategyLambda: number;
};

type CalibrationOptions = {
  /** Ridge penalty on each night offset (prior precision in log-odds). */
  nightLambda?: number;
  /** Ridge penalty on each strategy offset. */
  strategyLambda?: number;
  /** Fit only strategy offsets and leave every night offset at 0. */
  skipNights?: boolean;
  /** Coordinate-descent sweeps over all nights and strategies. */
  passes?: number;
};

const CALIBRATION_MAX_OFFSET = 30;

const clampProbability = (p: number) => Math.min(1 - 1e-6, Math.max(1e-6, p));
const logit = (p: number) =>
  Math.log(clampProbability(p) / (1 - clampProbability(p)));
const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));

/** A plain model with both calibration maps removed. */
function withoutOffsets(model: PowerModel): PowerModel {
  return { ...model, nightOffsets: {}, strategyOffsets: {} };
}

/** Linear interpolation across interior night gaps in an offset table. */
function interpolateNightOffsets(
  offsets: Readonly<Record<string, number>>,
): Record<string, number> {
  const keys = Object.keys(offsets)
    .map(Number)
    .filter((n) => Number.isFinite(n))
    .sort((a, b) => a - b);
  const out: Record<string, number> = { ...offsets };
  for (let i = 1; i < keys.length; i++) {
    const lo = keys[i - 1]!;
    const hi = keys[i]!;
    if (hi <= lo + 1) continue;
    const a = offsets[String(lo)]!;
    const b = offsets[String(hi)]!;
    for (let night = lo + 1; night < hi; night++) {
      const share = (night - lo) / (hi - lo);
      out[String(night)] = a + (b - a) * share;
    }
  }
  return out;
}

function indexCalibrationSamples(
  nights: readonly string[],
  strategies: readonly string[],
  skipNights: boolean,
): {
  nights: Map<string, number[]>;
  strategies: Map<string, number[]>;
} {
  const nightIndex = new Map<string, number[]>();
  const strategyIndex = new Map<string, number[]>();
  for (let i = 0; i < nights.length; i++) {
    const nk = nights[i]!;
    if (!skipNights) {
      const nl = nightIndex.get(nk) ?? [];
      nl.push(i);
      nightIndex.set(nk, nl);
    }
    const sk = strategies[i]!;
    if (!sk) continue;
    const sl = strategyIndex.get(sk) ?? [];
    sl.push(i);
    strategyIndex.set(sk, sl);
  }
  return { nights: nightIndex, strategies: strategyIndex };
}

function updateCalibrationGroup(
  samples: readonly FitSample[],
  eta: number[],
  rows: readonly number[],
  current: number,
  lambda: number,
  scales: readonly number[],
): number {
  let offset = current;
  for (let iter = 0; iter < 25; iter++) {
    let score = 0;
    let information = 0;
    for (const i of rows) {
      const p = sigmoid(eta[i]!);
      const scale = scales[i]!;
      score += ((samples[i]!.won ? 1 : 0) - p) * scale;
      information += p * (1 - p) * scale * scale;
    }
    score -= lambda * offset;
    information += lambda;
    if (!(information > 0)) break;
    const next = Math.min(
      CALIBRATION_MAX_OFFSET,
      Math.max(-CALIBRATION_MAX_OFFSET, offset + score / information),
    );
    const delta = next - offset;
    if (Math.abs(delta) < 1e-10) break;
    offset = next;
    for (const i of rows) eta[i] = eta[i]! + delta * scales[i]!;
  }
  return offset;
}

function fitCalibrationGroups(
  samples: readonly FitSample[],
  eta: number[],
  nightIndex: ReadonlyMap<string, number[]>,
  strategyIndex: ReadonlyMap<string, number[]>,
  skipNights: boolean,
  nightLambda: number,
  strategyLambda: number,
  passes: number,
  scales: readonly number[],
): { nights: Record<string, number>; strategies: Record<string, number> } {
  const nightOffsets: Record<string, number> = {};
  const strategyOffsets: Record<string, number> = {};
  for (const key of nightIndex.keys()) nightOffsets[key] = 0;
  for (const key of strategyIndex.keys()) strategyOffsets[key] = 0;
  for (let pass = 0; pass < passes; pass++) {
    let moved = 0;
    if (!skipNights) {
      for (const [key, rows] of nightIndex) {
        const before = nightOffsets[key]!;
        const after = updateCalibrationGroup(
          samples,
          eta,
          rows,
          before,
          nightLambda,
          scales,
        );
        nightOffsets[key] = after;
        moved = Math.max(moved, Math.abs(after - before));
      }
    }
    for (const [key, rows] of strategyIndex) {
      const before = strategyOffsets[key]!;
      const after = updateCalibrationGroup(
        samples,
        eta,
        rows,
        before,
        strategyLambda,
        scales,
      );
      strategyOffsets[key] = after;
      moved = Math.max(moved, Math.abs(after - before));
    }
    if (moved < 1e-8) break;
  }
  return { nights: nightOffsets, strategies: strategyOffsets };
}

function sortCalibrationRecord(
  record: Record<string, number>,
): Record<string, number> {
  return Object.fromEntries(
    Object.entries(record).sort((a, b) => {
      const an = Number(a[0]);
      const bn = Number(b[0]);
      return Number.isFinite(an) && Number.isFinite(bn)
        ? an - bn
        : a[0].localeCompare(b[0]);
    }),
  );
}

/**
 * Fit the per-night and per-strategy log-odds calibration on top of a model's
 * power ratios. The base model supplies each fight's log-odds from its ratios;
 * the offsets add one constant per night and one per strategy. Both are shrunk
 * toward zero by a ridge penalty, so a small night or a noisy strategy does
 * not get an extreme offset. The result is an additive two-way fit, not a
 * separate model per cell: a night offset carries the night's shared surprise
 * and a strategy offset carries the build's shared surprise.
 *
 * `strategy` is read from each sample; samples without one get only the night
 * offset. A strategy with a fitted steepness stores its offsets in that
 * steepness-scaled log-odds, so the fitter scales its gradient by the same
 * steepness. Interior nights between observed nights are linearly interpolated
 * so the campaign's unplayed nights do not jump back to zero.
 */
export function fitCalibrationOffsets(
  samples: readonly FitSample[],
  base: PowerModel,
  opts: CalibrationOptions = {},
): CalibrationFit {
  const skipNights = opts.skipNights === true;
  const nightLambda = Math.max(0, opts.nightLambda ?? 4);
  const strategyLambda = Math.max(0, opts.strategyLambda ?? 1);
  const passes = Math.max(1, opts.passes ?? 30);
  const baseModel = withoutOffsets(base);
  const startLogLoss = modelLogLoss(samples, baseModel);
  if (!samples.length) {
    return {
      nights: {},
      strategies: {},
      startLogLoss,
      logLoss: startLogLoss,
      nightLambda,
      strategyLambda,
    };
  }
  const eta = samples.map((s) => logit(sampleWinChance(s, baseModel)));
  const scales = samples.map((s) =>
    calibrationSteepness(baseModel, s.strategy),
  );
  const indexes = indexCalibrationSamples(
    samples.map((s) => String(s.night.night)),
    samples.map((s) => s.strategy ?? ""),
    skipNights,
  );
  const groups = fitCalibrationGroups(
    samples,
    eta,
    indexes.nights,
    indexes.strategies,
    skipNights,
    nightLambda,
    strategyLambda,
    passes,
    scales,
  );
  const filledNights = interpolateNightOffsets(groups.nights);
  const model: PowerModel = {
    ...baseModel,
    nightOffsets: filledNights,
    strategyOffsets: groups.strategies,
  };
  const logLoss = modelLogLoss(samples, model);
  return {
    nights: sortCalibrationRecord(filledNights),
    strategies: sortCalibrationRecord(groups.strategies),
    startLogLoss,
    logLoss,
    nightLambda,
    strategyLambda,
  };
}

export type NightCrossValidationRow = {
  /** Night ridge, or null for strategy offsets only. */
  nightLambda: number | null;
  baseLogLoss: number;
  logLoss: number;
  nights: {
    night: number;
    fights: number;
    baseLogLoss: number;
    logLoss: number;
  }[];
};

export type NightCrossValidation = {
  strategyLambda: number;
  /** Number of held-out nights (folds). */
  folds: number;
  baseLogLoss: number;
  rows: NightCrossValidationRow[];
  /** Lowest held-out log loss; heavier ridge wins a tie within 1e-4. */
  bestNightLambda: number | null;
};

type NightCrossValidationOptions = {
  /** Night ridges to compare; null adds a strategy-offsets-only row. */
  nightLambdas?: readonly (number | null)[];
  strategyLambda?: number;
  passes?: number;
};

/** Ridge grid compared by the default leave-one-night-out check. */
export const NIGHT_CROSS_VALIDATION_LAMBDAS = [0.5, 1, 2, 4, 10, 25, 50, 100];

type NightFold = {
  night: number;
  train: readonly FitSample[];
  held: readonly FitSample[];
};

function nightCrossValidationRow(
  folds: readonly NightFold[],
  baseModel: PowerModel,
  nightLambda: number | null,
  strategyLambda: number,
  passes: number,
): NightCrossValidationRow {
  if (
    nightLambda !== null &&
    (!Number.isFinite(nightLambda) || nightLambda < 0)
  )
    throw new Error(
      `night ridge must be finite and non-negative: ${nightLambda}`,
    );
  const nights: NightCrossValidationRow["nights"] = [];
  let heldFights = 0;
  let heldBase = 0;
  let heldCalibrated = 0;
  for (const fold of folds) {
    const fit = fitCalibrationOffsets(fold.train, baseModel, {
      ...(nightLambda === null ? { skipNights: true } : { nightLambda }),
      strategyLambda,
      passes,
    });
    const model: PowerModel = {
      ...baseModel,
      nightOffsets: fit.nights,
      strategyOffsets: fit.strategies,
    };
    const foldBase = modelLogLoss(fold.held, baseModel);
    const foldCalibrated = modelLogLoss(fold.held, model);
    const count = fold.held.length;
    heldFights += count;
    heldBase += foldBase * count;
    heldCalibrated += foldCalibrated * count;
    nights.push({
      night: fold.night,
      fights: count,
      baseLogLoss: foldBase,
      logLoss: foldCalibrated,
    });
  }
  return {
    nightLambda,
    baseLogLoss: heldFights ? heldBase / heldFights : 0,
    logLoss: heldFights ? heldCalibrated / heldFights : 0,
    nights,
  };
}

function pickBestNightLambda(
  rows: readonly NightCrossValidationRow[],
): number | null {
  let best = rows[0] ?? null;
  for (const row of rows) {
    if (!best) {
      best = row;
      continue;
    }
    const better = row.logLoss < best.logLoss - 1e-4;
    const tied = Math.abs(row.logLoss - best.logLoss) <= 1e-4;
    if (better || (tied && (row.nightLambda ?? -1) > (best.nightLambda ?? -1)))
      best = row;
  }
  return best?.nightLambda ?? null;
}

/**
 * Leave-one-night-out check for the night calibration ridge. Each fold fits
 * the per-night and per-strategy offsets on every night except one, then
 * predicts that held-out night with the fitted model. A night between two
 * fitted nights gets its offset by interpolation; the first and last fitted
 * nights have no neighbour on one side, so an unseen endpoint gets no night
 * offset. Strategy offsets always carry over. A strategy-only row uses no
 * night offsets, so the table shows what the night offsets add on unseen
 * nights. Ties within 1e-4 log loss pick the heavier ridge (more shrinkage).
 */
export function leaveOneNightOutCalibration(
  samples: readonly FitSample[],
  base: PowerModel,
  opts: NightCrossValidationOptions = {},
): NightCrossValidation {
  const strategyLambda = Math.max(0, opts.strategyLambda ?? 1);
  const passes = Math.max(1, opts.passes ?? 30);
  const lambdas = opts.nightLambdas ?? [
    null,
    ...NIGHT_CROSS_VALIDATION_LAMBDAS,
  ];
  const baseModel = withoutOffsets(base);
  const allNights = Array.from(new Set(samples.map((s) => s.night.night))).sort(
    (a, b) => a - b,
  );
  const folds: NightFold[] = allNights.map((night) => ({
    night,
    train: samples.filter((s) => s.night.night !== night),
    held: samples.filter((s) => s.night.night === night),
  }));
  const rows = lambdas.map((nightLambda) =>
    nightCrossValidationRow(
      folds,
      baseModel,
      nightLambda,
      strategyLambda,
      passes,
    ),
  );
  return {
    strategyLambda,
    folds: folds.length,
    baseLogLoss: modelLogLoss(samples, baseModel),
    rows,
    bestNightLambda: pickBestNightLambda(rows),
  };
}

export type NumericKnob = Exclude<
  keyof PowerModel,
  "offenceWeight" | "defenceWeight" | "wallWeight" | "zeroSpellCooldown"
>;

/**
 * Values tried per knob by `fitPowerModel`. `rangedThreat` is signed: the fit
 * can decide that a night's ranged share makes it harder (reach shoots over
 * the wall) or easier (ranged bodies are cheaper to answer than the line they
 * replace).
 *
 * `steepness` is deliberately **not** searched. It multiplies all three ratio
 * exponents and `winChance` only reads the products, so changing it alone is a
 * change of scale on the coefficients, not a direction the data can pull in:
 * halving it and doubling every weight leaves every prediction identical (the
 * full 1,173-fight replay reports the same log loss and Brier). The two
 * free-steepness refits on that replay landed on 0.5 and 1, so the fitted
 * value read the search path, not the fights. `fit` keeps the start model's
 * steepness (1 by default), so the three weights it searches are the
 * log-odds coefficients.
 *
 * The three `WEIGHT_GRID` ratios stop at 0, so a fit at 0 is the edge of the
 * search — the negative half (searched on the widened 5 Dec run) did not
 * improve held-out log loss. `exposure` is an exponent that
 * multiplies incoming damage, so it starts from a physical floor of 0 (a
 * negative exponent would say fast kills take more damage) and `atBound`
 * reporting `exposure=0` means the search stopped at that floor.
 */
export const FIT_GRID: Partial<Record<NumericKnob, number[]>> = {
  crowdAreaWu2: [5000, 10000, 20000, 40000, 80000, 160000, 320000, 640000],
  castStillShare: [0.05, 0.1, 0.2, 0.35, 0.5, 0.75, 1],
  castMovingShare: [0.1, 0.25, 0.5, 0.75, 1],
  // `meleeUptime` and `lifestealUptime` are shares capped at 1, so both edges
  // are physical: a fit at 1 means "always in contact", not "wants to go
  // further". `rangedUptime` is not searched: it is measured from the fight
  // records (see `power.ts`), because the fit used it as a "ranged builds are
  // weak" dial and drove it to 0 while the recorded ranged weapons land hits.
  // `spellUptime` is not searched either: it is measured from the same
  // records, because the rotation's paper DPS is far above the spell damage
  // the fights record.
  meleeUptime: [0.3, 0.5, 0.65, 0.8, 1],
  weaponCrowd: [0, 0.25, 0.5, 1],
  // Exponent on kill time ÷ fight time, multiplying damage taken: 0 (flat
  // threat) is the physical floor, so a fit at 0 is reported by `atBound`.
  exposure: [0, 0.5, 1, 1.5, 2],
  threatScale: [0.02, 0.05, 0.1, 0.2, 0.35, 0.5, 0.75, 1],
  lifestealUptime: [0, 0.25, 0.5, 1],
  crowdControl: [0, 0.3, 0.6, 1],
  // `graceSec` 0 and 5 were added on 11 Dec: the 980-fight refit stopped at
  // 10, and the wins on the late nights end a few seconds after the last spawn.
  graceSec: [0, 5, 10, 20, 30, 45],
  rangedThreat: [-1, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1, 1.5, 2],
};

/**
 * Grid each power-ratio exponent is searched over. The three are fitted as
 * independent coefficients (no simplex, no floor on the wall), because the
 * only thing the data can identify is the log-odds contribution of each
 * ratio: `ln odds = steepness × (o·ln O + d·ln D + w·ln W)`. A coefficient can
 * therefore legitimately fit to 0. The bottom stops at 0: the widened 5 Dec
 * run that searched negative weights did not improve held-out log loss, so
 * `atBound` names a weight at 0 as the edge of the search. The 15 Dec 2026
 * refit chose 1.3 / 0.2 / 0.5, inside the grid.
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
  pinned: readonly (keyof PowerModel)[] = [],
): string[] {
  const out: string[] = [];
  for (const [knob, values] of Object.entries(grid) as Array<
    [NumericKnob, number[]]
  >) {
    if (pinned.includes(knob)) continue;
    const value = model[knob];
    const lo = Math.min(...values);
    const hi = Math.max(...values);
    if (value === lo || value === hi) out.push(`${knob}=${value}`);
  }
  for (const knob of WEIGHT_KNOBS) {
    // Both ends of the search. The grid stops at 0 and 1.6, so a ratio at
    // either end is an edge the data did not pull away from.
    if (pinned.includes(knob)) continue;
    if (
      model[knob] === Math.min(...WEIGHT_GRID) ||
      model[knob] === Math.max(...WEIGHT_GRID)
    ) {
      out.push(`${knob}=${model[knob]}`);
    }
  }
  return out;
}

/** Ratio weights a fit searches: all of them unless the caller pinned one. */
const searchedWeights = (
  pinned: readonly (keyof PowerModel)[],
): ReadonlyArray<(typeof WEIGHT_KNOBS)[number]> =>
  WEIGHT_KNOBS.filter((knob) => !pinned.includes(knob));

/**
 * Coordinate descent on the model's knobs (each over its `grid` values,
 * the three weights over a simplex), minimising log loss on real fights.
 */
export function fitPowerModel(
  samples: readonly FitSample[],
  start: PowerModel,
  grid: Partial<Record<NumericKnob, number[]>> = FIT_GRID,
  passes = 3,
  /**
   * Knobs held at `start`'s value instead of searched (a CLI `--fix` pin).
   * The three ratio weights are searched outside `grid`, so a pin there has
   * to be named here or the search would move it anyway.
   */
  pinned: readonly (keyof PowerModel)[] = [],
): FitResult {
  let model = { ...start };
  const startLogLoss = modelLogLoss(samples, model);
  let best = startLogLoss;
  for (let pass = 0; pass < passes; pass++) {
    let improved = false;
    // Independent coefficient search (coordinate descent), not a simplex, so
    // an unused ratio (e.g. the wall) can fit to zero instead of inheriting
    // the weight left over by the others.
    for (const knob of searchedWeights(pinned)) {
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
    atBound: knobsAtBound(model, grid, pinned),
  };
}

/** A fit sample with the save's wall level and tier choices, for the wall model fit. */
export type WallFitSample = FitSample & {
  wallLevel: number;
  wallChoices?: SaveGame["wallDefenseChoices"];
};

export type WallFitResult = {
  model: WallDefenseModel;
  logLoss: number;
  startLogLoss: number;
  /** Knobs left on the edge of their search grid, as `name=value`. */
  atBound: string[];
};

/** Grid each wall-model knob is searched over. */
export const WALL_DEFENSE_FIT_GRID: Record<keyof WallDefenseModel, number[]> = {
  reachShare: [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1],
  bandTargets: [0.5, 1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 12],
  aoeTargets: [0.5, 1, 1.2, 1.4, 1.6, 1.8, 2, 2.5, 3, 4, 5, 6, 8],
  pierceHitShare: [0, 0.1, 0.15, 0.2, 0.3, 0.45, 0.6, 0.8, 1],
  rallyUptime: [0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.4, 0.5, 0.6, 0.75, 1],
  scorchedShare: [0, 0.05, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.8, 1],
  wallHitsPerEnemy: [0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 8],
  rangedHitShare: [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.8, 1],
  knockbackSpeedWu: [
    10, 20, 30, 40, 50, 60, 75, 90, 110, 130, 150, 175, 200, 250, 300,
  ],
  controlWallCut: [0, 0.1, 0.25, 0.5, 0.75, 1],
  controlMaxCut: [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.8, 1],
  maxKillShare: [0, 0.1, 0.2, 0.3, 0.4, 0.45, 0.5, 0.6, 0.7, 0.8, 0.9, 1],
  beaconSaveShare: [0, 0.1, 0.25, 0.5, 0.75, 1],
  firingGraceSec: [0, 4, 8, 12, 16, 24, 32, 40, 50, 64, 80, 100, 120, 160, 200],
};

/** Log loss of one wall model with the power model held at `powerModel`. */
export function wallFitLogLoss(
  samples: readonly WallFitSample[],
  data: SimData,
  wallModel: WallDefenseModel,
  powerModel: PowerModel = DEFAULT_POWER_MODEL,
): number {
  return modelLogLoss(
    samples.map((sample) => ({
      ...sample,
      boost: {
        ...sample.boost,
        wallDefense: wallDefensePower(
          data.wallDefenses,
          sample.wallLevel,
          sample.night,
          sample.wallHpMax,
          wallModel,
          sample.wallChoices,
        ),
      },
    })),
    powerModel,
  );
}

/** One knob's best value at the current model. */
function fitWallKnob(
  model: WallDefenseModel,
  knob: keyof WallDefenseModel,
  values: readonly number[],
  loss: (wallModel: WallDefenseModel) => number,
): { model: WallDefenseModel; logLoss: number } {
  let bestModel = model;
  let best = loss(model);
  for (const value of values) {
    const candidate = { ...model, [knob]: value };
    const ll = loss(candidate);
    if (ll < best - 1e-9) {
      best = ll;
      bestModel = candidate;
    }
  }
  return { model: bestModel, logLoss: best };
}

/** Coordinate descent on the wall model's knobs, minimising real-fight log loss. */
export function fitWallDefenseModel(
  samples: readonly WallFitSample[],
  data: SimData,
  start: WallDefenseModel = DEFAULT_WALL_DEFENSE_MODEL,
  powerModel: PowerModel = DEFAULT_POWER_MODEL,
  grid: Partial<
    Record<keyof WallDefenseModel, readonly number[]>
  > = WALL_DEFENSE_FIT_GRID,
  passes = 3,
  pinned: readonly (keyof WallDefenseModel)[] = [],
): WallFitResult {
  const loss = (wallModel: WallDefenseModel) =>
    wallFitLogLoss(samples, data, wallModel, powerModel);
  let model = { ...start };
  const startLogLoss = loss(model);
  let best = startLogLoss;
  for (let pass = 0; pass < passes; pass++) {
    let improved = false;
    for (const [knob, values] of Object.entries(grid) as Array<
      [keyof WallDefenseModel, readonly number[]]
    >) {
      if (pinned.includes(knob)) continue;
      const step = fitWallKnob(model, knob, values, loss);
      if (step.logLoss < best - 1e-9) {
        best = step.logLoss;
        model = step.model;
        improved = true;
      }
    }
    if (!improved) break;
  }
  const atBound: string[] = [];
  for (const [knob, values] of Object.entries(grid) as Array<
    [keyof WallDefenseModel, readonly number[]]
  >) {
    if (pinned.includes(knob)) continue;
    const value = model[knob];
    if (value === Math.min(...values) || value === Math.max(...values)) {
      atBound.push(`${knob}=${value}`);
    }
  }
  return { model, logLoss: best, startLogLoss, atBound };
}

/** Before/after table for a wall-model fit. */
export function wallFitDeltaMarkdown(
  start: WallDefenseModel,
  result: WallFitResult,
): string {
  const keys = Object.keys(start) as Array<keyof WallDefenseModel>;
  return [
    "| Knob | Start | Fitted |",
    "|---|---|---|",
    ...keys.map((key) => `| ${key} | ${start[key]} | ${result.model[key]} |`),
    "",
    `Log loss ${result.startLogLoss.toFixed(3)} → ${result.logLoss.toFixed(3)} (change ${(result.logLoss - result.startLogLoss).toFixed(3)}). Positive change = worse.`,
    result.atBound.length
      ? `At search bound: ${result.atBound.join(", ")}.`
      : "No knob at search bound.",
  ].join("\n");
}

/** A fit sample with what ended the fight, for splitting it by regime. */
export type RegimeFitSample = FitSample & {
  endedOn?: "wall" | "player";
};

/** One model per regime, split at `shift`. */
export type RegimeFit = {
  shift: RegimeShift;
  /** Fit on the nights before the shift; null when that side has no fights. */
  before: FitResult | null;
  /** Fit on the nights from the shift on; null when that side has no fights. */
  after: FitResult | null;
};

/** Each night's loss counts and win rate, from fit samples alone. */
function regimeNights(samples: readonly RegimeFitSample[]): RegimeNight[] {
  const byNight = new Map<number, RegimeFitSample[]>();
  for (const s of samples) {
    const list = byNight.get(s.night.night) ?? [];
    list.push(s);
    byNight.set(s.night.night, list);
  }
  return [...byNight.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([night, list]) => {
      const won = list.filter((s) => s.won).length;
      return {
        night,
        lost: list.length - won,
        wallLosses: list.filter((s) => !s.won && s.endedOn === "wall").length,
        real: won / list.length,
      };
    });
}

/**
 * Fit one model on either side of the detected regime shift, instead of one
 * model over both regimes. A campaign whose difficulty changes kind is two
 * fits: the early nights price surviving the wall and the late nights price
 * clearing fast, and one averaged model is wrong on both. Each side is
 * trained on its own nights only, so with the default `--min-night` the early
 * model is fitted on the nights the whole-campaign fit holds out: read the
 * two sides' coefficients as the comparison, not their log losses. Returns
 * null when the campaigns show no shift.
 */
export function fitPowerModelPerRegime(
  samples: readonly RegimeFitSample[],
  start: PowerModel,
  grid: Partial<Record<NumericKnob, number[]>> = FIT_GRID,
  passes = 3,
  pinned: readonly (keyof PowerModel)[] = [],
): RegimeFit | null {
  const shift = findRegimeShift(regimeNights(samples));
  if (!shift) return null;
  const fitSide = (keep: (s: RegimeFitSample) => boolean): FitResult | null => {
    const train = samples.filter(keep);
    return train.length
      ? fitPowerModel(train, start, grid, passes, pinned)
      : null;
  };
  return {
    shift,
    before: fitSide((s) => s.night.night <= shift.before),
    after: fitSide((s) => s.night.night >= shift.after),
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
  /** 95% interval of this value's log loss (null for no fights). */
  logLossInterval: Interval | null;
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
  opts: IntervalOptions = {},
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
      predicted: nightPressure(
        s.power,
        s.night,
        s.wallHpMax,
        m,
        s.boost,
        s.strategy,
      ).winChance,
    }));
    const loss = logLoss(rows);
    baseline ??= loss;
    out.push({
      value,
      fights: rows.length,
      logLoss: loss,
      deltaLogLoss: loss - baseline,
      logLossInterval: logLossInterval(rows, opts),
      predicted: rows.length
        ? rows.reduce((a, r) => a + r.predicted, 0) / rows.length
        : 0,
      real: rows.length ? rows.filter((r) => r.won).length / rows.length : 0,
    });
  }
  return out;
}

/**
 * How far a sweep's predictions moved, in win-chance units, from its least to
 * its most favourable value. A knob can leave log loss flat and still be
 * alive: a small nudge to an already-calibrated prediction costs almost
 * nothing, so the spread is the honest read on the knob's strength. Zero (or a
 * fraction of a point) means the knob barely reaches the win chance — which is
 * what every defence-side knob does at `defenceWeight: 0`, where the defence
 * ratio enters the power ratio as `defenceRatio ** 0`.
 */
export function sweepPredictionSpread(rows: readonly KnobSweepRow[]): number {
  if (!rows.length) return 0;
  const chances = rows.map((r) => r.predicted);
  return Math.max(...chances) - Math.min(...chances);
}

/** Win chance the model gives one fight sample. */
export function sampleWinChance(sample: FitSample, model: PowerModel): number {
  return nightPressure(
    sample.power,
    sample.night,
    sample.wallHpMax,
    model,
    sample.boost,
    sample.strategy,
  ).winChance;
}

/**
 * The item levels a run carries, summed. The tier sample is usually ranked by
 * the model's own power ratio, which is the axis the win model is read on;
 * item levels are what the run actually found and equipped, so ranking by
 * them samples an axis the win model does not read.
 */
export function saveInvestment(save: SaveGame): number {
  return save.gear.items.reduce((a, item) => a + item.itemLevel, 0);
}

/**
 * Start-vs-fitted coefficient table for a `fit`, so a refit's "what changed"
 * paragraph is transcribed from the fit instead of by hand. `atBound` marks
 * the values that sit on an edge of the search grid.
 */
export function fitDeltaMarkdown(
  start: PowerModel,
  fitted: PowerModel,
  atBound: readonly string[] = [],
): string {
  const edge = new Set(atBound);
  const num = (v: number) =>
    Number.isInteger(v) ? String(v) : String(Number(v.toFixed(4)));
  const keys = (Object.keys(start) as Array<keyof PowerModel>)
    .filter((key) => typeof start[key] === "number")
    .sort();
  return [
    "| Knob | Start | Fitted | Change | At edge |",
    "|---|---|---|---|---|",
    ...keys.map((key) => {
      const from = start[key] as number;
      const to = fitted[key] as number;
      const delta = to - from;
      return `| ${key} | ${num(from)} | ${num(to)} | ${delta >= 0 ? "+" : ""}${num(delta)} | ${edge.has(`${key}=${to}`) ? "yes" : ""} |`;
    }),
  ].join("\n");
}
