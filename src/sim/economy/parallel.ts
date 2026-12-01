import { Worker } from "node:worker_threads";
import {
  applyOverridesObject,
  applySetOverride,
  defaultRawData,
  loadSimData,
} from "./simData";
import {
  simulateMany,
  type RunResult,
  type SimOptions,
  type AnyStrategyId,
} from "./simulate";

/** What the main thread sends a worker. */
export type WorkerCommand =
  | { type: "task"; strategy: AnyStrategyId }
  | { type: "end" };

/** What a worker answers. */
export type WorkerMessage =
  | { type: "result"; strategy: AnyStrategyId; runs: RunResult[] }
  | { type: "error"; strategy: AnyStrategyId; message: string };

/** One worker thread, as the queue needs it (fakes implement this in tests). */
export type WorkerHandle = {
  post(command: WorkerCommand): void;
  /** Resolve with the worker's next message. */
  next(): Promise<WorkerMessage>;
  close(): Promise<void>;
};

export type SpawnWorker = (config: StrategyTaskConfig) => WorkerHandle;

/**
 * Pull `strategies` through `jobs` workers from one shared queue: whichever
 * worker is free takes the next strategy, so one slow strategy cannot pin a
 * whole static half of the sweep. Results come back keyed by strategy, not in
 * completion order, so aggregation stays deterministic.
 */
export async function runStrategyQueue(
  strategies: readonly AnyStrategyId[],
  jobs: number,
  spawn: SpawnWorker,
  config: StrategyTaskConfig,
): Promise<Map<AnyStrategyId, RunResult[]>> {
  const count = Math.max(1, Math.min(Math.floor(jobs), strategies.length));
  const queue = [...strategies];
  const results = new Map<AnyStrategyId, RunResult[]>();
  const workers = Array.from({ length: count }, () => spawn(config));
  try {
    await Promise.all(
      workers.map(async (worker) => {
        for (;;) {
          const strategy = queue.shift();
          if (strategy === undefined) {
            worker.post({ type: "end" });
            return;
          }
          worker.post({ type: "task", strategy });
          const message = await worker.next();
          if (message.type === "error") {
            throw new Error(`${strategy}: ${message.message}`);
          }
          if (message.strategy !== strategy) {
            throw new Error(
              `worker answered ${message.strategy} when asked for ${strategy}`,
            );
          }
          results.set(strategy, message.runs);
        }
      }),
    );
  } finally {
    await Promise.all(workers.map((worker) => worker.close()));
  }
  return results;
}

/**
 * Spawn one worker thread per job. Each worker imports the game code through
 * Vite itself (the launcher does the same in the main thread), so it needs no
 * build step and no shared module state.
 */
export function nodeWorkerSpawn(options: {
  url: URL;
  root: string;
}): SpawnWorker {
  return (config) => {
    const worker = new Worker(options.url, {
      workerData: { root: options.root, config },
    });
    const inbox: WorkerMessage[] = [];
    const waiters: Array<{
      resolve: (message: WorkerMessage) => void;
      reject: (error: Error) => void;
    }> = [];
    const settle = (error: Error) => {
      while (waiters.length) waiters.shift()!.reject(error);
    };

    worker.on("message", (message: WorkerMessage) => {
      const waiter = waiters.shift();
      if (waiter) waiter.resolve(message);
      else inbox.push(message);
    });
    worker.on("error", settle);
    worker.on("exit", (code) => {
      settle(new Error(`sim worker exited early (code ${code})`));
    });

    return {
      post: (command) => worker.postMessage(command),
      next: () => {
        const queued = inbox.shift();
        if (queued) return Promise.resolve(queued);
        return new Promise<WorkerMessage>((resolve, reject) =>
          waiters.push({ resolve, reject }),
        );
      },
      close: async () => {
        await worker.terminate();
      },
    };
  };
}

/** One parallel worker's run config: everything except the strategy itself. */
export type StrategyTaskConfig = {
  /** Parsed `--overrides` file (null when the run has none). */
  overrides: unknown;
  /** `--set` expressions, applied in order after the file. */
  sets: string[];
  runs: number;
  seed: number;
  /** The run's options; the queue fills in `strategy` per task. */
  options: Omit<SimOptions, "strategy">;
};

/**
 * Load the sim data once — overrides and sets included, so a worker sees the
 * same world as the main thread — and simulate one strategy per call. This is
 * what `scripts/econ-sim-worker.mjs` runs inside each worker thread.
 */
export function createStrategyRunner(config: StrategyTaskConfig) {
  const raw = defaultRawData();
  if (config.overrides) applyOverridesObject(raw, config.overrides);
  for (const expr of config.sets) applySetOverride(raw, expr);
  const data = loadSimData(raw);
  return (strategy: AnyStrategyId): RunResult[] =>
    simulateMany(
      data,
      { ...config.options, strategy },
      config.seed,
      config.runs,
    );
}
