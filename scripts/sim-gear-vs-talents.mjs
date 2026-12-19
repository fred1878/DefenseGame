// Gear vs talents on the same save: for every captured night save, rate the
// build three ways with the sim's own power model — gear only (talents
// removed), talents only (nothing equipped) and both — so the split is not
// confounded by different gear rolls or by the extra nights a weaker build
// replays.
//
//   node scripts/sim-gear-vs-talents.mjs [--strategies balanced,blade]
//       [--nights 5,10,15,20] [--runs 40] [--seed 1] [--out DIR]
//
// Writes summary.json and summary.md to --out (default sim-output/gear-vs-talents)
// and prints the Markdown.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runnerImport } from "vite";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const entry = path.join(
  fs.mkdtempSync(path.join(os.tmpdir(), "gear-vs-talents-")),
  "entry.ts",
);
const modules = {
  simulate: "src/sim/economy/simulate.ts",
  simData: "src/sim/economy/simData.ts",
  power: "src/sim/economy/power.ts",
  fights: "src/sim/economy/fights.ts",
  talentAbilities: "src/talents/talentAbilities.ts",
  talentEffects: "src/talents/talentEffects.ts",
  talentRanks: "src/talents/talentRanks.ts",
};
fs.writeFileSync(
  entry,
  Object.entries(modules)
    .map(
      ([name, file]) =>
        `export * as ${name} from ${JSON.stringify(path.join(root, file))};`,
    )
    .join("\n"),
);
const { module: lib } = await runnerImport(entry, {
  root,
  configFile: false,
  logLevel: "error",
});
const {
  simulate: sim,
  simData,
  power,
  fights,
  talentAbilities,
  talentEffects,
  talentRanks,
} = lib;

const argv = process.argv.slice(2);
const flags = new Map();
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a.startsWith("--")) flags.set(a, argv[++i]);
}
const list = (name, fallback) =>
  (flags.get(name) ?? fallback).split(",").filter(Boolean);
const strategies = list("--strategies", "balanced,blade,no-spend");
const nights = list("--nights", "5,10,15,20").map(Number);
const runs = Number(flags.get("--runs") ?? 40);
const baseSeed = Number(flags.get("--seed") ?? 1);
const out = path.resolve(
  root,
  flags.get("--out") ?? "sim-output/gear-vs-talents",
);

const raw = simData.defaultRawData();
const data = simData.loadSimData(raw);
const model = power.DEFAULT_POWER_MODEL;

/** The save with one side of the build removed. */
function variant(save, kind) {
  const s = structuredClone(save);
  if (kind === "gear") s.talents = { ranks: {}, earned: 0 };
  if (kind === "talents") s.gear = { ...s.gear, equipped: {} };
  return s;
}

/** Power and night pressure for one variant, with the save's own bar. */
function rate(save) {
  const bonus = talentEffects.talentBonus(data.talents, save.talents);
  const abilities = talentAbilities.talentAbilities(data.talents, save.talents);
  const p = power.playerPower(
    data.catalog,
    save.gear,
    model,
    bonus,
    abilities,
    save.spellBar.slots,
  );
  const pressure = fights.savePressure(data, save, model);
  return {
    powerRatio: pressure.powerRatio,
    winChance: pressure.winChance,
    offenceDps: p.offenceDps,
    weaponDps: p.weaponDps,
    ehp: p.ehp,
    spellPowerPct: p.spellPowerPct,
    attackSpeedPct: p.attackSpeedPct,
  };
}

const rows = [];
for (const strategy of strategies) {
  for (let i = 0; i < runs; i++) {
    const seed = baseSeed + i;
    const seen = new Set();
    sim.simulateRun(
      data,
      {
        ...sim.defaultSimOptions(data),
        strategy,
        onNightStart: (save) => {
          if (!nights.includes(save.night) || seen.has(save.night)) return;
          seen.add(save.night);
          rows.push({
            strategy,
            seed,
            night: save.night,
            spentGear: save.gear.items.length,
            talentPoints: talentRanks.pointsSpent(save.talents),
            both: rate(save),
            gear: rate(variant(save, "gear")),
            talents: rate(variant(save, "talents")),
          });
        },
      },
      seed,
    );
  }
}

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  if (!s.length) return 0;
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};

