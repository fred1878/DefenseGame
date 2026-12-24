// Wall-defense power per wall level and night (follow-up 10/11).
//   node scripts/sim-wall-defenses.mjs [-- --set wall_defenses.wall_sentry.tiers.0.damage=6]
// Prints the modelled wall-defense damage, control uptime, wall-damage cut
// and Beacon Flare wall HP for each wall level against the chosen nights.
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
const wall = await run("src/sim/economy/wallDefensePower.ts");
const raw = simData.defaultRawData();
const args = process.argv.slice(2);
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--set") simData.applySetOverride(raw, args[++i]);
}
const data = simData.loadSimData(raw);
const nights = [1, 3, 6, 10, 15, 20, 25]
  .map((n) => data.nights.find((d) => d.night === n))
  .filter(Boolean);
const fmt = (x, d = 0) => x.toFixed(d);
for (const night of nights) {
  console.log(
    `\nNight ${night.night}: HP ${fmt(night.totalHp)}, wall damage ${fmt(night.totalWallDamage)}, enemies ${night.enemyCount}, spawn ${fmt(night.spawnSpanSec)}s`,
  );
  console.log("wall  damage  %HP    control  wallCut  wallHp");
  for (let level = 0; level <= 10; level++) {
    // Stand-in wall HP (base 100 + 50 per level) so Beacon Flare shows up.
    const p = wall.wallDefensePower(
      data.wallDefenses,
      level,
      night,
      100 + level * 50,
    );
    const pct = night.totalHp > 0 ? (p.damage / night.totalHp) * 100 : 0;
    console.log(
      `${String(level).padStart(4)}  ${fmt(p.damage).padStart(6)}  ${fmt(pct, 1).padStart(4)}  ${fmt(p.control, 2).padStart(7)}  ${fmt(p.wallDamageCut, 2).padStart(7)}  ${fmt(p.wallHp).padStart(6)}`,
    );
  }
}
