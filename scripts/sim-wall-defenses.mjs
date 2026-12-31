// Wall-defense power per wall level and night (follow-up 10/11/12).
//   node scripts/sim-wall-defenses.mjs [-- --set wall_defenses.wall_sentry.tiers.0.damage=6]
//       [--choose wall_sentry=1] [--tiers] [--night 20]
// Prints the modelled wall-defense damage, control uptime, wall-damage cut
// and Beacon Flare wall HP for each wall level against the chosen nights.
// --tiers compares every unlocked tier of the tiered defenses at wall L10
// (with the other --choose pins held), showing capped and raw damage.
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
const systems = await run("src/systems/wallDefenses.ts");
const raw = simData.defaultRawData();
const args = process.argv.slice(2);
const choices = {};
let tiersMode = false;
let compareNight = 20;
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--set") simData.applySetOverride(raw, args[++i]);
  else if (args[i] === "--choose") {
    const [id, value] = String(args[++i]).split("=");
    if (value === "auto") delete choices[id];
    else choices[id] = Number(value);
  } else if (args[i] === "--tiers") tiersMode = true;
  else if (args[i] === "--night") compareNight = Number(args[++i]);
}
const data = simData.loadSimData(raw);
const nights = [1, 3, 6, 10, 15, 20, 25]
  .map((n) => data.nights.find((d) => d.night === n))
  .filter(Boolean);
const fmt = (x, d = 0) => x.toFixed(d);
const show = (p, night) => {
  const cap =
    Math.max(0, night.totalHp) * wall.DEFAULT_WALL_DEFENSE_MODEL.maxKillShare;
  const rawDamage = p.rawDamage ?? p.damage;
  const capped = p.damage < rawDamage - 1e-6;
  return {
    damage: fmt(p.damage).padStart(6),
    pct: fmt(
      night.totalHp > 0 ? (p.damage / night.totalHp) * 100 : 0,
      1,
    ).padStart(4),
    raw: fmt(rawDamage).padStart(6),
    cap: (capped ? "yes" : "no").padStart(3),
    control: fmt(p.control, 2).padStart(7),
    wallCut: fmt(p.wallDamageCut, 2).padStart(7),
    wallHp: fmt(p.wallHp).padStart(6),
    capAt: fmt(cap),
  };
};

if (tiersMode) {
  const night =
    data.nights.find((d) => d.night === compareNight) ??
    data.nights[data.nights.length - 1];
  console.log(
    `\nTier choices at wall L10 — night ${night.night} (HP ${fmt(night.totalHp)}, wall damage ${fmt(night.totalWallDamage)}, cap ${fmt(night.totalHp * wall.DEFAULT_WALL_DEFENSE_MODEL.maxKillShare)})`,
  );
  console.log(
    "defense            tier        damage  %HP     raw  cap  control  wallCut  wallHp",
  );
  for (const id of ["wall_sentry", "pitch_spouts", "wall_scorpion"]) {
    const def = data.wallDefenses[id];
    const unlocked = def.tiers.filter((t) => t.level <= 10);
    const rows = [
      { name: systems.WALL_DEFENSE_AUTO_LABEL, level: null },
      ...unlocked,
    ];
    for (const row of rows) {
      const pick = { ...choices };
      if (row.level === null) delete pick[id];
      else pick[id] = row.level;
      const p = wall.wallDefensePower(
        data.wallDefenses,
        10,
        night,
        600,
        undefined,
        pick,
      );
      const cell = show(p, night);
      const label =
        row.level === null ? row.name : `${row.name} (L${row.level})`;
      console.log(
        `${id.padEnd(18)} ${label.padEnd(22)} ${cell.damage}  ${cell.pct}  ${cell.raw}  ${cell.cap}  ${cell.control}  ${cell.wallCut}  ${cell.wallHp}`,
      );
    }
  }
  console.log("");
} else {
  for (const night of nights) {
    console.log(
      `\nNight ${night.night}: HP ${fmt(night.totalHp)}, wall damage ${fmt(night.totalWallDamage)}, enemies ${night.enemyCount}, spawn ${fmt(night.spawnSpanSec)}s`,
    );
    console.log("wall  damage  %HP    control  wallCut  wallHp");
    for (let level = 0; level <= 10; level++) {
      const p = wall.wallDefensePower(
        data.wallDefenses,
        level,
        night,
        100 + level * 50,
        undefined,
        choices,
      );
      const cell = show(p, night);
      console.log(
        `${String(level).padStart(4)}  ${cell.damage}  ${cell.pct}  ${cell.control}  ${cell.wallCut}  ${cell.wallHp}`,
      );
    }
  }
}
