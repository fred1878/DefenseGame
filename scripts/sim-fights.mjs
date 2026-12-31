// Real-fight harness for the economy sim's win model (docs/ECONOMY_SIM.md,
// "Checking the model against real fights").
//
//   npm run sim:fights -- [run] [--nights 3,5,10] [--strategies all|diverse|balanced,no-spend]
//       [--tiers p10,p50,p90] [--stratify power|gear] [--behind] [--repeats 1]
//       [--runs 150] [--overrides candidate.json] [--out sim-output/fights/NAME]
//       [--workers 8] [--fight-timeout 900000] [--max-game-ms 300000] [--build]
//       [--full-cast] [--bars cooldown,frost,lightning]
//       [--schools generic,fire,frost,lightning]
//       [--school-talents dirge-choir,requiem-choir,...] [--no-auto-attack]
//       [--saves DIR/snapshots.json] [--resume] [--realtime] [--seed 1]
//   npm run sim:fights -- report DIR [DIR...]   predicted vs real, with
//       [--model a.json[,b.json]] [--bootstrap 2000]; several models are
//       scored on the same fights with a paired interval
//   npm run sim:fights -- fit DIR [DIR...]      refit the model knobs and the
//       per-night / per-strategy calibration layer
//       [--min-night 13] [--model start.json] [--fix knob=v,...]
//       [--calibrate-only] [--night-lambda 4|auto] [--strategy-lambda 1]
//       [--night-cv] [--night-lambdas 0.5,1,2,4,10,25,50,100]
//       [--per-regime] [--out fitted.json]
//   npm run sim:fights -- sweep DIR [DIR...]    one knob's log-loss curve, others pinned
//       [--knob crowdControl] [--values 0,0.1,...] [--min-night 13] [--model x.json] [--out sweep.json]
//   npm run sim:fights -- wall DIR [DIR...]     refit the wall-defense model
//       (power model held at shipped defaults) [--min-night 1] [--fix knob=v]
//       [--out fitted-wall.json]
//   npm run sim:fights -- tally DIR [DIR...]    damage tally vs the model's DPS
//   npm run sim:fights -- nights DIR [DIR...]  measured night difficulty and
//       per-base power from the run's fights (needs saves + results)
//   npm run sim:fights -- recover LOG [LOG...] [--out results.jsonl]
//       rebuild results.jsonl from FIGHT_RESULT lines in a downloaded job log
//   npm run sim:fights -- perturb DIR          replay DIR's saves with one input changed
//       [--wall 1.25,0.8] [--armour 1.25,0.8] [--no-control]
//       [--enemy grunt@10=0.5,grunt@10=2,...]  scale one body's count on one night
//       [--strategies balanced] [--tiers p50] [--nights 7,10,12]
//   (report, fit and tally also take --model fitted.json)
// `perturb` is the one-covariate experiment: the same save is replayed
// (same night/tier/repeat seed) with wall HP or every item's armour scaled,
// or the bar's control spells swapped out, and the report reads the win-rate
// slope by night next to the baseline and paired save by save.
//
// `run` plays the economy sim per strategy, saves the starting save of each
// chosen night at low / median / high power (and, with --behind, a save from
// three nights earlier), replays every save in the real game through
// e2e/win-model.spec.ts (headless Chromium, campaign waves, a simple bot) and
// writes snapshots.json, results.jsonl and summary.md to the out folder.
// --overrides is a sim overrides file ({ "waves": { ... } }); its waves,
// enemies, spells and player parts are also served to the game, so candidate
// waves can be tried without rebuilding.
// --full-cast: the bot holds still through every windup / channel and stops
// to let ready windup spells start (nothing cancels a cast).
// --bars: replay each save once per spell bar: cooldown (the save's own
// spells: cooldown spells longest first, heals, one filler last; default),
// frost or lightning (an element-focused bar, src/sim/economy/spellBars.ts).
// Extra bars are labelled strategy/bar; gear and talents are the save's own.
// --schools: replay each save once per school build: generic (the save
// as it is, cooldown bar) or fire / frost / lightning (the same items and
// talent points rebuilt for that school, src/sim/economy/schoolBuilds.ts).
// `--school-talents` lists spend layouts (default dirge-choir); each
// fire/frost/lightning copy is labelled strategy/school/preset. Generic
// ignores presets. Replaces --bars.
// --no-auto-attack: the bot turns the HUD auto attack off, so the
// player never swings or shoots (only spells, bombs and potions).
// --saves DIR/snapshots.json: replay an earlier run's saves instead of
// playing the sim again (same gear, talents and gold; bars rebuilt).
// --arms: replay each save once per build: both (as it is), gear (talent
// ranks removed) or talents (nothing equipped). Items, rolls, night and bar
// stay put, so the three arms differ in that one side only; each is labelled
// strategy/arm, and `report` shows the real win rate of each on the same saves.
// --resume: keep the out folder's results and play only the missing fights.
// Fights run in fixed 1/60 s game-time steps with a seeded Math.random, so
// machine load does not change them and a replay repeats the fight;
// --seed N changes the seed, --realtime uses the old real-time loop
// (results then depend on the machine's frame rate).
// --max-game-ms caps a fight at that much game time (default 300000, 5 min):
// a night still running then counts as not won, as MAX_GAME_MS always has.
// --fight-timeout is the wall clock Playwright gives one fight (default
// 900000, 15 min), which has to cover the cap above on a loaded runner: at the
// old 90 s default every fight that ran past it was killed and dropped from
// the sample, and the fights it killed were the long ones - the stalemates
// that end as losses - so a sweep scored a sample with its losses deleted.
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runnerImport } from "vite";
import { contentStamp } from "./sim-stamp.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
// One module graph for every import (configs are module state set by
// loadSimData), so load the sim through a single temporary entry file.
const entry = path.join(
  fs.mkdtempSync(path.join(os.tmpdir(), "sim-fights-")),
  "entry.ts",
);
fs.writeFileSync(
  entry,
  [
    "simulate",
    "simData",
    "power",
    "fights",
    "spellBars",
    "schoolBuilds",
    "schoolTalentPresets",
    "perturb",
    "nightPower",
    "wallDefensePower",
  ]
    .map(
      (m) =>
        `export * as ${m} from ${JSON.stringify(path.join(root, "src/sim/economy", `${m}.ts`))};`,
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
  spellBars,
  schoolBuilds,
  schoolTalentPresets,
  perturb,
  nightPower,
  wallDefensePower: wallModel,
} = lib;

const argv = process.argv.slice(2);
const command = [
  "run",
  "report",
  "fit",
  "wall",
  "sweep",
  "tally",
  "perturb",
  "nights",
  "recover",
].includes(argv[0])
  ? argv.shift()
  : "run";
const flags = new Map();
const positional = [];
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (!a.startsWith("--")) positional.push(a);
  else if (
    [
      "--behind",
      "--build",
      "--full-cast",
      "--no-auto-attack",
      "--no-control",
      "--calibrate-only",
      "--night-cv",
      "--per-regime",
      "--realtime",
      "--resume",
    ].includes(a)
  )
    flags.set(a, "1");
  else flags.set(a, argv[++i]);
}
const flag = (name, fallback) => flags.get(name) ?? fallback;
const list = (name, fallback) =>
  flag(name, fallback).split(",").filter(Boolean);
/** Bootstrap resamples for the report's intervals (0 turns them off). */
const BOOTSTRAP = () => Number(flag("--bootstrap", "2000")) || 0;

/** Served-to-game data files an overrides file may change. */
const GAME_FILES = ["waves", "enemies", "spells", "player"];

/** One finished fight's log line; the recover command reads these back. */
const FIGHT_RESULT_PREFIX = "FIGHT_RESULT ";

/** Result row for the log: one JSON line without the per-second trace. */
function resultLogLine(row) {
  const rest = { ...row };
  delete rest.trace;
  return `${FIGHT_RESULT_PREFIX}${JSON.stringify(rest)}`;
}

function loadData(overrides) {
  const raw = simData.defaultRawData();
  if (overrides) simData.applyOverridesObject(raw, overrides);
  return { raw, data: simData.loadSimData(raw) };
}

function readOverrides(dir) {
  const file = path.join(dir, "overrides.json");
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : null;
}

function modeFor(data, save) {
  const p = power.playerPower(
    data.catalog,
    save.gear,
    power.DEFAULT_POWER_MODEL,
  );
  return p.meleeDps >= p.rangedDps ? "melee" : "ranged";
}

/**
 * Spell bar for the replay, padded to the save's slot count. `cooldown`:
 * the save's own spells, cooldown spells longest first, then heals, then
 * one filler last (src/sim/economy/spellBars.ts). `frost` / `lightning`:
 * an element-focused bar from spellBars.elementBar. Gear and talents stay
 * the save's own.
 */
function barOrder(slots, bar) {
  const ordered =
    bar === "cooldown"
      ? spellBars.autoCastOrder(slots)
      : spellBars.elementBar(slots, bar, slots.length);
  return [
    ...ordered,
    ...Array(Math.max(0, slots.length - ordered.length)).fill(""),
  ];
}

/**
 * Variants of one save next to each other, so fights that run at the same
 * time (and share the machine's load) are of different variants, not one
 * variant early and another late.
 */
function interleave(variants) {
  const n = Math.max(0, ...variants.map((v) => v.length));
  return Array.from({ length: n }, (_, i) =>
    variants.map((v) => v[i]).filter(Boolean),
  ).flat();
}

/** Copies of each snapshot per extra `--bars` order, labelled strategy/bar. */
function withBars(snaps, bars) {
  return interleave(
    bars.map((bar) =>
      snaps.map((snap) => {
        if (bar === "cooldown") return snap;
        const slots = barOrder(snap.save.spellBar.slots, bar);
        return {
          ...snap,
          id: snap.id.replace(snap.strategy, `${snap.strategy}/${bar}`),
          strategy: `${snap.strategy}/${bar}`,
          save: perturb.withBar(snap.save, slots),
        };
      }),
    ),
  );
}

/**
 * Copies of each snapshot per `--arms` build: `both` (as it is), `gear` (the
 * save's talent ranks removed) or `talents` (nothing equipped). The items,
 * rolls, night and bar stay the save's own, so a paired difference between
 * two arms is that side's worth and not a different gear roll or a replay of
 * a night the other build had to play again.
 */
function withArms(data, snaps, arms) {
  return interleave(
    arms.map((arm) =>
      snaps.map((snap) => {
        if (arm === "both") return snap;
        const save =
          arm === "gear"
            ? { ...snap.save, talents: { ranks: {}, earned: 0 } }
            : { ...snap.save, gear: { ...snap.save.gear, equipped: {} } };
        return {
          ...snap,
          id: snap.id.replace(snap.strategy, `${snap.strategy}/${arm}`),
          strategy: `${snap.strategy}/${arm}`,
          ...forReplay(data, save),
        };
      }),
    ),
  );
}

