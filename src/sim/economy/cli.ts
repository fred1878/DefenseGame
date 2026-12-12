import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import {
  aggregateRuns,
  blacksmithPriceTable,
  type FlagThresholds,
  type StrategySummary,
} from "./aggregate";
import {
  type BandsFile,
  type BandsSummary,
  bandDrift,
  bandsFrom,
  fitTolerances,
} from "./bands";
import {
  nodeWorkerSpawn,
  runStrategyQueue,
  type SpawnWorker,
} from "./parallel";
import { DEFAULT_POWER_MODEL, type PowerModel } from "./power";
import {
  consoleSummary,
  htmlReport,
  nightsCsv,
  runsCsv,
  traderStockBandsCsv,
  type ReportMeta,
} from "./report";
import {
  applyOverridesObject,
  applySetOverride,
  defaultRawData,
  loadSimData,
  type SimData,
} from "./simData";
import {
  defaultSimOptions,
  KAIROS_SWEEP_IDS,
  ORDER_SWEEP_IDS,
  PACT_IDS,
  simulateMany,
  STRATEGY_IDS,
  type AnyStrategyId,
  type RunResult,
  type SimOptions,
  type WinModel,
} from "./simulate";

export const USAGE = `Economy / progression simulator (uses the real game code and public/data).

npm run sim:economy -- [options]

  --runs N             campaigns per strategy (default 1000)
  --seed N             first seed; run i uses seed+i (default 1)
  --strategy S         all | kairos-sweep | order-sweep | ${STRATEGY_IDS.join(" | ")}
                       (default all; kairos-sweep, order-sweep and
                       wager-survivor run the opt-in variants)
  --win-model M        power (default) | fixed
  --win-rate P         win chance per night for --win-model fixed (default 0.85)
  --nights N           nights to win (default: every night in waves.json)
  --set file.path=v    data override, repeatable (e.g. loot.tables.nightWon.maxRolls=3)
  --overrides FILE     JSON overrides shaped like {"loot": {...}, "waves": {...}}
  --no-sell            keep non-upgrades in the bag (bag fills, drops auto-sell)
  --no-talents         never spend talent points (compare against talent builds)
  --model FILE         power model knobs from a fitted model file (sim:fights fit --out); flags below override it
  --still-share P      share of the fight standing still (whole bar auto-casts; default ${DEFAULT_POWER_MODEL.castStillShare})
  --moving-share P     share of the fight moving (instant spells only; default ${DEFAULT_POWER_MODEL.castMovingShare})
  --crowd-area N       area (wu²) living enemies spread over (default ${DEFAULT_POWER_MODEL.crowdAreaWu2})
  --exposure N         incoming damage × (kill time / fight time)^N (default ${DEFAULT_POWER_MODEL.exposure})
  --move-avoid P       share of damage a +100% move speed bonus avoids (default ${DEFAULT_POWER_MODEL.moveSpeedAvoidance})
  --near-wall P        share of the fight within a Wallbond item's range of the wall (default ${DEFAULT_POWER_MODEL.nearWallShare})
  --zero-spell-cd      power model: spells ignore cooldown (debug / cadence sweeps)
  --grace N            seconds after the last spawn to clear a wave (default ${DEFAULT_POWER_MODEL.graceSec})
  --threat N           share of enemy hits that land (default ${DEFAULT_POWER_MODEL.threatScale})
  --steepness N        win-chance curve steepness (default ${DEFAULT_POWER_MODEL.steepness})
  --weights O,D,W      offence,defence,wall exponents (default ${DEFAULT_POWER_MODEL.offenceWeight},${DEFAULT_POWER_MODEL.defenceWeight},${DEFAULT_POWER_MODEL.wallWeight}; pre-validation model: 0.5,0.25,0.25 with --steepness 3)
  --easy N / --hard N  power-ratio flags (default 2 / 1)
  --out DIR            output folder (default sim-output)
  --jobs N             strategies in N worker threads, one shared queue (default 1)
  --bands FILE         exit 1 when a fixed-seed metric leaves its band (docs/sim-baselines/economy.json)
  --write-bands FILE   write this run's metrics as a band file
  --band-seeds DIRS    with --write-bands: comma-separated folders of the same run on other seeds
                       (their summary.json); fits per-strategy tolerances from the spread
  --quiet              skip the console tables
  --help               this text
`;

export type CliOptions = {
  runs: number;
  seed: number;
  strategies: AnyStrategyId[];
  winModel: WinModel;
  winRate: number;
  nights: number | null;
  sets: string[];
  overridesFile: string | null;
  sellSurplus: boolean;
  talents: boolean;
  model: PowerModel;
  flags: FlagThresholds;
  outDir: string;
  jobs: number;
  bands: string | null;
  writeBands: string | null;
  bandSeeds: string[];
  quiet: boolean;
  help: boolean;
};

