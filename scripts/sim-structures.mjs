// Structure power and breach table for balance work (docs/STRUCTURES.md, "Balance and sim").
//   npm run sim:structures [-- --set structures.breach.structureDmgMul=2]
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runnerImport } from "vite";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const run = async (file) =>
  (
    await runnerImport(path.join(root, file), {
      root,
      configFile: false,
      logLevel: "error",
    })
  ).module;
const simData = await run("src/sim/economy/simData.ts");
const report = await run("src/sim/economy/structureReport.ts");
const raw = simData.defaultRawData();
const args = process.argv.slice(2);
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--set") simData.applySetOverride(raw, args[++i]);
}
console.log(report.structureReportText(simData.loadSimData(raw), raw));