/** Copies of each snapshot per `--schools` build (and optional talent preset). */
function withSchools(data, snaps, schools, talentPresets) {
  const presets =
    talentPresets.length > 0
      ? talentPresets
      : [schoolTalentPresets.DEFAULT_SCHOOL_TALENT_PRESET];
  return interleave(
    schools.map((school) => {
      const layoutPresets = school === "generic" ? [null] : presets;
      return layoutPresets.flatMap((preset) =>
        snaps.map((snap) => {
          const tag = preset ? `${school}/${preset}` : school;
          return {
            ...snap,
            id: snap.id.replace(snap.strategy, `${snap.strategy}/${tag}`),
            strategy: `${snap.strategy}/${tag}`,
            save:
              school === "generic"
                ? snap.save
                : schoolBuilds.schoolSave(
                    data.catalog,
                    data.talents,
                    snap.save,
                    school,
                    preset,
                  ),
          };
        }),
      );
    }),
  );
}

/**
 * Auto-cast every spell-bar slot, longest cooldown first (auto-cast takes
 * the first ready slot, so a no-cooldown filler in front starves the rest);
 * the power model assumes the same rotation.
 */
function forReplay(data, save) {
  const slots = barOrder(save.spellBar.slots, "cooldown");
  return {
    // The save carries pages, so the bar edit has to go through them.
    save: perturb.withBar(save, slots),
    mode: modeFor(data, save),
  };
}

/**
 * Saves from an earlier run's snapshots.json (`--saves`), so a rerun plays
 * the very same saves; extra-bar copies are skipped and the spell bar is
 * rebuilt with the current ordering.
 */
function savedSnapshots(data, file, strategies, nights, tiers) {
  return JSON.parse(fs.readFileSync(path.resolve(file), "utf8"))
    .filter(
      (snap) =>
        strategies.includes(snap.strategy) &&
        nights.includes(snap.night) &&
        tiers.includes(snap.tier),
    )
    .map((snap) => ({ ...snap, ...forReplay(data, snap.save) }));
}

function snapshotsFor(data, strategy, nights, tiers, runs, behind, stratify) {
  const byNight = new Map();
  for (let seed = 1; seed <= runs; seed++) {
    const seen = new Set();
    sim.simulateRun(
      data,
      {
        ...sim.defaultSimOptions(data),
        strategy,
        onNightStart: (save, pressure) => {
          if (seen.has(save.night)) return;
          seen.add(save.night);
          const l = byNight.get(save.night) ?? [];
          l.push({ save: structuredClone(save), pressure, seed });
          byNight.set(save.night, l);
        },
      },
      seed,
    );
  }
  const out = [];
  // `gear` ranks a night's saves by the item levels the run carries, an axis
  // the win model does not read; `power` keeps the historical sample.
  const rank = (s) =>
    stratify === "gear" ? fights.saveInvestment(s.save) : s.pressure.powerRatio;
  const sorted = (n) =>
    (byNight.get(n) ?? []).sort((a, b) => rank(a) - rank(b));
  for (const night of nights) {
    const l = sorted(night);
    if (!l.length) continue;
    for (const tier of tiers) {
      const q = Number(tier.replace(/^p/, "")) / 100;
      const s = l[Math.min(l.length - 1, Math.floor(q * l.length))];
      out.push({
        id: `${strategy}-n${night}-${tier}`,
        night,
        tier,
        strategy,
        seed: s.seed,
        ...forReplay(data, s.save),
      });
    }
    const earlier = sorted(night - 3);
    if (behind && earlier.length) {
      const s = earlier[Math.floor(earlier.length / 2)];
      const save = { ...structuredClone(s.save), night };
      out.push({
        id: `${strategy}-n${night}-behind`,
        night,
        tier: "behind",
        strategy,
        seed: s.seed,
        ...forReplay(data, save),
      });
    }
  }
  return out;
}

/**
 * What ended a lost fight, from its last frame: the wall fell or the player
 * died. A report reads the two apart, so the fit can see a step in the test.
 * Undefined for a won fight, a row without a last frame, or a capped night
 * that ended with neither side at 0 HP.
 */
function endedOn(r) {
  if (r.won) return undefined;
  if ((r.endWallHp ?? 1) <= 0) return "wall";
  if ((r.endPlayerHp ?? 1) <= 0) return "player";
  return undefined;
}

function wallLevelOf(save) {
  return save.buildings.wall ?? 0;
}

function outcomes(dirs, model) {
  const rows = [];
  for (const dir of dirs) {
    const { data } = loadData(readOverrides(dir));
    const snaps = new Map(
      JSON.parse(fs.readFileSync(path.join(dir, "snapshots.json"), "utf8")).map(
        (s) => [s.id, s],
      ),
    );
    const file = path.join(dir, "results.jsonl");
    if (!fs.existsSync(file)) continue;
    for (const line of fs.readFileSync(file, "utf8").split("\n")) {
      if (!line.trim()) continue;
      const r = JSON.parse(line);
      const snap = snaps.get(r.id);
      if (!snap) continue;
      const tally = r.tally ?? {};
      // Damage the player's own weapon and spells dealt, for the quality gate
      // (a win that dealt nothing is a broken fight, not a balance win).
      const damage = Object.keys(tally).length
        ? Object.values(tally).reduce((a, t) => a + (t.damage ?? 0), 0)
        : undefined;
      rows.push({
        night: r.night,
        strategy: snap.strategy,
        variant: snap.variant,
        source: snap.source,
        rep: r.rep,
        tier: snap.tier,
        won: r.won,
        endedOn: endedOn(r),
        predicted: fights.savePressure(data, snap.save, model, snap.strategy)
          .winChance,
        sample: fights.fightSample(data, snap.save, snap.strategy),
        wallLevel: wallLevelOf(snap.save),
        wallChoices: snap.save.wallDefenseChoices,
        tally,
        enemies: r.enemies,
        damage,
        // Mean enemies alive over the sampled seconds (rows are [alive, wall, hp]).
        alive: r.trace?.length
          ? r.trace.reduce((a, t) => a + t[0], 0) / r.trace.length
          : undefined,
        // Game seconds for fixed-step fights, wall seconds for real-time ones.
        seconds: r.gameSeconds ?? r.seconds,
        timedOut: r.timedOut === true,
      });
    }
  }
  return rows;
}

/**
 * Strategies the `diverse` sample replays. The 30-strategy roster repeats
 * itself: blade / melee-dps / balanced / lookahead and the four caster bars
 * hold nearly the same covariates, so the sample pays for near neighbours
 * instead of the ends of each axis. One build per archetype and spend plan
 * covers the axes the fit has to separate — spend (none, gear, walls), gear
 * focus (melee, ranged, spell, survivability), wall HP and control.
 */
const DIVERSE_STRATEGIES = [
  "walls-first", // wall spend first, melee bar: the wall axis
  "gear-first", // gear spend first, no wall: the other spend end
  "no-spend", // drops only: the zero-spend floor
  "destruction", // low gear, fastest clears: the cheap high-damage build
  "ranged", // ranged DPS gear: kiting
  "tank", // wall HP and survivability
  "survivor", // survivor gear: the lowest power ratio and item level
  "kairos", // control build, spell bar, longest campaigns
];

/**
 * `--strategies all` is the 30-strategy roster, not the sweeps;
 * `--strategies diverse` is the eight varied builds above.
 */
function requestedStrategies() {
  const requested = list(
    "--strategies",
    "balanced,spell-caster,ranged,no-spend",
  );
  if (requested.includes("all")) return [...sim.STRATEGY_IDS];
  if (requested.includes("diverse")) return [...DIVERSE_STRATEGIES];
  return requested;
}

async function runFights() {
  const nights = list("--nights", "3,5,7,9,10,12,14,16,18,20").map(Number);
  const strategies = requestedStrategies();
  const tiers = list("--tiers", "p10,p50,p90");
  const runs = Number(flag("--runs", "150"));
  const repeats = Number(flag("--repeats", "1"));
  const stratify = flag("--stratify", "power");
  if (!["power", "gear"].includes(stratify))
    throw new Error('--stratify needs "power" or "gear"');
  const overridesFile = flag("--overrides", "");
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const out = path.resolve(root, flag("--out", `sim-output/fights/${stamp}`));
  fs.mkdirSync(out, { recursive: true });
  const overrides = overridesFile
    ? JSON.parse(fs.readFileSync(overridesFile, "utf8"))
    : null;
  const { raw, data } = loadData(overrides);
  let dataDir = "";
  if (overrides) {
    fs.writeFileSync(
      path.join(out, "overrides.json"),
      JSON.stringify(overrides, null, 1),
    );
    dataDir = path.join(out, "data");
    fs.mkdirSync(dataDir, { recursive: true });
    for (const id of GAME_FILES) {
      if (id in overrides)
        fs.writeFileSync(
          path.join(dataDir, `${id}.json`),
          JSON.stringify(raw[id]),
        );
    }
  }
  const base = flag("--saves", "")
    ? savedSnapshots(data, flag("--saves", ""), strategies, nights, tiers)
    : strategies.flatMap((s, i) =>
        snapshotsFor(
          data,
          s,
          nights,
          tiers,
          runs,
          flags.has("--behind") && i === 0,
          stratify,
        ),
      );
  const arms = list("--arms", "both");
  for (const arm of arms) {
    if (!["both", "gear", "talents"].includes(arm))
      throw new Error('--arms needs "both", "gear" or "talents"');
  }
  const armed = withArms(data, base, arms);
  const snaps = flags.has("--schools")
    ? withSchools(
        data,
        armed,
        list("--schools", ""),
        list("--school-talents", ""),
      )
    : withBars(armed, list("--bars", "cooldown"));
  fs.writeFileSync(
    path.join(out, "snapshots.json"),
    `${JSON.stringify(snaps)}\n`,
  );
  console.log(
    `${snaps.length} snapshots × ${repeats} → ${path.relative(root, out)}`,
  );
  ensureBuild();
  const results = path.join(out, "results.jsonl");
  // --resume: keep finished fights and play only the snapshots missing a
  // result (needs the same snapshots, e.g. with --saves).
  let toPlay = path.join(out, "snapshots.json");
  if (flags.has("--resume") && fs.existsSync(results)) {
    const done = new Set(
      fs
        .readFileSync(results, "utf8")
        .split("\n")
        .filter(Boolean)
        .map((line) => {
          const r = JSON.parse(line);
          return `${r.id}#${r.rep}`;
        }),
    );
    const pending = snaps.filter(
      (s) =>
        !Array.from({ length: repeats }, (_, i) => `${s.id}#${i + 1}`).every(
          (k) => done.has(k),
        ),
    );
    toPlay = path.join(out, "pending.json");
    fs.writeFileSync(toPlay, `${JSON.stringify(pending)}\n`);
    console.log(`resuming: ${pending.length} snapshots still to play`);
  } else {
    fs.rmSync(results, { force: true });
  }
  await playFights({ out, toPlay, results, dataDir, repeats });
}

/**
 * Play the pending snapshots and report. A failed Playwright run, or one that
 * recorded no fight, is fatal: the old warning let an Actions run skip the
 * @manual spec (playwright.config.ts filters those under CI) and commit a
 * 0-fight sweep as if it were evidence.
 */