function positive(name: string, v: string | undefined, fallback: number) {
  if (v === undefined) return fallback;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) {
    throw new Error(`--${name} must be a non-negative number (got "${v}")`);
  }
  return n;
}

function parseWeights(
  v: string | undefined,
  d: PowerModel,
): {
  offenceWeight: number;
  defenceWeight: number;
  wallWeight: number;
} {
  if (v === undefined) {
    return {
      offenceWeight: d.offenceWeight,
      defenceWeight: d.defenceWeight,
      wallWeight: d.wallWeight,
    };
  }
  const parts = v.split(",");
  if (parts.length !== 3) {
    throw new Error(`--weights needs three numbers O,D,W (got "${v}")`);
  }
  const [o, de, w] = parts.map((p) => positive("weights", p.trim(), 0));
  return { offenceWeight: o!, defenceWeight: de!, wallWeight: w! };
}

/** A fitted model file (`npm run sim:fights -- fit --out`), partial is fine. */
function loadModelFile(file: string | undefined): PowerModel {
  if (!file) return DEFAULT_POWER_MODEL;
  const raw = JSON.parse(readFileSync(file, "utf8")) as {
    model?: Partial<PowerModel>;
  } & Partial<PowerModel>;
  return { ...DEFAULT_POWER_MODEL, ...(raw.model ?? raw) };
}

/** Every strategy name `--strategy` accepts: `all`, the sweeps and their ids. */
const STRATEGY_NAMES = new Set<string>([
  "all",
  "kairos-sweep",
  "order-sweep",
  ...STRATEGY_IDS,
  ...KAIROS_SWEEP_IDS,
  ...ORDER_SWEEP_IDS,
  ...PACT_IDS,
]);

/** The strategies one `--strategy` value expands to. */
function strategiesFor(strategy: string): AnyStrategyId[] {
  if (strategy === "kairos-sweep") return [...KAIROS_SWEEP_IDS];
  if (strategy === "order-sweep") return [...ORDER_SWEEP_IDS];
  if (strategy === "all") return [...STRATEGY_IDS];
  return [strategy as AnyStrategyId];
}

export function parseCliArgs(argv: readonly string[]): CliOptions {
  const { values } = parseArgs({
    args: [...argv],
    strict: true,
    options: {
      runs: { type: "string" },
      seed: { type: "string" },
      strategy: { type: "string" },
      "win-model": { type: "string" },
      "win-rate": { type: "string" },
      nights: { type: "string" },
      set: { type: "string", multiple: true },
      overrides: { type: "string" },
      "no-sell": { type: "boolean" },
      "no-talents": { type: "boolean" },
      model: { type: "string" },
      "still-share": { type: "string" },
      "moving-share": { type: "string" },
      "crowd-area": { type: "string" },
      exposure: { type: "string" },
      "move-avoid": { type: "string" },
      "near-wall": { type: "string" },
      grace: { type: "string" },
      threat: { type: "string" },
      steepness: { type: "string" },
      weights: { type: "string" },
      easy: { type: "string" },
      hard: { type: "string" },
      out: { type: "string" },
      jobs: { type: "string" },
      bands: { type: "string" },
      "write-bands": { type: "string" },
      "band-seeds": { type: "string" },
      "zero-spell-cd": { type: "boolean" },
      quiet: { type: "boolean" },
      help: { type: "boolean" },
    },
  });
  const strategy = values.strategy ?? "all";
  if (!STRATEGY_NAMES.has(strategy)) {
    throw new Error(`Unknown --strategy "${strategy}"`);
  }
  const winModel = values["win-model"] ?? "power";
  if (winModel !== "power" && winModel !== "fixed") {
    throw new Error(`--win-model must be power or fixed (got "${winModel}")`);
  }
  const winRate = positive("win-rate", values["win-rate"], 0.85);
  if (winRate > 1) throw new Error("--win-rate must be between 0 and 1");
  const base = loadModelFile(values.model);
  return {
    runs: Math.max(1, Math.floor(positive("runs", values.runs, 1000))),
    seed: Math.floor(positive("seed", values.seed, 1)),
    strategies: strategiesFor(strategy),
    winModel,
    winRate,
    nights: values.nights
      ? Math.floor(positive("nights", values.nights, 0))
      : null,
    sets: values.set ?? [],
    overridesFile: values.overrides ?? null,
    sellSurplus: !values["no-sell"],
    talents: !values["no-talents"],
    model: {
      ...base,
      castStillShare: positive(
        "still-share",
        values["still-share"],
        base.castStillShare,
      ),
      castMovingShare: positive(
        "moving-share",
        values["moving-share"],
        base.castMovingShare,
      ),
      crowdAreaWu2: positive(
        "crowd-area",
        values["crowd-area"],
        base.crowdAreaWu2,
      ),
      exposure: positive("exposure", values.exposure, base.exposure),
      moveSpeedAvoidance: positive(
        "move-avoid",
        values["move-avoid"],
        base.moveSpeedAvoidance,
      ),
      nearWallShare: positive(
        "near-wall",
        values["near-wall"],
        base.nearWallShare,
      ),
      graceSec: positive("grace", values.grace, base.graceSec),
      threatScale: positive("threat", values.threat, base.threatScale),
      steepness: positive("steepness", values.steepness, base.steepness),
      zeroSpellCooldown:
        values["zero-spell-cd"] === true || base.zeroSpellCooldown,
      ...parseWeights(values.weights, base),
    },
    flags: {
      easy: positive("easy", values.easy, 2),
      hard: positive("hard", values.hard, 1),
    },
    outDir: values.out ?? "sim-output",
    jobs: Math.max(1, Math.floor(positive("jobs", values.jobs, 1))),
    bands: values.bands ?? null,
    writeBands: values["write-bands"] ?? null,
    bandSeeds: (values["band-seeds"] ?? "")
      .split(",")
      .map((d) => d.trim())
      .filter(Boolean),
    quiet: !!values.quiet,
    help: !!values.help,
  };
}

