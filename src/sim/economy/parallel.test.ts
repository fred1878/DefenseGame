import { describe, expect, it } from "vitest";
import {
  runStrategyQueue,
  type SpawnWorker,
  type StrategyTaskConfig,
  type WorkerCommand,
  type WorkerHandle,
  type WorkerMessage,
} from "./parallel";
import type { AnyStrategyId, RunResult } from "./simulate";

const config: StrategyTaskConfig = {
  overrides: null,
  sets: [],
  runs: 1,
  seed: 1,
  options: {} as StrategyTaskConfig["options"],
};

/** A worker that answers after `delay` ms; `fail` makes it error instead. */
function fakeWorker(
  behave: (strategy: AnyStrategyId) => Promise<WorkerMessage>,
): WorkerHandle {
  const inbox: WorkerMessage[] = [];
  const waiters: Array<(message: WorkerMessage) => void> = [];
  return {
    post: (command: WorkerCommand) => {
      if (command.type !== "task") return;
      void behave(command.strategy).then((message) => {
        const waiter = waiters.shift();
        if (waiter) waiter(message);
        else inbox.push(message);
      });
    },
    next: () => {
      const queued = inbox.shift();
      if (queued) return Promise.resolve(queued);
      return new Promise<WorkerMessage>((resolve) => waiters.push(resolve));
    },
    close: async () => {},
  };
}

const answer =
  (delay = 0) =>
  async (strategy: AnyStrategyId): Promise<WorkerMessage> => {
    if (delay) await new Promise((r) => setTimeout(r, delay));
    return { type: "result", strategy, runs: [] as RunResult[] };
  };

describe("strategy queue", () => {
  it("runs every strategy exactly once", async () => {
    const strategies: AnyStrategyId[] = [
      "balanced",
      "saver",
      "tank",
      "ranged",
      "hybrid",
    ];
    const started: AnyStrategyId[] = [];
    const spawn: SpawnWorker = () =>
      fakeWorker(async (strategy) => {
        started.push(strategy);
        return answer()(strategy);
      });
    const results = await runStrategyQueue(strategies, 2, spawn, config);
    expect(started.sort()).toEqual([...strategies].sort());
    expect([...results.keys()].sort()).toEqual([...strategies].sort());
  });

  it("hands a finished worker the next strategy instead of a static half", async () => {
    // One slow strategy would pin a static split to its half; with one shared
    // queue the fast worker takes everything else and finishes first.
    const strategies: AnyStrategyId[] = ["ranged", "saver", "tank", "hybrid"];
    const counts: number[] = [0, 0];
    let spawned = 0;
    let releaseSlow: () => void = () => undefined;
    const slow = new Promise<void>((resolve) => {
      releaseSlow = resolve;
    });
    const spawn: SpawnWorker = () => {
      const id = spawned++;
      counts[id] = 0;
      return fakeWorker(async (strategy) => {
        counts[id] = (counts[id] ?? 0) + 1;
        // Hold the first strategy until the other worker has drained the
        // queue, so the result does not depend on real timer ordering.
        if (strategy === "ranged") await slow;
        else if (strategy === "hybrid") releaseSlow();
        await Promise.resolve();
        return { type: "result", strategy, runs: [] };
      });
    };
    const results = await runStrategyQueue(strategies, 2, spawn, config);
    expect(results.size).toBe(strategies.length);
    expect(counts).toEqual([1, 3]);
  });

  it("caps workers at the number of strategies", async () => {
    let spawned = 0;
    const spawn: SpawnWorker = () => {
      spawned += 1;
      return fakeWorker(answer());
    };
    await runStrategyQueue(["balanced"], 4, spawn, config);
    expect(spawned).toBe(1);
  });

  it("fails the run when a worker reports an error", async () => {
    const spawn: SpawnWorker = () =>
      fakeWorker(async (strategy) => ({
        type: "error",
        strategy,
        message: "boom",
      }));
    await expect(
      runStrategyQueue(["balanced", "saver"], 2, spawn, config),
    ).rejects.toThrow(/balanced: boom/);
  });
});