function ensureBuild() {
  if (
    flags.has("--build") ||
    !fs.existsSync(path.join(root, "dist/index.html"))
  ) {
    const b = spawnSync("npm", ["run", "build:e2e"], {
      cwd: root,
      stdio: "inherit",
    });
    if (b.status !== 0) process.exit(b.status ?? 1);
  }
}

/**
 * Live fight counter: follows the results file as Playwright workers append
 * rows, logs each finished row as a FIGHT_RESULT line, and prints progress so
 * a canceled or stopped run can rebuild results.jsonl from its job log.
 */
function watchFightProgress(results, total) {
  let fd = null;
  let offset = 0;
  let done = 0;
  let lastCount = 0;
  let lastAt = Date.now();
  let lastProgressAt = Date.now();
  let pending = Buffer.alloc(0);
  // --resume keeps earlier rows; only new fights go to this run's log.
  if (fs.existsSync(results)) {
    fd = fs.openSync(results, "r");
    offset = fs.fstatSync(fd).size;
  }
  const emit = (line) => {
    if (!line.trim()) return;
    done++;
    let row;
    try {
      row = JSON.parse(line);
    } catch {
      console.warn(`unreadable result row in ${results}`);
      return;
    }
    // Write synchronously so a signal handler's process.exit cannot drop this
    // row before the log pipe reads it.
    fs.writeSync(1, `${resultLogLine(row)}\n`);
  };
  const readNewRows = () => {
    if (fd === null) {
      if (!fs.existsSync(results)) return;
      fd = fs.openSync(results, "r");
    }
    const size = fs.fstatSync(fd).size;
    if (size <= offset) return;
    const buf = Buffer.alloc(size - offset);
    const read = fs.readSync(fd, buf, 0, buf.length, offset);
    offset += read;
    pending = Buffer.concat([pending, buf.subarray(0, read)]);
    for (;;) {
      const nl = pending.indexOf(10);
      if (nl < 0) break;
      emit(pending.subarray(0, nl).toString("utf8").replace(/\r$/, ""));
      pending = pending.subarray(nl + 1);
    }
  };
  const flushPending = () => {
    if (!pending.length) return;
    emit(pending.toString("utf8"));
    pending = Buffer.alloc(0);
  };
  const print = () => {
    const shown = Math.min(done, total);
    console.log(
      `progress: ${shown}/${total} fights done, ${Math.max(0, total - shown)} remaining`,
    );
  };
  readNewRows();
  print();
  const timer = setInterval(() => {
    readNewRows();
    const now = Date.now();
    if (
      (done !== lastCount && now - lastProgressAt >= 5_000) ||
      now - lastAt >= 30_000
    ) {
      lastCount = done;
      lastProgressAt = now;
      lastAt = now;
      print();
    }
  }, 1_000);
  let stopped = false;
  return {
    stop() {
      if (stopped) return;
      stopped = true;
      clearInterval(timer);
      readNewRows();
      flushPending();
      print();
      if (fd !== null) fs.closeSync(fd);
      fd = null;
    },
  };
}

/** One FIGHT_RESULT line's row, null when the line has no marker. */
function parsedResultLine(line) {
  const at = line.indexOf(FIGHT_RESULT_PREFIX);
  if (at < 0) return null;
  let row;
  try {
    row = JSON.parse(line.slice(at + FIGHT_RESULT_PREFIX.length).trim());
  } catch {
    return undefined;
  }
  if (
    !row ||
    typeof row !== "object" ||
    Array.isArray(row) ||
    typeof row.id !== "string"
  )
    return undefined;
  return row;
}

/** Add one log line's row; returns "malformed", "duplicate" or null. */
function addRecoveredRow(rows, line) {
  const row = parsedResultLine(line);
  if (row === null) return null;
  if (row === undefined) return "malformed";
  const key = row.rep === undefined ? null : `${row.id}#${row.rep}`;
  if (key === null) {
    rows.set(Symbol(), row);
    return null;
  }
  const duplicate = rows.has(key);
  rows.set(key, row);
  return duplicate ? "duplicate" : null;
}

/**
 * Rebuild results.jsonl from the FIGHT_RESULT lines in downloaded job logs.
 * Duplicate id/rep rows keep the last line, so retries do not double-count.
 */
function recoverResults(files) {
  if (!files.length) throw new Error("recover needs a log file");
  const rows = new Map();
  let malformed = 0;
  let duplicates = 0;
  for (const file of files) {
    const log = fs.readFileSync(path.resolve(file), "utf8");
    for (const line of log.split(/\r?\n/)) {
      const result = addRecoveredRow(rows, line);
      if (result === "malformed") malformed++;
      if (result === "duplicate") duplicates++;
    }
  }
  const out = path.resolve(flag("--out", "results.jsonl"));
  if (!rows.size)
    throw new Error(
      `no ${FIGHT_RESULT_PREFIX.trim()} lines in ${files.join(", ")}`,
    );
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(
    out,
    [...rows.values()].map((row) => `${JSON.stringify(row)}\n`).join(""),
  );
  console.log(
    `recovered ${rows.size} fight(s) from ${files.length} log(s) → ${out}`,
  );
  if (duplicates)
    console.log(`kept the last of ${duplicates} duplicate row(s)`);
  if (malformed) console.warn(`skipped ${malformed} unreadable result line(s)`);
}

/** `done` prints the out folder's summary (the perturb report overrides it). */
async function playFights({
  out,
  toPlay,
  results,
  dataDir,
  repeats,
  done = () => report([out]),
}) {
  // A fight the watchdog kills is dropped from the sample, and the fights it
  // kills are the long ones (the stalemates that end as losses), so the
  // sample keeps its losses only if the wall clock covers the game-time cap.
  const fightTimeout = flag("--fight-timeout", "900000");
  const maxGameMs = flag("--max-game-ms", "300000");
  const pending = fs.existsSync(toPlay)
    ? JSON.parse(fs.readFileSync(toPlay, "utf8")).length
    : 0;
  const total = pending * repeats;
  const progress = watchFightProgress(results, total);
  const child = spawn(
    "npx",
    [
      "playwright",
      "test",
      "e2e/win-model.spec.ts",
      "--project=chromium",
      "--reporter=dot",
      `--timeout=${fightTimeout}`,
      // A fight that never reaches the fight (a cold tab's boot timeout)
      // leaves no result row, so one retry is cheap and keeps it in the sample.
      "--retries=1",
    ],
    {
      cwd: root,
      stdio: "inherit",
      env: {
        ...process.env,
        // The win-model spec is @manual and CI filters those out; the
        // harness is the one caller that wants it on a CI machine.
        CI: "",
        E2E_WORKERS: flag("--workers", "8"),
        WIN_MODEL_MAX_GAME_MS: maxGameMs,
        WIN_MODEL_FULL_CAST: flags.has("--full-cast") ? "1" : "",
        WIN_MODEL_AUTO_ATTACK: flags.has("--no-auto-attack") ? "0" : "1",
        WIN_MODEL_REALTIME: flags.has("--realtime") ? "1" : "",
        WIN_MODEL_SEED: flag("--seed", "1"),
        WIN_MODEL_SNAPSHOTS: toPlay,
        WIN_MODEL_RESULTS: results,
        WIN_MODEL_REPEATS: String(repeats),
        WIN_MODEL_DATA_DIR: dataDir,
      },
    },
  );
  const onSignal = (signal, code) => {
    progress.stop();
    if (child.exitCode === null) child.kill(signal);
    process.exit(code);
  };
  const onSigint = () => onSignal("SIGINT", 130);
  const onSigterm = () => onSignal("SIGTERM", 143);
  process.once("SIGINT", onSigint);
  process.once("SIGTERM", onSigterm);
  const status = await new Promise((resolve) => {
    child.once("error", (err) => {
      console.error(`playwright failed to start: ${err.message}`);
      resolve(1);
    });
    child.once("close", (code) => resolve(code ?? 1));
  });
  progress.stop();
  process.removeListener("SIGINT", onSigint);
  process.removeListener("SIGTERM", onSigterm);
  const played = fs.existsSync(results)
    ? fs.readFileSync(results, "utf8").split("\n").filter(Boolean).length
    : 0;
  if (status !== 0 || played === 0) {
    console.warn(`playwright exited ${status}; ${played} fight(s) recorded`);
    done();
    process.exit(status || 1);
  }
  done();
}

/** `--model file.json[,other.json]` (a fitted model, partial is fine). */
function modelFiles() {
  return list("--model", "");
}

function readModel(file) {
  const m = JSON.parse(fs.readFileSync(file, "utf8"));
  return { ...power.DEFAULT_POWER_MODEL, ...(m.model ?? m) };
}

/** `--model`'s first file over the defaults, for the tasks that fit one model. */
function modelFlag() {
  const [file] = modelFiles();
  return file ? readModel(file) : { ...power.DEFAULT_POWER_MODEL };
}

/**
 * The same fights scored by several models, paired model by model: the
 * intervals come from resampling one fight at a time and scoring both
 * models on it, so overlapping single-model intervals are not read as a
 * difference.
 */
function modelComparisonMarkdown(scored) {
  const pct = (x) => `${Math.round(100 * x)}%`;
  const ci = (i) => (i ? `${i.lo.toFixed(3)}–${i.hi.toFixed(3)}` : "–");
  const summaries = scored.map((m) => ({
    ...m,
    summary: fights.summarizeFights(m.rows, { resamples: BOOTSTRAP() }),
  }));
  const base = summaries[0];
  const row = (entry, change) =>
    `| ${entry.label} | ${entry.summary.fights} | ${entry.summary.logLoss.toFixed(3)} | ${ci(entry.summary.logLossInterval)} | ${pct(entry.summary.overall.predicted)} | ${pct(entry.summary.overall.real)} | ${change ? `${change.point >= 0 ? "+" : ""}${change.point.toFixed(3)}` : "–"} | ${change ? ci(change.interval) : "–"} |`;
  return [
    `Paired on the same ${base.summary.fights} fights, model by model. Change is log loss against ${base.label} (positive = worse).`,
    "",
    "| Model | Fights | Log loss | 95% CI | Predicted | Real | Change vs base | 95% CI |",
    "|---|---|---|---|---|---|---|---|",
    ...summaries.map((entry, i) =>
      row(
        entry,
        i === 0
          ? null
          : {
              point: entry.summary.logLoss - base.summary.logLoss,
              interval: fights.pairedDifferenceInterval(
                scored[i].rows,
                scored[0].rows,
                { resamples: BOOTSTRAP() },
              ),
            },
      ),
    ),
  ].join("\n");
}

/**
 * Damage the player dealt per game second, next to the model's offence DPS
 * for the same saves. A build the model prices from the wrong source (a bar
 * of spells with no weapon, say) shows up as a big gap here, which the win
 * rates alone cannot name.
 */