export type SimOutput = {
  summaries: StrategySummary[];
  runsByStrategy: Map<AnyStrategyId, RunResult[]>;
  meta: ReportMeta;
  /** Fixed-seed headline numbers a band file keeps. */
  bands: BandsFile;
  console: string;
  files: Record<string, string>;
};

/** Sim data plus the options every strategy of this run shares. */
type PreparedSim = {
  data: SimData;
  options: Omit<SimOptions, "strategy">;
  nights: number;
};

function parsedOverrides(opts: CliOptions): unknown {
  if (!opts.overridesFile) return null;
  return JSON.parse(readFileSync(opts.overridesFile, "utf8"));
}

/** Load `public/data` once with the run's overrides and sets applied. */
function prepareSim(opts: CliOptions): PreparedSim {
  const raw = defaultRawData();
  const overrides = parsedOverrides(opts);
  if (overrides) applyOverridesObject(raw, overrides);
  for (const expr of opts.sets) applySetOverride(raw, expr);
  const data = loadSimData(raw);
  const nights = Math.min(
    opts.nights ?? data.nights.length,
    data.nights.length,
  );
  const base = defaultSimOptions(data);
  const { strategy: _strategy, ...shared } = base;
  return {
    data,
    nights,
    options: {
      ...shared,
      winModel: opts.winModel,
      winRate: opts.winRate,
      nights,
      maxAttempts: nights * 4,
      sellSurplus: opts.sellSurplus,
      talents: opts.talents,
      model: opts.model,
    },
  };
}

/** Build every report file from the runs of `opts.strategies`, in that order. */
function buildOutput(
  opts: CliOptions,
  prepared: PreparedSim,
  runsByStrategy: Map<AnyStrategyId, RunResult[]>,
  now: Date,
): SimOutput {
  const { data, nights } = prepared;
  const summaries: StrategySummary[] = [];
  // Re-key by requested order: a worker queue hands results back in completion
  // order, and the reports must not depend on which strategy finished first.
  const ordered = new Map<AnyStrategyId, RunResult[]>();
  for (const strategy of opts.strategies) {
    const runs = runsByStrategy.get(strategy);
    if (!runs) throw new Error(`no runs for strategy "${strategy}"`);
    ordered.set(strategy, runs);
    summaries.push(aggregateRuns(strategy, runs, data, opts.flags));
  }
  const prices = blacksmithPriceTable(data);
  const meta: ReportMeta = {
    seed: opts.seed,
    runs: opts.runs,
    winModel: opts.winModel,
    winRate: opts.winRate,
    overrides: [
      ...(opts.overridesFile ? [`file:${opts.overridesFile}`] : []),
      ...opts.sets,
      ...(opts.talents ? [] : ["--no-talents"]),
    ],
    flags: opts.flags,
    generatedAt: now.toISOString(),
  };
  return {
    summaries,
    runsByStrategy: ordered,
    meta,
    bands: bandsFrom(summaries, {
      seed: opts.seed,
      runs: opts.runs,
      winModel: opts.winModel,
      winRate: opts.winRate,
      nights,
    }),
    console: consoleSummary(summaries, prices, meta, ordered),
    files: {
      "report.html": htmlReport(summaries, prices, meta, ordered),
      "nights.csv": nightsCsv(summaries),
      "runs.csv": runsCsv(ordered),
      "trader-stock-bands.csv": traderStockBandsCsv(ordered),
      "summary.json": `${JSON.stringify({ meta, prices, summaries }, null, 2)}\n`,
    },
  };
}