/** Median of each metric for each variant, per strategy and night. */
const cells = new Map();
for (const r of rows) {
  const key = `${r.strategy}|${r.night}`;
  const cell = cells.get(key) ?? {
    strategy: r.strategy,
    night: r.night,
    n: 0,
    talentPoints: [],
    both: [],
    gear: [],
    talents: [],
  };
  cell.n++;
  cell.talentPoints.push(r.talentPoints);
  cell.both.push(r.both);
  cell.gear.push(r.gear);
  cell.talents.push(r.talents);
  cells.set(key, cell);
}
const summary = [...cells.values()]
  .sort((a, b) => a.strategy.localeCompare(b.strategy) || a.night - b.night)
  .map((c) => {
    const med = (side, key) => median(c[side].map((x) => x[key]));
    const both = med("both", "powerRatio");
    const gear = med("gear", "powerRatio");
    const talents = med("talents", "powerRatio");
    return {
      strategy: c.strategy,
      night: c.night,
      saves: c.n,
      talentPoints: median(c.talentPoints),
      powerRatio: { gear, talents, both },
      // Share of the full build's power that disappears when that side is
      // pulled out. The two do not sum to 100%: talents mostly multiply gear
      // stats, so removing either side alone costs a lot.
      losePct: {
        gear: (100 * (both - gear)) / both,
        talents: (100 * (both - talents)) / both,
      },
      offenceDps: {
        gear: med("gear", "offenceDps"),
        talents: med("talents", "offenceDps"),
        both: med("both", "offenceDps"),
      },
      ehp: {
        gear: med("gear", "ehp"),
        talents: med("talents", "ehp"),
        both: med("both", "ehp"),
      },
      winChance: {
        gear: med("gear", "winChance"),
        talents: med("talents", "winChance"),
        both: med("both", "winChance"),
      },
    };
  });

const f = (x) => x.toFixed(2);
const pct = (x) => `${Math.round(x)}%`;
const md = [
  "# Gear vs talents on the same save",
  "",
  `${strategies.length} strategies × ${runs} campaigns, seed ${baseSeed}. Every night save is rated three ways: gear only (talents removed), talents only (nothing equipped) and both. Power ratio and win chance come from the shipped model (${model.offenceWeight}/${model.defenceWeight}/${model.wallWeight} offence/defence/wall). Medians over ${rows.length} captured saves.`,
  "",
  "Power is the model's power ratio. `Lose gear` / `Lose talents` is the share of the full build's ratio that disappears when that side is removed. The two do not sum to 100%: most talents multiply gear stats, so removing either side alone costs a lot.",
  "",
  "| Strategy | Night | Talent points | Power: gear only | Power: talents only | Power: both | Lose gear | Lose talents |",
  "|---|---|---|---|---|---|---|---|",
  ...summary.map(
    (r) =>
      `| ${r.strategy} | ${r.night} | ${r.talentPoints} | ${f(r.powerRatio.gear)} | ${f(r.powerRatio.talents)} | ${f(r.powerRatio.both)} | ${pct(r.losePct.gear)} | ${pct(r.losePct.talents)} |`,
  ),
  "",
  "| Strategy | Night | Offence DPS: gear | Offence DPS: talents | Offence DPS: both | EHP: gear | EHP: talents | EHP: both |",
  "|---|---|---|---|---|---|---|---|",
  ...summary.map(
    (r) =>
      `| ${r.strategy} | ${r.night} | ${Math.round(r.offenceDps.gear)} | ${Math.round(r.offenceDps.talents)} | ${Math.round(r.offenceDps.both)} | ${Math.round(r.ehp.gear)} | ${Math.round(r.ehp.talents)} | ${Math.round(r.ehp.both)} |`,
  ),
  "",
  "| Strategy | Night | Win chance: gear | Win chance: talents | Win chance: both |",
  "|---|---|---|---|---|",
  ...summary.map(
    (r) =>
      `| ${r.strategy} | ${r.night} | ${f(r.winChance.gear)} | ${f(r.winChance.talents)} | ${f(r.winChance.both)} |`,
  ),
  "",
].join("\n");

fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(
  path.join(out, "summary.json"),
  `${JSON.stringify(summary, null, 1)}\n`,
);
fs.writeFileSync(path.join(out, "summary.md"), `${md}\n`);
console.log(md);