function damagePerSecondMarkdown(rows) {
  const byStrategy = new Map();
  for (const r of rows) {
    if (r.damage === undefined || !r.seconds) continue;
    const cell = byStrategy.get(r.strategy) ?? {
      fights: 0,
      damage: 0,
      seconds: 0,
      modelDps: 0,
    };
    cell.fights++;
    cell.damage += r.damage;
    cell.seconds += r.seconds;
    cell.modelDps += r.sample?.power?.offenceDps ?? 0;
    byStrategy.set(r.strategy, cell);
  }
  if (!byStrategy.size) return "";
  const f = (x) => (Number.isFinite(x) ? x.toFixed(0) : "–");
  return [
    "| Strategy | Fights | Real damage/s | Model offence DPS | Real ÷ model |",
    "|---|---|---|---|---|",
    ...[...byStrategy.entries()].map(([strategy, c]) => {
      const real = c.damage / c.seconds;
      const model = c.modelDps / c.fights;
      return `| ${strategy} | ${c.fights} | ${f(real)} | ${f(model)} | ${model ? (real / model).toFixed(2) : "–"} |`;
    }),
    "",
    "Real damage/s is the damage the player's weapon, spells, bombs and potions dealt, over the fight's game seconds (a fight that hits the time cap counts its capped seconds).",
  ].join("\n");
}

/**
 * Measured night difficulty and per-base power. The night fit is one free
 * log-odds shift per night on top of the shipped (or `--model`) win model; the
 * base fit is a ridge of the night's counts on the authored `challengeRating`.
 * The base fit says when it cannot beat the authored ratings, because the
 * waves move every class together.
 */
function runNights(dirs) {
  const dir = dirs[0];
  if (!dir) throw new Error("nights needs a run folder (saves + results)");
  const model = modelFlag();
  const rows = outcomes(dirs, model);
  if (!rows.length) throw new Error(`no fights in ${dir}`);
  const { raw } = loadData(readOverrides(dir));
  const counts = [];
  for (const [night, wave] of Object.entries(raw.waves)) {
    for (const group of wave.groups ?? [])
      counts.push({
        night: Number(night),
        enemyId: group.enemyId,
        count: group.count ?? 0,
      });
  }
  const prior = Object.fromEntries(
    Object.entries(raw.enemies).map(([id, e]) => [id, e.challengeRating ?? 0]),
  );
  const power = nightPower.measureEnemyPower(rows, counts, prior, model);
  const md = [
    "# Enemy power from real fights",
    "",
    "The model prices each night from its wave data. The night table is the fights' second reading: the factor by which the night's totals would have to rise to match its win rate, and the authored CR budget scaled by it. The base table corrects each body's authored `challengeRating` from the counts; read it only when its leave-one-night-out error beats the authored ratings alone.",
    "",
    nightPower.nightPowerMarkdown(power),
    "",
    nightPower.basePowerMarkdown(power),
    "",
    contentStamp(root, modelFiles()[0] ?? "").text,
    "",
  ].join("\n");
  fs.writeFileSync(path.join(dir, "enemy-power.md"), md);
  fs.writeFileSync(
    path.join(dir, "enemy-power.json"),
    `${JSON.stringify(power, null, 1)}\n`,
  );
  console.log(md);
}

function report(dirs) {
  const files = modelFiles();
  const models = (files.length ? files : [null]).map((file) => ({
    file,
    label: file ? path.basename(file) : "shipped model",
    model: file ? readModel(file) : { ...power.DEFAULT_POWER_MODEL },
  }));
  const scored = models.map((m) => ({ ...m, rows: outcomes(dirs, m.model) }));
  const summary = fights.summarizeFights(scored[0].rows, {
    resamples: BOOTSTRAP(),
  });
  const md = [
    fights.fightSummaryMarkdown(summary),
    ...(scored.length > 1 ? ["", modelComparisonMarkdown(scored), ""] : []),
    "",
    damagePerSecondMarkdown(scored[0].rows),
    "",
    fights.enemyPowerMarkdown(scored[0].rows),
    "",
    contentStamp(root, scored[0].file ?? "").text,
    "",
  ].join("\n");
  if (dirs.length === 1) fs.writeFileSync(path.join(dirs[0], "summary.md"), md);
  console.log(md);
}

/**
 * Fit on nights >= --min-night (default 13); earlier nights are held out
 * and only scored. Writes the fitted model to --out (default stdout).
 */
function calibrationFit(train, startModel, flags, flag, list) {
  const strategyLambda = Number(flag("--strategy-lambda", "1"));
  const nightLambdaFlag = flag("--night-lambda", "4");
  const wantNightCv = flags.has("--night-cv") || nightLambdaFlag === "auto";
  let nightCv = null;
  if (wantNightCv) {
    const nightLambdas = list(
      "--night-lambdas",
      fights.NIGHT_CROSS_VALIDATION_LAMBDAS.join(","),
    ).map(Number);
    if (nightLambdas.some((v) => !Number.isFinite(v) || v < 0))
      throw new Error("--night-lambdas needs non-negative numbers");
    nightCv = fights.leaveOneNightOutCalibration(train, startModel, {
      nightLambdas: [null, ...nightLambdas],
      strategyLambda,
    });
  }
  let selectedNightLambda = 4;
  if (nightLambdaFlag === "auto") {
    const bestNight = nightCv?.bestNightLambda;
    if (bestNight === null || bestNight === undefined)
      throw new Error("night ridge check found no finite ridge to use");
    selectedNightLambda = bestNight;
  } else {
    selectedNightLambda = Number(nightLambdaFlag);
  }
  const calibration = fights.fitCalibrationOffsets(train, startModel, {
    nightLambda: selectedNightLambda,
    strategyLambda,
  });
  return { calibration, nightCv };
}

function nightCvMarkdown(nightCv) {
  if (!nightCv) return [];
  return [
    `Night ridge check (leave-one-night-out, ${nightCv.folds} nights, strategy ridge ${nightCv.strategyLambda}; base ${nightCv.baseLogLoss.toFixed(3)}):`,
    "",
    "| Night ridge | Held-out log loss | Change vs base |",
    "|---|---|---|",
    ...nightCv.rows.map(
      (row) =>
        `| ${row.nightLambda === null ? "strategy only" : row.nightLambda} | ${row.logLoss.toFixed(3)} | ${(row.logLoss - row.baseLogLoss).toFixed(3)} |`,
    ),
    "",
    `Selected night ridge: ${nightCv.bestNightLambda === null ? "none (strategy only)" : nightCv.bestNightLambda}.`,
    "",
  ];
}

function runPerRegimeFit(rows, start, grid, pinned, offenceHeld) {
  // One model on either side of the regime shift, each trained on its own
  // nights (with the default --min-night the early model has no held-out
  // nights, so compare its coefficients, not its log loss).
  const split = fights.fitPowerModelPerRegime(
    rows.map((r) => ({ ...r.sample, won: r.won, endedOn: r.endedOn })),
    start,
    grid,
    3,
    pinned,
  );
  if (!split) throw new Error("no regime shift in these fights");
  const text = `${JSON.stringify(split, null, 1)}\n`;
  const out = flag("--out", "");
  if (out) fs.writeFileSync(out, text);
  console.log(text);
  failUnshippable([split.before?.model, split.after?.model], offenceHeld);
  const tables = [
    ["Before the shift", split.before],
    ["From the shift on", split.after],
  ]
    .filter(([, side]) => side)
    .map(
      ([label, side]) =>
        `### ${label}\n\n${fights.fitDeltaMarkdown(start, side.model, side.atBound)}`,
    );
  if (!tables.length) return;
  const md = `${tables.join("\n\n")}\n\n${contentStamp(root, modelFiles()[0] ?? "").text}\n`;
  if (out) fs.writeFileSync(`${out}.md`, md);
  console.log(md);
}

function runFit(dirs) {
  // --fix steepness=3,exposure=1 pins knobs (set, and left out of the search).
  // The ratio weights are held too, so `--fix offenceWeight=1.3` really fits
  // around 1.3 instead of starting there and letting the search move it.
  const fixed = Object.fromEntries(
    list("--fix", "").map((kv) => {
      const [k, v] = kv.split("=");
      return [k, Number(v)];
    }),
  );
  // The calibration layer is fitted after the power knobs, so the knob search
  // starts without the old offsets and does not let them hide a ratio problem.
  const start = {
    ...modelFlag(),
    ...fixed,
    nightOffsets: {},
    strategyOffsets: {},
  };
  const pinned = Object.keys(fixed);
  // A pin at a non-zero weight is a choice the fit works around; a pin at 0 is
  // still a model that prices no damage and must not be committed.
  const offenceHeld = "offenceWeight" in fixed && fixed.offenceWeight !== 0;
  const grid = Object.fromEntries(
    Object.entries(fights.FIT_GRID).filter(([k]) => !(k in fixed)),
  );
  const rows = outcomes(dirs, start);
  if (flag("--per-regime", "")) {
    runPerRegimeFit(rows, start, grid, pinned, offenceHeld);
    return;
  }
  const minNight = Number(flag("--min-night", "13"));
  const sample = (r) => ({ ...r.sample, won: r.won });
  const train = rows.filter((r) => r.night >= minNight).map(sample);
  const held = rows.filter((r) => r.night < minNight).map(sample);
  const best = flags.has("--calibrate-only")
    ? {
        model: start,
        logLoss: fights.modelLogLoss(train, start),
        startLogLoss: fights.modelLogLoss(train, start),
        coefficients: fights.logitCoefficients(start),
        atBound: [],
      }
    : fights.fitPowerModel(train, start, grid, 3, pinned);
  // Add the per-night and per-strategy log-odds calibration layer after the
  // ratios: nights and builds the base model reads systematically too kind or
  // too harsh get their own shrunk offset instead of distorting the ratios.
  const { calibration, nightCv } = calibrationFit(
    train,
    best.model,
    flags,
    flag,
    list,
  );
  const calibratedModel = {
    ...best.model,
    nightOffsets: calibration.nights,
    strategyOffsets: calibration.strategies,
  };
  const result = {
    ...best,
    model: calibratedModel,
    logLoss: calibration.logLoss,
    calibration,
    trainFights: train.length,
    heldOutFights: held.length,
    heldOutStartLogLoss: held.length ? fights.modelLogLoss(held, start) : null,
    heldOutBaseLogLoss: held.length
      ? fights.modelLogLoss(held, best.model)
      : null,
    heldOutLogLoss: held.length
      ? fights.modelLogLoss(held, calibratedModel)
      : null,
    ...(nightCv ? { nightCrossValidation: nightCv } : {}),
  };
  const text = `${JSON.stringify(result, null, 1)}\n`;
  const out = flag("--out", "");
  if (out) fs.writeFileSync(out, text);
  console.log(text);
  failUnshippable([calibratedModel], offenceHeld);
  // What changed, transcribed from the fit instead of by hand, plus the
  // paired interval of the improvement on the fights it was fitted on.
  const score = (model) =>
    train.map((s) => ({
      night: s.night.night,
      strategy: s.strategy ?? "",
      tier: "",
      won: s.won,
      predicted: fights.sampleWinChance(s, model),
    }));
  const paired = fights.pairedDifferenceInterval(
    score(calibratedModel),
    score(start),
    {
      resamples: BOOTSTRAP(),
    },
  );
  const md = [
    `Fitted on ${train.length} fights (nights >= ${minNight}); held out ${held.length}.`,
    "",
    fights.fitDeltaMarkdown(start, calibratedModel, best.atBound),
    "",
    `Train log loss ${result.startLogLoss.toFixed(3)} → ${calibration.startLogLoss.toFixed(3)} after the ratio fit → ${calibration.logLoss.toFixed(3)} after the night and strategy calibration, change ${(calibration.logLoss - result.startLogLoss).toFixed(3)}${paired ? ` (95% CI ${paired.lo.toFixed(3)}–${paired.hi.toFixed(3)})` : ""}. Positive change = worse; the interval is paired over the same fights.`,
    "",
    `Calibration: ${Object.keys(calibration.nights).length} night offsets (ridge ${calibration.nightLambda}), ${Object.keys(calibration.strategies).length} strategy offsets (ridge ${calibration.strategyLambda}). Held-out nights use no night offset when they were not fitted, and strategy offsets carry over.`,
    "",
    `Held out: base log loss ${result.heldOutBaseLogLoss === null ? "–" : result.heldOutBaseLogLoss.toFixed(3)} → with calibration ${result.heldOutLogLoss === null ? "–" : result.heldOutLogLoss.toFixed(3)}.`,
    "",
    ...nightCvMarkdown(nightCv),
    contentStamp(root, modelFiles()[0] ?? "").text,
    "",
  ].join("\n");
  if (out) fs.writeFileSync(`${out}.md`, md);
  console.log(md);
}

