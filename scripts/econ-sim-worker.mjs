// One worker of `npm run sim:economy -- --jobs N` (see docs/ECONOMY_SIM.md).
// The main thread keeps the shared strategy queue: it hands this worker a
// strategy, the worker answers with that strategy's runs and waits for the next
// one until the queue is empty. Loading the game code through Vite happens once
// here, exactly like the launcher does it in the main thread.
import path from "node:path";
import { parentPort, workerData } from "node:worker_threads";
import { runnerImport } from "vite";

const { root, config } = workerData;
const { module } = await runnerImport(
  path.join(root, "src/sim/economy/parallel.ts"),
  { root, configFile: false, logLevel: "error" },
);
const run = module.createStrategyRunner(config);

parentPort.on("message", (message) => {
  if (message.type === "end") {
    parentPort.close();
    return;
  }
  try {
    parentPort.postMessage({
      type: "result",
      strategy: message.strategy,
      runs: run(message.strategy),
    });
  } catch (err) {
    parentPort.postMessage({
      type: "error",
      strategy: message.strategy,
      message: String(err?.stack ?? err),
    });
  }
});