/** Run every requested strategy in this thread and build all report files. */
export function runSimulation(opts: CliOptions, now = new Date()): SimOutput {
  const prepared = prepareSim(opts);
  const runsByStrategy = new Map<AnyStrategyId, RunResult[]>();
  for (const strategy of opts.strategies) {
    runsByStrategy.set(
      strategy,
      simulateMany(
        prepared.data,
        { ...prepared.options, strategy },
        opts.seed,
        opts.runs,
      ),
    );
  }
  return buildOutput(opts, prepared, runsByStrategy, now);
}

/** The worker entry next to the launcher, resolved from this file. */
function workerSpawn(): SpawnWorker {
  const url = new URL("../../../scripts/econ-sim-worker.mjs", import.meta.url);
  return nodeWorkerSpawn({
    url,
    root: path.resolve(fileURLToPath(url), "..", ".."),
  });
}

/**
 * Report files, with strategies pulled through `opts.jobs` worker threads from
 * one shared queue. `jobs` of 1 runs in this thread, exactly as `runSimulation`.
 */
/** Add tolerances fitted on reseeded runs (`--band-seeds`) to a band file. */
export function withFittedTolerances(
  bands: BandsFile,
  dirs: readonly string[],
): BandsFile {
  if (!dirs.length) return bands;
  const reseeds = dirs.map((dir) => {
    const s = JSON.parse(
      readFileSync(path.join(dir, "summary.json"), "utf8"),
    ) as { meta: { seed: number; runs: number }; summaries: BandsSummary[] };
    if (s.meta.runs !== bands.meta.runs) {
      throw new Error(
        `${dir}: ${s.meta.runs} runs, the band run has ${bands.meta.runs}`,
      );
    }
    return bandsFrom(s.summaries, { ...bands.meta, seed: s.meta.seed });
  });
  return {
    ...bands,
    tolerances: fitTolerances(bands, reseeds),
    tolerancesFrom: {
      reseeds: reseeds.map((r) => r.meta.seed),
      method: "largest |reseed - base| per strategy and metric",
    },
  };
}

export async function runSimulationParallel(
  opts: CliOptions,
  now = new Date(),
  spawn?: SpawnWorker,
): Promise<SimOutput> {
  if (opts.jobs <= 1 || opts.strategies.length <= 1) {
    return runSimulation(opts, now);
  }
  const prepared = prepareSim(opts);
  const runsByStrategy = await runStrategyQueue(
    opts.strategies,
    opts.jobs,
    spawn ?? workerSpawn(),
    {
      overrides: parsedOverrides(opts),
      sets: opts.sets,
      runs: opts.runs,
      seed: opts.seed,
      options: prepared.options,
    },
  );
  return buildOutput(opts, prepared, runsByStrategy, now);
}

/** CLI entry: `scripts/econ-sim.mjs` calls this with `process.argv.slice(2)`. */
export async function main(
  argv: readonly string[],
  log: (line: string) => void = (l) => process.stdout.write(`${l}\n`),
): Promise<number> {
  let opts: CliOptions;
  try {
    opts = parseCliArgs(argv);
  } catch (err) {
    log(`${(err as Error).message}\n\n${USAGE}`);
    return 2;
  }
  if (opts.help) {
    log(USAGE);
    return 0;
  }
  const started = Date.now();
  const out = await runSimulationParallel(opts);
  mkdirSync(opts.outDir, { recursive: true });
  for (const [name, body] of Object.entries(out.files)) {
    writeFileSync(path.join(opts.outDir, name), body);
  }
  if (opts.writeBands) {
    const bands = withFittedTolerances(out.bands, opts.bandSeeds);
    writeFileSync(opts.writeBands, `${JSON.stringify(bands, null, 2)}\n`);
    log(`Wrote bands ${opts.writeBands}`);
  }
  if (!opts.quiet) log(out.console);
  log(
    `\nWrote ${Object.keys(out.files)
      .map((f) => path.join(opts.outDir, f))
      .join(", ")} in ${((Date.now() - started) / 1000).toFixed(1)}s`,
  );
  if (opts.bands) {
    const expected = JSON.parse(readFileSync(opts.bands, "utf8")) as BandsFile;
    const drift = bandDrift(out.bands, expected);
    if (drift.length) {
      log(`\nSim outside its bands (${opts.bands}):\n  ${drift.join("\n  ")}`);
      return 1;
    }
    log(`\nSim within its bands (${opts.bands})`);
  }
  return 0;
}