/**
 * Refit the wall-defense strength model on real fights. The power model stays
 * at the shipped defaults, so the wall knobs are read against a fixed night
 * model; `--fix knob=v` pins knobs and `--min-night` holds later nights out.
 */
function runWallFit(dirs) {
  const fixed = Object.fromEntries(
    list("--fix", "").map((kv) => {
      const [k, v] = kv.split("=");
      return [k, Number(v)];
    }),
  );
  const start = { ...wallModel.DEFAULT_WALL_DEFENSE_MODEL, ...fixed };
  const pinned = Object.keys(fixed);
  const { data } = loadData(dirs.length ? readOverrides(dirs[0]) : null);
  const rows = fights.validFights(outcomes(dirs, power.DEFAULT_POWER_MODEL));
  const sample = (r) => ({
    ...r.sample,
    won: r.won,
    wallLevel: r.wallLevel,
    ...(r.wallChoices ? { wallChoices: r.wallChoices } : {}),
  });
  const minNight = Number(flag("--min-night", "1"));
  const train = rows.filter((r) => r.night >= minNight).map(sample);
  const held = rows.filter((r) => r.night < minNight).map(sample);
  if (!train.length) throw new Error("no fights selected");
  const fit = fights.fitWallDefenseModel(
    train,
    data,
    start,
    power.DEFAULT_POWER_MODEL,
    fights.WALL_DEFENSE_FIT_GRID,
    3,
    pinned,
  );
  const result = {
    ...fit,
    trainFights: train.length,
    heldOutFights: held.length,
    heldOutStartLogLoss: held.length
      ? fights.wallFitLogLoss(held, data, start)
      : null,
    heldOutLogLoss: held.length
      ? fights.wallFitLogLoss(held, data, fit.model)
      : null,
  };
  const text = `${JSON.stringify(result, null, 1)}\n`;
  const out = flag("--out", "");
  if (out) fs.writeFileSync(out, text);
  console.log(text);
  const md = [
    `Fitted wall-defense model on ${train.length} valid fights (nights >= ${minNight}); held out ${held.length}.`,
    "",
    fights.wallFitDeltaMarkdown(start, fit),
    "",
    held.length
      ? `Held out: start log loss ${result.heldOutStartLogLoss.toFixed(3)} → fitted ${result.heldOutLogLoss.toFixed(3)}.`
      : "No held-out nights.",
    "",
    contentStamp(root, modelFiles()[0] ?? "").text,
    "",
  ].join("\n");
  if (out) fs.writeFileSync(`${out}.md`, md);
  console.log(md);
}

/**
 * One knob's curve with every other knob pinned at `--model` (default: the
 * shipped refit). Training nights are `>= --min-night`, earlier nights are
 * held out, the same split `fit` uses. Writes the curve as JSON to `--out`
 * and prints a Markdown table, so a boundary value from `fit` can be checked
 * on its own instead of inferred from a joint search.
 */
/** `sweep` flags: the knob, its values and the train / held-out split. */
function sweepSettings() {
  const knob = flag("--knob", "crowdControl");
  if (!(knob in power.DEFAULT_POWER_MODEL))
    throw new Error(`unknown knob "${knob}"`);
  const values = list(
    "--values",
    "0,0.05,0.1,0.15,0.2,0.25,0.3,0.4,0.5,0.6,0.75,1",
  ).map(Number);
  if (!values.length || values.some((v) => !Number.isFinite(v)))
    throw new Error("--values needs a comma-separated list of numbers");
  return { knob, values, minNight: Number(flag("--min-night", "13")) };
}

/**
 * Why a fitted model cannot be shipped, or "" when it can. A fit that lands
 * `offenceWeight` on the bottom of its grid prices no damage at all: every
 * strike, spell and bomb becomes free, so the model reads a fight as pure
 * attrition. That is a collinearity failure of the sample (offence, defence
 * and wall all move with gear), not a model to ship.
 */
function unshippableFit(model) {
  return model.offenceWeight === 0
    ? "offenceWeight=0 (the bottom of its grid): the model prices no damage at all"
    : "";
}

/**
 * Fail the workflow step (not the process's output) when any fitted model is
 * unshippable, so the commit step does not run: a fit that cannot be shipped
 * is not recorded as the current model. `held` is true only when a non-zero
 * `offenceWeight` was pinned: a choice to fit around a value, not a degenerate
 * fit. A pin at 0 still fails, because that model prices no damage either.
 */

function failUnshippable(models, held = false) {
  if (held) return;
  const reason = models
    .map((model) => (model ? unshippableFit(model) : ""))
    .find(Boolean);
  if (!reason) return;
  console.error(
    `refit is not shippable: ${reason}. The fit above is kept for inspection; nothing was committed and DEFAULT_POWER_MODEL is unchanged. Replay more fights, or pin the weight with --fix offenceWeight=<value>, and run it again.`,
  );
  process.exitCode = 1;
}

/** One knob's sweep rows as a Markdown table. */
function sweepTable(knob, rows) {
  const pct = (x) => `${Math.round(100 * x)}%`;
  const ci = (i) => (i ? `${i.lo.toFixed(3)}–${i.hi.toFixed(3)}` : "–");
  return [
    `| ${knob} | Log loss | 95% CI | Change | Predicted | Real | Fights |`,
    "|---|---|---|---|---|---|---|",
    ...rows.map(
      (r) =>
        `| ${r.value} | ${r.logLoss.toFixed(3)} | ${ci(r.logLossInterval)} | ${r.deltaLogLoss >= 0 ? "+" : ""}${r.deltaLogLoss.toFixed(3)} | ${pct(r.predicted)} | ${pct(r.real)} | ${r.fights} |`,
    ),
  ];
}

/**
 * The note a flat sweep needs. Log loss barely moves when a knob only nudges
 * an already-calibrated prediction, so a flat curve is not evidence the knob
 * does nothing — and at `defenceWeight: 0` the defence ratio is lifted out of
 * the power ratio entirely, so a defence-side knob cannot be identified at
 * all. Silence here is how the `rangedThreat` sweep came to read 0.573 at
 * every value without saying why.
 */
function sweepWarning(result, spread) {
  // A full win point end to end: below that the curve cannot tell the values
  // apart, however clean the table looks.
  if (spread >= 0.01) return [];
  const dw = result.model.defenceWeight ?? 0;
  const why = dw
    ? "this sample cannot resolve the knob, so the flat row is not evidence it does nothing."
    : `this model pins defenceWeight at 0, so the defence ratio is out of the power ratio: a knob that only enters through it (rangedThreat, crowdControl, exposure, the survivor terms) cannot be identified here. Sweep it on a model with defenceWeight > 0.`;
  return [
    "",
    `**Flat curve:** no value moved the predicted win chance by more than ${(100 * spread).toFixed(1)} points, and ${why}`,
  ];
}

/** The whole sweep as Markdown: train first, then the held-out nights. */
function sweepMarkdown(result, modelFile = "") {
  const pinned = modelFile
    ? `pinned at ${modelFile}`
    : "pinned at the shipped default model (no --model)";
  const spread = fights.sweepPredictionSpread([
    ...result.train,
    ...result.heldOut,
  ]);
  return [
    `# ${result.knob} isolation sweep`,
    "",
    `Every other knob ${pinned}. Training: nights >= ${result.minNight} (${result.trainFights} fights); held out: earlier nights (${result.heldOutFights} fights). Change is against the first value.`,
    "",
    `## Train (nights >= ${result.minNight})`,
    "",
    ...sweepTable(result.knob, result.train),
    "",
    "## Held out (earlier nights)",
    "",
    ...sweepTable(result.knob, result.heldOut),
    ...sweepWarning(result, spread),
    "",
    contentStamp(root, modelFile).text,
    "",
  ].join("\n");
}

function sweepKnob(dirs) {
  const { knob, values, minNight } = sweepSettings();
  const model = modelFlag();
  const rows = outcomes(dirs, model);
  const sample = (r) => ({ ...r.sample, won: r.won });
  const train = rows.filter((r) => r.night >= minNight).map(sample);
  const held = rows.filter((r) => r.night < minNight).map(sample);
  if (!train.length || !held.length)
    throw new Error(
      `no fights on both sides of night ${minNight}; run the fights first`,
    );
  const result = {
    knob,
    minNight,
    model,
    values,
    trainFights: train.length,
    heldOutFights: held.length,
    train: fights.sweepKnob(train, model, knob, values, {
      resamples: BOOTSTRAP(),
    }),
    heldOut: fights.sweepKnob(held, model, knob, values, {
      resamples: BOOTSTRAP(),
    }),
  };
  console.log(sweepMarkdown(result, modelFiles()[0] ?? ""));
  const out = flag("--out", "");
  if (out) fs.writeFileSync(out, `${JSON.stringify(result, null, 1)}\n`);
}

/**
 * Damage tally vs the model: weapon (`impact`) damage per second over the
 * model's single-target weapon DPS (≈ enemies hit per swing × uptime), and
 * element damage per second over the bar's moving / still single-target DPS.
 */
function tally(dirs) {
  const rows = outcomes(dirs, modelFlag());
  const byNight = new Map();
  const perFight = [];
  for (const r of rows) {
    const t = r.tally;
    const sec = Math.max(1, r.seconds);
    const phys = (t.impact?.damage ?? 0) / sec;
    const elem =
      Object.entries(t)
        .filter(([k]) => k !== "impact")
        .reduce((a, [, v]) => a + v.damage, 0) / sec;
    const p = r.sample.power;
    const moving = p.spells.reduce((a, s) => a + s.movingDps * s.mult, 0);
    const still = p.spells.reduce((a, s) => a + s.stillDps * s.mult, 0);
    const l = byNight.get(r.night) ?? [];
    l.push({
      phys: phys / p.weaponDps,
      elemMoving: elem / moving,
      elemStill: elem / still,
    });
    perFight.push({
      night: r.night,
      strategy: r.strategy,
      won: r.won,
      phys,
      elem,
      weaponDps: p.weaponDps,
      meleeBest: p.meleeBest,
      meleeAreaWu2: p.meleeAreaWu2,
      moving,
      still,
      alive: r.alive,
    });
    byNight.set(r.night, l);
  }
  const mean = (l, k) => l.reduce((a, x) => a + x[k], 0) / l.length;
  console.log(
    "| Night | Fights | Weapon dmg/s ÷ weapon DPS | Element dmg/s ÷ moving bar DPS | ÷ still bar DPS |",
  );
  console.log("|---|---|---|---|---|");
  for (const n of [...byNight.keys()].sort((a, b) => a - b)) {
    const l = byNight.get(n);
    console.log(
      `| ${n} | ${l.length} | ${mean(l, "phys").toFixed(2)} | ${mean(l, "elemMoving").toFixed(2)} | ${mean(l, "elemStill").toFixed(2)} |`,
    );
  }
  const out = flag("--out", "");
  if (out) fs.writeFileSync(out, JSON.stringify(perFight));
}

/**
 * One-covariate settings: the wall / armour factors (positive, not 1) and
 * whether the control swap is replayed, plus which saves to replay.
 */
/** `--enemy id@night=scale,...`: scale one body's count on one night. */
function enemySettings() {
  const out = [];
  for (const spec of list("--enemy", "")) {
    const match = /^([^@]+)@(\d+)=(.+)$/.exec(spec);
    if (!match) throw new Error(`--enemy needs id@night=scale, got "${spec}"`);
    const scale = Number(match[3]);
    if (!Number.isFinite(scale) || scale < 0 || scale === 1)
      throw new Error(
        `--enemy scale must be 0 or more and not 1, got "${spec}"`,
      );
    out.push({
      scale,
      changes: [{ enemyId: match[1], night: Number(match[2]) }],
    });
  }
  return out;
}

/** Stable label for one enemy perturbation (single body or a pair). */
function enemyVariantName({ changes, scale }) {
  const bodies = [...new Set(changes.map((c) => c.enemyId))];
  const nights = [...new Set(changes.map((c) => c.night))].sort(
    (a, b) => a - b,
  );
  return `enemy ${bodies.join("+")}@${nights.join("+")}×${scale}`;
}

/** Counts and authored budget of every enemy body on every selected night. */
function waveOccurrences(raw, nights) {
  const occ = new Map();
  for (const night of nights) {
    const groups = raw.waves[String(night)]?.groups ?? [];
    let budget = 0;
    for (const g of groups)
      budget += (g.count ?? 0) * (raw.enemies[g.enemyId]?.challengeRating ?? 0);
    const counts = new Map();
    for (const g of groups) {
      const count = g.count ?? 0;
      if (!(count > 0)) continue;
      counts.set(g.enemyId, (counts.get(g.enemyId) ?? 0) + count);
    }
    for (const [enemyId, count] of counts) {
      const cr = raw.enemies[enemyId]?.challengeRating ?? 0;
      let byNight = occ.get(enemyId);
      if (!byNight) {
        byNight = new Map();
        occ.set(enemyId, byNight);
      }
      byNight.set(night, { count, cr, budget });
    }
  }
  return occ;
}

/**
 * Automated enemy grid: one scale-×count perturbation per body on its most
 * expensive selected night (`singles`), or every pair of a roster on up to
 * `pairNights` shared nights plus each roster body's own scaling (`pairs`).
 */
/** One single-body variant per body on its most expensive selected night. */
function gridSingles(occ, scale) {
  return [...occ.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([enemyId, byNight]) => {
      let best = null;
      for (const [night, info] of byNight) {
        const score = info.count * info.cr;
        if (
          !best ||
          score > best.score ||
          (score === best.score && night > best.night)
        )
          best = { night, score };
      }
      return { scale, changes: [{ enemyId, night: best.night }] };
    });
}

/** Requested roster bodies, or the 8 most common when --roster is empty. */
function gridRoster(roster, occ) {
  if (roster.length) return [...new Set(roster)];
  const priced = ([, byNight]) =>
    [...byNight.values()].reduce((sum, i) => sum + i.count * i.cr, 0);
  return [...occ.entries()]
    .sort((a, b) => {
      if (a[1].size !== b[1].size) return b[1].size - a[1].size;
      return priced(b) - priced(a) || a[0].localeCompare(b[0]);
    })
    .slice(0, 8)
    .map(([id]) => id);
}

/** Pair variants for the roster, plus each body's own scaling on those nights. */
function gridPairVariants(rosterIds, occ, scale, pairNights) {
  const pairVariants = [];
  const bodyNights = new Map();
  for (let i = 0; i < rosterIds.length; i++) {
    for (let j = i + 1; j < rosterIds.length; j++) {
      const a = rosterIds[i];
      const b = rosterIds[j];
      const shared = [...occ.get(a).keys()].filter((night) =>
        occ.get(b).has(night),
      );
      if (!shared.length) continue;
      const chosen = shared
        .sort((x, y) => {
          const bx = occ.get(a).get(x).budget;
          const by = occ.get(a).get(y).budget;
          return by - bx || y - x;
        })
        .slice(0, pairNights)
        .sort((x, y) => x - y);
      pairVariants.push({
        scale,
        changes: chosen.flatMap((night) => [
          { enemyId: a, night },
          { enemyId: b, night },
        ]),
      });
      for (const id of [a, b]) {
        const own = bodyNights.get(id) ?? new Set();
        for (const night of chosen) own.add(night);
        bodyNights.set(id, own);
      }
    }
  }
  if (!pairVariants.length)
    throw new Error("enemy-grid pairs found no shared nights for the roster");
  const singles = [...bodyNights.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([enemyId, own]) => ({
      scale,
      changes: [...own]
        .sort((a, b) => a - b)
        .map((night) => ({ enemyId, night })),
    }));
  return [...singles, ...pairVariants];
}

function enemyGridVariants(raw, base, { grid, scale, roster, pairNights }) {
  const nights = [...new Set(base.map((s) => s.night))].sort((a, b) => a - b);
  const occ = waveOccurrences(raw, nights);
  if (grid === "singles") return gridSingles(occ, scale);
  const rosterIds = gridRoster(roster, occ);
  for (const id of rosterIds)
    if (!occ.has(id))
      throw new Error(
        `enemy-grid roster body ${id} does not appear on the selected nights`,
      );
  return gridPairVariants(rosterIds, occ, scale, pairNights);
}

function gridSettings() {
  const grid = flag("--grid", "");
  if (!grid) return null;
  if (!["singles", "pairs"].includes(grid))
    throw new Error(`--grid needs "singles" or "pairs", got "${grid}"`);
  const scale = Number(flag("--scale", "2"));
  if (!Number.isFinite(scale) || scale <= 0 || scale === 1)
    throw new Error("--scale must be positive and not 1");
  const pairNights = Number(flag("--pair-nights", "4"));
  if (!Number.isInteger(pairNights) || pairNights < 1)
    throw new Error("--pair-nights must be a positive integer");
  return { grid, scale, roster: list("--roster", ""), pairNights };
}

function perturbSettings() {
  const factor = (f) => Number.isFinite(f) && f > 0 && f !== 1;
  return {
    walls: list("--wall", "1.25,0.8").map(Number).filter(factor),
    armours: list("--armour", "1.25,0.8").map(Number).filter(factor),
    control: !flags.has("--no-control"),
    enemies: enemySettings(),
    strategies: (() => {
      const raw = list("--strategies", "balanced");
      if (raw.includes("all")) return [...sim.STRATEGY_IDS];
      if (raw.includes("diverse")) return [...DIVERSE_STRATEGIES];
      return raw;
    })(),
    tiers: list("--tiers", "p50"),
    nights: flags.has("--nights") ? list("--nights", "").map(Number) : null,
  };
}

const safeName = (text) => text.replace(/[^\w.-]+/g, "_");

/**
 * Player power the save's own bar gives (the model's default bar would keep a
 * control swap invisible), so the covariate columns read the game's input.
 */
const barPower = (data, save, strategy) =>
  fights.saveBarPower(data, save, undefined, strategy);

/** The variants a run is replayed as: the baseline and one input each. */
function perturbVariants({ walls, armours, control, enemies }) {
  return [
    { name: "baseline" },
    ...walls.map((f) => ({ name: `wall×${f}`, wall: f })),
    ...armours.map((f) => ({ name: `armour×${f}`, armour: f })),
    ...(control ? [{ name: "control-swap", control: true }] : []),
    ...enemies.map((enemy) => ({
      name: enemyVariantName(enemy),
      enemy,
    })),
  ];
}

/**
 * The run's data with the listed bodies' counts on their target nights scaled.
 * The whole waves file is served to the game, so each night's group list is
 * rebuilt; every other night and group is untouched.
 */
function withEnemyChanges(sourceOverrides, { changes, scale }) {
  const { raw } = loadData(sourceOverrides);
  const waves = structuredClone(raw.waves);
  for (const { enemyId, night } of changes) {
    const wave = waves[String(night)];
    if (!wave?.groups?.length) throw new Error(`night ${night} has no groups`);
    let found = false;
    wave.groups = wave.groups.map((group) => {
      if (group.enemyId !== enemyId) return group;
      found = true;
      return {
        ...group,
        count: Math.max(0, Math.round((group.count ?? 0) * scale)),
      };
    });
    if (!found) throw new Error(`night ${night} has no ${enemyId} group`);
  }
  return { ...(sourceOverrides ?? {}), waves };
}

/** One variant's save: the one input it changes, and nothing else. */
function perturbSave(v, save) {
  if (v.wall) return perturb.withWallHp(save, v.wall);
  if (v.control) return perturb.withControlSwapped(save);
  return save;
}

/**
 * Every variant's snapshots and covariate means, plus the data overrides
 * each variant is played under: armour variants get their own items.json,
 * the other variants the run's own overrides (if any).
 */
/** Data overrides for one variant. */
function variantOverrides(v, sourceOverrides, baseItems) {
  if (v.armour)
    return {
      ...(sourceOverrides ?? {}),
      items: perturb.withScaledArmour(baseItems, v.armour),
    };
  return v.enemy ? withEnemyChanges(sourceOverrides, v.enemy) : sourceOverrides;
}

/** Add one variant's snapshots and covariate samples to the run. */
function addVariantSnapshots({ v, base, data, group, snaps, samples }) {
  const target = v.enemy ? new Set(v.enemy.changes.map((c) => c.night)) : null;
  const variantBase = target ? base.filter((s) => target.has(s.night)) : base;
  if (!variantBase.length)
    throw new Error(`no saves for ${v.name} on its target nights`);
  for (const s of variantBase) {
    const save = v.armour ? s.save : perturbSave(v, s.save);
    const snap = {
      ...s,
      id: `${s.id}#${v.name}`,
      source: s.id,
      variant: v.name,
      save,
      mode: modeFor(data, save),
    };
    snaps.push(snap);
    group.snaps.push(snap);
    const own = barPower(data, save, s.strategy);
    samples.push({
      wallHp: save.townWallHpMax,
      ehp: own.ehp,
      control: own.ccUptime,
      dps: own.offenceDps,
    });
  }
}

function perturbSnapshots(base, variants, sourceOverrides, baseItems) {
  const covariates = new Map();
  const groups = new Map();
  const snaps = [];
  for (const v of variants) {
    const overrides = variantOverrides(v, sourceOverrides, baseItems);
    const key = v.armour || v.enemy ? v.name : "source";
    const group = groups.get(key) ?? { overrides, snaps: [] };
    groups.set(key, group);
    const { data } = loadData(overrides);
    const samples = [];
    covariates.set(v.name, samples);
    addVariantSnapshots({ v, base, data, group, snaps, samples });
  }
  return { covariates, groups, snaps };
}

/** The variants with the mean input each one was replayed with. */
function perturbTable(variants, covariates, sourceOverrides) {
  const mean = (l, k) => l.reduce((a, x) => a + x[k], 0) / l.length;
  const { raw } = loadData(sourceOverrides);
  const enemyMeta = ({ changes, scale }) => {
    const meta = changes.map(({ enemyId, night }) => {
      const groups = raw.waves[String(night)]?.groups ?? [];
      const count = groups
        .filter((g) => g.enemyId === enemyId)
        .reduce((a, g) => a + (g.count ?? 0), 0);
      const cr = raw.enemies[enemyId]?.challengeRating ?? 0;
      let budget = 0;
      for (const g of groups)
        budget +=
          (g.count ?? 0) * (raw.enemies[g.enemyId]?.challengeRating ?? 0);
      return { enemyId, night, count, cr, budget };
    });
    // Keep the old flat fields for a single body on a single night so sibling
    // reports and saved runs keep reading the same shape.
    return {
      scale,
      changes: meta,
      ...(meta.length === 1 ? meta[0] : {}),
    };
  };
  return variants.map((v) => {
    const l = covariates.get(v.name);
    return {
      name: v.name,
      wall: v.wall ?? null,
      armour: v.armour ?? null,
      control: Boolean(v.control),
      enemy: v.enemy ? enemyMeta(v.enemy) : null,
      covariate: {
        wallHp: mean(l, "wallHp"),
        ehp: mean(l, "ehp"),
        control: mean(l, "control"),
        dps: mean(l, "dps"),
      },
    };
  });
}

/** Each data group's override files, as the game reads /data/<name>.json. */
function writePerturbData(out, groups) {
  for (const [key, g] of groups) {
    g.dataDir = "";
    if (!g.overrides) continue;
    const folder = path.join(out, "data", safeName(key));
    fs.mkdirSync(folder, { recursive: true });
    for (const name of [...GAME_FILES, "items"]) {
      if (!(name in g.overrides)) continue;
      fs.writeFileSync(
        path.join(folder, `${name}.json`),
        JSON.stringify(g.overrides[name]),
      );
    }
    g.dataDir = folder;
  }
}

/**
 * Replay one run's saves with exactly one input changed: wall HP, every
 * item's armour (served as an items.json data override) or the bar's control
 * spells swapped out. The same night/tier/repeat seed is replayed for every
 * variant, so a paired win difference is that one input's effect, and its
 * slope over nights says whether the effect grows with difficulty.
 */
async function runPerturb(dirs) {
  const dir = dirs[0];
  if (!dir) throw new Error("perturb needs a run folder (snapshots.json)");
  const settings = perturbSettings();
  const { strategies, tiers, nights } = settings;
  const source = JSON.parse(
    fs.readFileSync(path.join(dir, "snapshots.json"), "utf8"),
  );
  const base = source.filter(
    (s) =>
      strategies.includes(s.strategy) &&
      tiers.includes(s.tier) &&
      (!nights || nights.includes(s.night)),
  );
  if (!base.length)
    throw new Error(
      `no saves in ${dir} for ${strategies.join(",")} / ${tiers.join(",")}`,
    );
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const out = path.resolve(root, flag("--out", `sim-output/perturb/${stamp}`));
  fs.mkdirSync(out, { recursive: true });
  const sourceOverrides = readOverrides(dir);
  const grid = gridSettings();
  if (grid) {
    const { raw } = loadData(sourceOverrides);
    settings.enemies.push(...enemyGridVariants(raw, base, grid));
  }
  const variants = perturbVariants(settings);
  const { covariates, groups, snaps } = perturbSnapshots(
    base,
    variants,
    sourceOverrides,
    loadData(sourceOverrides).raw.items,
  );
  fs.writeFileSync(
    path.join(out, "variants.json"),
    `${JSON.stringify(perturbTable(variants, covariates, sourceOverrides), null, 1)}\n`,
  );
  writePerturbData(out, groups);
  for (const [, g] of groups)
    for (const snap of g.snaps) snap.dataDir = g.dataDir;
  fs.writeFileSync(
    path.join(out, "snapshots.json"),
    `${JSON.stringify(snaps)}\n`,
  );
  const results = path.join(out, "results.jsonl");
  fs.rmSync(results, { force: true });
  ensureBuild();
  const repeats = Number(flag("--repeats", "1"));
  const toPlay = path.join(out, "pending.json");
  fs.writeFileSync(toPlay, JSON.stringify(snaps));
  console.log(
    `${snaps.length} snapshots across ${groups.size} data groups → ${path.relative(root, out)}`,
  );
  await playFights({
    out,
    toPlay,
    results,
    dataDir: "",
    repeats,
    done: () => {},
  });
  perturbReport([out], dir);
}

/** Wins on each side of a paired replay. */
function pairWins(pairs) {
  return {
    total: pairs.length,
    base: pairs.filter((p) => p.base).length,
    variant: pairs.filter((p) => p.variant).length,
  };
}

/** Change in win log-odds between the two sides of a paired replay. */
function pairedDelta(baseWins, variantWins, total) {
  const clampP = (p) => Math.min(1 - 1e-6, Math.max(1e-6, p));
  const logOdds = (p) => Math.log(clampP(p) / (1 - clampP(p)));
  return (
    logOdds((variantWins + 0.5) / (total + 1)) -
    logOdds((baseWins + 0.5) / (total + 1))
  );
}

/** The fights' reading of one body's power ÷ its authored challengeRating. */
function enemyCorrection(e, pairs, coupling) {
  const { total, base, variant } = pairWins(pairs);
  const factor = Math.exp(-pairedDelta(base, variant, total) / coupling);
  const c = ((factor - 1) * e.budget) / ((e.scale - 1) * e.count * e.cr);
  return Number.isFinite(c) ? c : 0;
}

/** One variant's row, and whether the sample could price it. */
function enemyVariantRow(name, e, pairs, coupling) {
  const { total, base: baseWins, variant: variantWins } = pairWins(pairs);
  if (!total || !(e.count > 0) || !(e.cr > 0) || Math.abs(e.scale - 1) < 1e-9)
    return {
      line: `| ${name} | ${e.night} | ${e.enemyId} | ${e.scale} | ${total} | – | – | – | – | – |`,
    };
  const delta = pairedDelta(baseWins, variantWins, total);
  const head = `| ${name} | ${e.night} | ${e.enemyId} | ${e.scale} | ${total} | ${baseWins} | ${variantWins} | ${delta >= 0 ? "+" : ""}${delta.toFixed(2)}`;
  // No pair changed: every save won or lost the same way under the scaled
  // count. The bootstrap then reports a zero-width interval at 0, which reads
  // as "this body is worth nothing" instead of "the sample did not price it".
  if (!pairs.some((p) => p.base !== p.variant))
    return { line: `${head} | – | – |`, unpriced: true };
  const point = enemyCorrection(e, pairs, coupling);
  const interval = fights.clusterBootstrapInterval(
    pairs,
    (p) => p.source,
    (sample) => enemyCorrection(e, sample, coupling),
    { resamples: BOOTSTRAP() },
  );
  const ci = interval
    ? `${interval.lo.toFixed(2)}–${interval.hi.toFixed(2)}`
    : "–";
  return {
    line: `${head} | ${point.toFixed(2)} | ${ci} |`,
    point,
    ci,
  };
}

/** Unique enemy bodies changed by one perturbation. */
function enemyBodies(enemy) {
  return [...new Set(enemy.changes.map((c) => c.enemyId))];
}

/** A compact night list: a contiguous run reads `first–last`. */
function nightsLabel(nights) {
  const list = [...new Set(nights)].sort((a, b) => a - b);
  const contiguous = list.every((n, i) => i === 0 || n === list[i - 1] + 1);
  return contiguous && list.length > 2
    ? `${list[0]}–${list[list.length - 1]}`
    : list.join(",");
}

/**
 * The per-body correction read from `--enemy` variants. Scaling a body's
 * count by `s` changes the night's true budget by `(s − 1) × count × CR × c`,
 * so the measured change in win log-odds gives `c`: the fights' reading of
 * the body's power ÷ its authored `challengeRating`. It is local to the night
 * and needs repeats; a variant with no pairs prints no number.
 */
function enemyVariantMarkdown(out, model) {
  const variants = JSON.parse(
    fs.readFileSync(path.join(out, "variants.json"), "utf8"),
  );
  const meta = new Map(
    variants
      .filter((v) => v.enemy?.changes?.length === 1)
      .map((v) => [v.name, v.enemy]),
  );
  if (!meta.size) return [];
  const coupling = nightPower.difficultyCoupling(model);
  const lines = [
    "",
    "## Enemy count",
    "",
    "Each row scales one body's count on one night and replays the same saves. The correction is the fights' reading of that body's power ÷ its authored challengeRating (1 = agree); it is local to the night and noisy, so read the interval. Repeats widen the pair count.",
    "",
    "| Variant | Night | Body | Scale | Pairs | Baseline won | Variant won | Δ log-odds | Correction | 95% CI |",
    "|---|---|---|---|---|---|---|---|---|---|",
  ];
  if (!(coupling > 0))
    return [
      ...lines,
      "The model prices no difficulty, so an enemy perturbation cannot be read.",
    ];
  const rows = outcomes([out], model);
  const unpriced = [];
  const baseline = fights.baselineWinsByFight(rows);
  const ranked = [];
  for (const [name, e] of meta) {
    const pairs = fights.variantPairs(rows, name, baseline);
    const row = enemyVariantRow(name, e, pairs, coupling);
    if (row.unpriced) unpriced.push(name);
    if (row.point !== undefined && Number.isFinite(row.point))
      ranked.push({ e, point: row.point, ci: row.ci });
    lines.push(row.line);
  }
  if (unpriced.length)
    lines.push(
      "",
      `A row with \`–\` for its correction (${unpriced.join(", ")}) changed no pair: every save won or lost the same way under the scaled count, so this sample cannot price that body. A larger sample, or a night where the body decides fights, is needed.`,
    );
  if (ranked.length) {
    ranked.sort((a, b) => b.point - a.point);
    lines.push(
      "",
      "### Relative strength",
      "",
      "Single-body perturbations sorted by correction (measured power ÷ authored challengeRating, higher = stronger than the authored rating).",
      "",
      "| Rank | Body | Night | Scale | Correction | 95% CI |",
      "|---|---|---|---|---|---|",
      ...ranked.map(
        (r, i) =>
          `| ${i + 1} | ${r.e.enemyId} | ${r.e.night} | ${r.e.scale} | ${r.point.toFixed(2)} | ${r.ci} |`,
      ),
    );
  }
  return lines;
}

/**
 * Excess harm of a pair: positive when scaling both bodies hurts more than
 * the sum of scaling each body alone; negative when their effects overlap.
 */
function enemyInteraction(records) {
  const n = records.length;
  if (!n) return 0;
  const wins = (key) => records.filter((r) => r[key]).length;
  const base = wins("base");
  return (
    pairedDelta(base, wins("a"), n) +
    pairedDelta(base, wins("b"), n) -
    pairedDelta(base, wins("pair"), n)
  );
}

/**
 * Pair perturbations: the same saves with two bodies scaled together, next to
 * each body scaled alone. The synergy column is the pair's harm minus the two
 * single-body harms; positive means the pair is worse together than separate.
 */
/** Map `scale|body` to that single-body variant's name. */
function gridSingleNames(variants) {
  const singles = new Map();
  for (const v of variants) {
    if (!v.enemy) continue;
    const bodies = enemyBodies(v.enemy);
    if (bodies.length === 1)
      singles.set(`${v.enemy.scale}|${bodies[0]}`, v.name);
  }
  return singles;
}

/** Paired outcomes for one combo on its baseline, pair and single variants. */
function comboRecords(wins, singles, v, bodies) {
  const baseline = wins.get("baseline") ?? new Map();
  const pairMap = wins.get(v.name) ?? new Map();
  const aMap =
    wins.get(singles.get(`${v.enemy.scale}|${bodies[0]}`)) ?? new Map();
  const bMap =
    wins.get(singles.get(`${v.enemy.scale}|${bodies[1]}`)) ?? new Map();
  const records = [];
  for (const [key, pair] of pairMap) {
    if (!baseline.has(key) || !aMap.has(key) || !bMap.has(key)) continue;
    records.push({
      base: baseline.get(key),
      pair,
      a: aMap.get(key),
      b: bMap.get(key),
      // The source save alone is the cluster: its repeats are not independent.
      source: key.slice(0, key.lastIndexOf("#")),
    });
  }
  return records;
}

/** One priced combo row, or null when the sample cannot price it. */
function comboRow(v, bodies, nights, records) {
  const anyChange = records.some(
    (r) => r.base !== r.pair || r.base !== r.a || r.base !== r.b,
  );
  if (!records.length || !anyChange) return null;
  const n = records.length;
  const winsOf = (key) => records.filter((r) => r[key]).length;
  const baseWins = winsOf("base");
  const pairWins = winsOf("pair");
  const pairDelta = pairedDelta(baseWins, pairWins, n);
  const singlesDelta =
    pairedDelta(baseWins, winsOf("a"), n) +
    pairedDelta(baseWins, winsOf("b"), n);
  const synergy = singlesDelta - pairDelta;
  const interval = fights.clusterBootstrapInterval(
    records,
    (r) => r.source,
    enemyInteraction,
    { resamples: BOOTSTRAP() },
  );
  return {
    bodies,
    nights,
    scale: v.enemy.scale,
    total: n,
    baseWins,
    pairWins,
    pairDelta,
    singlesDelta,
    synergy,
    ci: interval ? `${interval.lo.toFixed(2)}–${interval.hi.toFixed(2)}` : "–",
    unpriced: false,
  };
}

function enemyCombinationMarkdown(out, model) {
  const variants = JSON.parse(
    fs.readFileSync(path.join(out, "variants.json"), "utf8"),
  );
  const combos = variants.filter(
    (v) => v.enemy && enemyBodies(v.enemy).length >= 2,
  );
  if (!combos.length) return [];
  const singles = gridSingleNames(variants);
  const rows = outcomes([out], model);
  const wins = fights.variantWinsByFight(rows);
  const results = [];
  const unpriced = [];
  for (const v of combos) {
    const bodies = enemyBodies(v.enemy);
    const nights = [...new Set(v.enemy.changes.map((c) => c.night))];
    const records = comboRecords(wins, singles, v, bodies);
    const row = comboRow(v, bodies, nights, records);
    if (row) {
      results.push(row);
      continue;
    }
    unpriced.push(v.name);
    results.push({
      bodies,
      nights,
      scale: v.enemy.scale,
      total: records.length,
      unpriced: true,
    });
  }
  const priced = results
    .filter((r) => !r.unpriced)
    .sort((a, b) => b.synergy - a.synergy);
  const rest = results.filter((r) => r.unpriced);
  const signed = (x) => `${x >= 0 ? "+" : ""}${x.toFixed(2)}`;
  const lines = [
    "",
    "## Enemy synergy",
    "",
    "Each row scales two bodies together and each alone on the same saves. Pair Δ is the pair's win log-odds change against baseline; Single Δ sum is the two single-body changes added. Synergy = Single Δ sum − Pair Δ, so positive means the pair hurts more together than separately (synergy) and negative means overlap. Sorted by synergy.",
    "",
    "| Bodies | Nights | Scale | Pairs | Baseline won | Pair won | Pair Δ | Single Δ sum | Synergy (excess harm) | 95% CI |",
    "|---|---|---|---|---|---|---|---|---|---|",
    ...priced.map(
      (r) =>
        `| ${r.bodies.join(" + ")} | ${nightsLabel(r.nights)} | ${r.scale} | ${r.total} | ${r.baseWins} | ${r.pairWins} | ${signed(r.pairDelta)} | ${signed(r.singlesDelta)} | ${signed(r.synergy)} | ${r.ci} |`,
    ),
    ...rest.map(
      (r) =>
        `| ${r.bodies.join(" + ")} | ${nightsLabel(r.nights)} | ${r.scale} | ${r.total} | – | – | – | – | – | – |`,
    ),
  ];
  if (unpriced.length)
    lines.push(
      "",
      `A row with \`–\` (${unpriced.join(", ")}) changed no outcome: every save won or lost the same way under the pair and its single-body variants, so this sample cannot price that combination.`,
    );
  return lines;
}

/**
 * Win rates, slopes by night and the paired change, one row per variant,
 * next to how many baseline saves replayed their source fight the same way.
 */
function perturbReport(dirs, sourceDir) {
  const out = dirs[0];
  const variants = JSON.parse(
    fs.readFileSync(path.join(out, "variants.json"), "utf8"),
  );
  const covariate = new Map(variants.map((v) => [v.name, v.covariate]));
  const source = sourceDir ? outcomes([sourceDir], modelFlag()) : [];
  const summary = fights.summarizePerturbations(
    outcomes(dirs, modelFlag()),
    "baseline",
    source,
  );
  if (!summary) {
    console.log("no baseline fights");
    return;
  }
  const pct = (x) => `${Math.round(100 * x)}%`;
  const pts = (x) => `${x >= 0 ? "+" : ""}${x.toFixed(1)}`;
  const se = (x) => (x === null ? "" : ` ± ${x.toFixed(1)}`);
  const z = (p) =>
    p.paired?.se ? (p.paired.slope / p.paired.se).toFixed(1) : "–";
  const all = [summary.baseline, ...summary.variants];
  const rep = summary.reproduced;
  const exact = rep.total > 0 && rep.agree === rep.total;
  const lines = [
    "# One-covariate replay",
    "",
    `Baseline: ${summary.baseline.fights} fights (nights ${summary.baseline.trend.firstNight}–${summary.baseline.trend.lastNight}), ${pct(summary.baseline.real)} won, slope ${pts(summary.baseline.trend.slope)}${se(summary.baseline.trend.se)} win points a night.`,
    ...(rep.total
      ? [
          `The baseline replay won/lost ${rep.agree} of the source run's ${rep.total} saves the same way${exact ? "." : ", so the pairs are not read as one fight replayed twice."}`,
          ...(exact
            ? []
            : [
                "Campaign-wave spawn positions are random per page unless the spawn roll is seeded, so a campaign-wave save can replay as a different fight.",
              ]),
        ]
      : []),
    "",
    exact
      ? "Every variant is the same save with one input changed. Paired compares it with the baseline save by save (same night, tier and seed); z is the paired slope over its own standard error."
      : rep.total
        ? "Every variant is the same save with one input changed. Paired slopes are withheld until the baseline replay is the same fight again on every save; the per-variant win rates and slopes still stand."
        : "Every variant is the same save with one input changed. No source result was read next to this replay, so no paired comparison is reported.",
    "",
    "| Variant | Wall HP | EHP | Control | Offence DPS | Fights | Real | Slope (points/night) | Paired Δ slope | Won / lost pairs | z |",
    "|---|---|---|---|---|---|---|---|---|---|---|",
    ...all.map((p) => {
      const c = covariate.get(p.variant);
      return `| ${p.variant} | ${Math.round(c.wallHp)} | ${Math.round(c.ehp)} | ${pct(c.control)} | ${Math.round(c.dps)} | ${p.fights} | ${pct(p.real)} | ${pts(p.trend.slope)}${se(p.trend.se)} | ${p.paired ? `${pts(p.paired.slope)}${se(p.paired.se)}` : "–"} | ${p.paired ? `${p.paired.won} / ${p.paired.lost}` : "–"} | ${z(p)} |`;
    }),
    "",
    `| Night | ${all.map((p) => p.variant).join(" | ")} |`,
    `|---|${all.map(() => "---").join("|")}|`,
    ...summary.baseline.byNight.map((n) => {
      const cells = all.map((p) => {
        const cell = p.byNight.find((c) => c.night === n.night);
        return cell ? pct(cell.real) : "–";
      });
      return `| ${n.night} | ${cells.join(" | ")} |`;
    }),
    ...enemyVariantMarkdown(out, modelFlag()),
    ...enemyCombinationMarkdown(out, modelFlag()),
    "",
    contentStamp(root, modelFiles()[0] ?? "").text,
    "",
  ];
  const text = `${lines.join("\n")}\n`;
  fs.writeFileSync(path.join(out, "summary.md"), text);
  console.log(text);
}

if (command === "run") await runFights();
else if (command === "nights") runNights(positional);
else if (command === "tally") tally(positional);
else if (command === "perturb") await runPerturb(positional);
else if (command === "recover") recoverResults(positional);
else if (command === "report") report(positional);
else if (command === "wall") runWallFit(positional);
else if (command === "sweep") sweepKnob(positional);
else runFit(positional);
