#!/usr/bin/env node
/**
 * Per-enemy challenge report, normalised so the grunt is 10.
 *
 * The mechanical price of a body is "damage it deals over the time it takes to
 * remove it": `hp * dps`. `hp` is the damage budget you must spend to remove it,
 * `dps` is what it costs you while you spend it. Both axes are normalised
 * against the grunt and the challenge is their geometric mean, so the grunt
 * scores exactly 10 and each axis stays readable on its own:
 *
 *   cost      = 10 * hp / hp(grunt)        how hard it is to remove
 *   pressure  = 10 * dps / dps(grunt)      how hard it hits while alive
 *   challenge = sqrt(cost * pressure)      grunt = 10
 *
 * A cycle is windup + active + recovery + cooldown: `updateEnemyCombat` starts
 * the cooldown when recovery ends, so it is a gap, not a total. Enemy attacks
 * resolve against one target, so there is no crowd term. Ranged kits use their
 * own timing block and their own `damage`.
 *
 * Authored `challengeRating` is printed beside the measured value. The ratio is
 * the *role premium* — what the CR pays for range, reach and speed that the
 * mechanical price does not see — so it is only comparable inside a class.
 *
 *   node scripts/enemy-challenge.mjs           # melee and ranged tables
 *   node scripts/enemy-challenge.mjs --all     # one table, all bodies
 *   node scripts/enemy-challenge.mjs --waves   # + per-night composition budget
 *   node scripts/enemy-challenge.mjs --sweep    # BODIES_REF × exponent sensitivity
 *   node scripts/enemy-challenge.mjs --doc     # rewrite docs/ENEMY_CHALLENGE.md
 *   node scripts/enemy-challenge.mjs --json    # machine readable
 */
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const ENEMIES_PATH = "public/data/enemies.json";
const WAVES_PATH = "public/data/waves.json";
const GAMEPLAY_PATH = "public/data/gameplay.json";
const DOC_PATH = "docs/ENEMY_CHALLENGE.md";
const FIGHT_REPORT_PATH = "docs/sim-baselines/fights-nights-5-12.md";
/** The waves table from before nights 5–12 were re-authored onto tier-2 rows. */
const FACTORED_WAVES_REV = "b27a3d75";
const SWEEP_REFS = [20, 25, 30, 35, 40];
const SWEEP_EXPONENTS = [0.3, 0.4, 0.5, 0.6, 0.7, 0.8];

const round = (value, digits = 2) => Number(value.toFixed(digits));
const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));

/**
 * The two axes weigh the same. A damage-heavy split (`cost^0.4 · pressure^0.6`)
 * was tried on 30 Nov 2026 and dropped: measured, the tier-2 swap is HP-heavy
 * (hp ×1.18–1.49, damage ×1.0–1.75, and only `grunt_t2` reaches 1.75), so
 * weighting damage harder pushes the price *down* on exactly the nights the
 * replay found 25–34 points harder. Nobody wrote the counts against either
 * split's night total; they were authored at 0.5 / 0.5, so a measured pair at
 * constant price says nothing about the split at all. The finding lives in
 * `docs/ECONOMY_SIM.md`.
 */
const COST_SHARE = 0.5;
const PRESSURE_SHARE = 0.5;

/**
 * How a night's price responds to packing the same budget into fewer bodies.
 * Measured (30 Nov 2026): nights 5–12 were re-authored onto tier-2 bodies at
 * their old priced challenge with ~24% fewer bodies, and the replay lost 25–34
 * points of win rate at nights 7–10 at that constant price — the sum is linear
 * in the count, the difficulty is not. A night's price is therefore its summed
 * body price times `(BODIES_REF / bodies) ** CONCENTRATION_EXP`.
 *
 * The exponent is the quadratic-mean ratio `1 − 1/p` at `p = 2`: a night priced
 * as the square mean of its bodies rather than their sum, anchored at a
 * mid-campaign body count. It is a shape, not a fit — both runs moved price and
 * count together, so one exponent reproduces the swap's average cost and cannot
 * reproduce which nights paid it (the largest multiplier of the run, night 6 at
 * ×1.20, is also its easiest night at 90%).
 *
 * Keep the exponent in 0.4–0.6. The sweep behind that bound, and why
 * `BODIES_REF` is a scale rather than a knob, are in `docs/ECONOMY_SIM.md`,
 * "Sensitivity of the term".
 */
const BODIES_REF = 30;
const CONCENTRATION_EXP = 0.5;

/** Seconds per attack: the cooldown is a gap after recovery, not part of it. */
function swingSec(kit) {
  return (kit.windupMs + kit.activeMs + kit.recoveryMs + kit.cooldownMs) / 1000;
}

function kitDps(kit, damage) {
  const swing = swingSec(kit);
  return { swing, dps: damage / swing };
}

const RANGED_KITS = new Set([
  "stationaryRanged",
  "javelineer",
  "lobber",
  "arrowRain",
]);

/** Melee vs ranged, by the kit the body actually attacks with. */
function classOf(enemy) {
  const combat = enemy.combat ?? {};
  const ranged =
    Object.keys(combat).some((key) => RANGED_KITS.has(key)) ||
    enemy.behavior === "rangedHybrid";
  return ranged ? "ranged" : "melee";
}

/**
 * Player-facing kit for an enemy: cadence plus damage per activation, including
 * bursts that do not fit a plain `damage / cycle` (charge dashes, zone ticks,
 * hybrid melee/ranged blocks).
 */
function primaryKit(enemy) {
  const combat = enemy.combat ?? {};
  const dash = combat.charger;
  const melee = combat.melee;
  const ranged =
    combat.stationaryRanged ?? combat.javelineer ?? combat.lobber ?? undefined;
  const arrowRain = combat.arrowRain;

  if (enemy.behavior === "rangedHybrid" && melee && combat.stationaryRanged) {
    // rangedHybrid: `maxMeleeSwings` melee swings, then retreat and shoot.
    const swings = combat.hybrid?.maxMeleeSwings ?? 3;
    const swing = swings * swingSec(melee) + swingSec(combat.stationaryRanged);
    const damage = swings * enemy.damage + combat.stationaryRanged.damage;
    return { name: "melee+ranged", swing, dps: damage / swing };
  }

  if (dash && melee) {
    // Dash replaces melee for its own windup + travel, then goes on cooldown.
    const dashCycle =
      (dash.dashCooldownMs + dash.dashWindupMs + dash.dashDurationMs) / 1000;
    const dashing =
      (dash.dashWindupMs + dash.dashDurationMs) / 1000 / dashCycle;
    const meleeHit = kitDps(melee, enemy.damage);
    const dashDps = dash.chargeDamage / dashCycle;
    return {
      name: "melee+dash",
      swing: meleeHit.swing,
      dps: meleeHit.dps * (1 - dashing) + dashDps,
    };
  }

  if (arrowRain) {
    // Zone ticks resolve on one target: no crowd term.
    const perZone =
      arrowRain.damage * arrowRain.tickDamageScale * arrowRain.maxTicks;
    return { name: "zone", ...kitDps(arrowRain, perZone) };
  }

  if (combat.lobber) {
    return { name: "lob", ...kitDps(combat.lobber, combat.lobber.damage) };
  }

  if (melee) return { name: "melee", ...kitDps(melee, enemy.damage) };

  if (ranged) return { name: "ranged", ...kitDps(ranged, ranged.damage) };

  throw new Error(`No attack kit for enemy ${id}`);
}

function measure(enemies) {
  return Object.entries(enemies).map(([id, enemy]) => {
    const combat = enemy.combat ?? {};
    const kit = primaryKit(enemy);
    // Wall hits use the melee cadence; ranged kits hit the wall on their own.
    const wallTiming =
      combat.melee ??
      combat.stationaryRanged ??
      combat.javelineer ??
      combat.lobber ??
      combat.arrowRain;
    const wallSwing = swingSec(wallTiming);
    const structureDps =
      (combat.wall.damage * (enemy.structureDamageMul ?? 1)) / wallSwing;
    return {
      id,
      class: classOf(enemy),
      behavior: enemy.behavior,
      hp: enemy.hp,
      speedWu: enemy.speedWu,
      perActivation: round(kit.dps * kit.swing, 1),
      kit: kit.name,
      swingMs: round(kit.swing * 1000, 0),
      dps: round(kit.dps, 2),
      wallDps: round(combat.wall.damage / wallSwing, 2),
      structureDps: round(structureDps, 2),
      authored: enemy.challengeRating,
      weight: enemy.weight,
    };
  });
}

function normalise(rows, grunt) {
  const priced = rows.map((row) => {
    const cost = (10 * row.hp) / grunt.hp;
    const pressure = (10 * row.dps) / grunt.dps;
    const challenge = cost ** COST_SHARE * pressure ** PRESSURE_SHARE;
    return {
      ...row,
      cost: round(cost),
      pressure: round(pressure),
      challenge: round(challenge),
      premium: round(row.authored / challenge),
    };
  });
  // Compare inside a class: re-base each body onto its class's median premium,
  // so a melee body is only judged against melee bodies and the range tax does
  // not count as drift.
  const base = new Map();
  for (const klass of ["melee", "ranged"]) {
    base.set(
      klass,
      median(
        priced.filter((row) => row.class === klass).map((row) => row.premium),
      ),
    );
  }
  return priced.map((row) => {
    const implied = round(row.challenge * base.get(row.class), 1);
    return { ...row, implied, drift: round(row.authored - implied, 1) };
  });
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor((sorted.length - 1) / 2);
  return (sorted[mid] + sorted[mid + (sorted.length % 2 === 0 ? 1 : 0)]) / 2;
}

const COLUMNS = [
  ["enemy", (r) => r.id],
  ["hp", (r) => r.hp],
  ["perAct", (r) => r.perActivation],
  ["swing", (r) => `${r.swingMs}ms`],
  ["dps", (r) => r.dps],
  ["cost", (r) => r.cost],
  ["press", (r) => r.pressure],
  ["challenge", (r) => r.challenge],
  ["auth CR", (r) => r.authored],
  ["auth÷meas", (r) => `×${r.premium}`],
  ["CR@class", (r) => r.implied],
  ["Δ", (r) => (r.drift > 0 ? `+${r.drift}` : r.drift)],
];

function toMarkdown(header, body) {
  return [
    `| ${header.join(" | ")} |`,
    `|${header.map(() => "---").join("|")}|`,
    ...body.map((cells) => `| ${cells.join(" | ")} |`),
  ];
}

function classBody(rows, klass) {
  return rows
    .filter((row) => row.class === klass)
    .map((row) => COLUMNS.map(([, get]) => String(get(row))));
}

function classPremium(rows, klass) {
  return round(
    median(rows.filter((row) => row.class === klass).map((row) => row.premium)),
  );
}

function printClass(rows, klass) {
  const count = rows.filter((row) => row.class === klass).length;
  console.log(
    `\n**${klass}** — ${count} bodies, median authored÷measured ×${classPremium(
      rows,
      klass,
    )}`,
  );
  console.log(
    toMarkdown(
      COLUMNS.map(([name]) => name),
      classBody(rows, klass),
    ).join("\n"),
  );
}

/** Per-night body count, challenge and mix, before the concentration term. */
function nightTotals(rows, waves, eliteHpMul) {
  const byId = new Map(rows.map((row) => [row.id, row]));
  const totals = new Map();
  for (const night of Object.keys(waves)
    .map(Number)
    .sort((a, b) => a - b)) {
    const entry = waves[String(night)];
    let bodies = 0;
    let total = 0;
    let ranged = 0;
    let siege = 0;
    const perEnemy = new Map();
    for (const group of entry.groups) {
      const row = byId.get(group.enemyId);
      if (!row)
        throw new Error(`waves.json names unknown enemy ${group.enemyId}`);
      const elite = group.elite === true ? eliteHpMul : 1;
      // The same split as the body price: a multiplier on HP (or an elite's
      // HP-only bump) is a cost multiplier, a damage multiplier is pressure.
      const scale =
        (group.hpMul ?? 1) ** COST_SHARE *
        (group.damageMul ?? 1) ** PRESSURE_SHARE *
        elite ** COST_SHARE;
      const value = row.challenge * scale * group.count;
      bodies += group.count;
      total += value;
      perEnemy.set(group.enemyId, (perEnemy.get(group.enemyId) ?? 0) + value);
      if (row.class === "ranged") ranged += value;
      if (row.behavior === "wallSiege") siege += value;
    }
    totals.set(night, {
      bodies,
      total,
      ranged,
      siege,
      perEnemy,
      reward: entry.rewardGold,
    });
  }
  return totals;
}

function nightTable(rows, waves, eliteHpMul) {
  const lines = toMarkdown(
    [
      "night",
      "bodies",
      "challenge",
      "conc",
      "priced",
      "/gold",
      "ranged %",
      "siege %",
      "top contributor",
      "reward",
    ],
    [],
  );
  for (const [night, row] of nightTotals(rows, waves, eliteHpMul)) {
    const concentration = (BODIES_REF / row.bodies) ** CONCENTRATION_EXP;
    const priced = row.total * concentration;
    const top = [...row.perEnemy.entries()].sort((a, b) => b[1] - a[1])[0];
    lines.push(
      `| ${night} | ${row.bodies} | ${round(row.total, 0)} | ×${round(concentration, 2)} | ${round(
        priced,
        0,
      )} | ${round(priced / row.reward, 2)} | ${round(
        (100 * row.ranged) / row.total,
        0,
      )}% | ${round((100 * row.siege) / row.total, 0)}% | ${top[0]} ${round(
        (100 * top[1]) / row.total,
        0,
      )}% | ${row.reward} |`,
    );
  }
  return lines;
}

/** A night's price at a candidate anchor and exponent. */
function pricedNight(night, ref, exponent) {
  return night.total * (ref / night.bodies) ** exponent;
}

/** Rank correlation: does the ladder track anything the fights measured? */
function spearman(left, right) {
  const ranks = (values) => {
    const order = [...values]
      .map((value, index) => [value, index])
      .sort((a, b) => a[0] - b[0]);
    const out = Array.from({ length: values.length }, () => 0);
    for (const [rank, [, index]] of order.entries()) out[index] = rank + 1;
    return out;
  };
  const mean = (values) =>
    values.reduce((sum, value) => sum + value, 0) / values.length;
  const a = ranks(left);
  const b = ranks(right);
  const ma = mean(a);
  const mb = mean(b);
  let covariance = 0;
  let spreadA = 0;
  let spreadB = 0;
  for (let i = 0; i < a.length; i += 1) {
    covariance += (a[i] - ma) * (b[i] - mb);
    spreadA += (a[i] - ma) ** 2;
    spreadB += (b[i] - mb) ** 2;
  }
  return covariance / Math.sqrt(spreadA * spreadB);
}

/** Measured night win rates, read from the table the fight harness writes. */
function measuredWins(path) {
  let text;
  try {
    text = readFileSync(path, "utf8");
  } catch {
    throw new Error(`no fight report at ${path}: run npm run sim:fights -- report`);
  }
  const wins = new Map();
  for (const line of text.split("\n")) {
    // | night | fights | predicted % | real % | residual |
    const cells = /^\|\s*(\d+)\s*\|\s*\d+\s*\|\s*\d+%\s*\|\s*(\d+)%\s*\|/.exec(
      line,
    );
    if (cells && !wins.has(Number(cells[1])))
      wins.set(Number(cells[1]), Number(cells[2]));
  }
  if (wins.size === 0) throw new Error(`${path} has no per-night win table`);
  return wins;
}

/**
 * `BODIES_REF` × exponent over the ladder. The numbers quoted in
 * `docs/ECONOMY_SIM.md` under "Sensitivity of the term" come from here.
 */
function sweep(rows, waves, eliteHpMul) {
  const now = nightTotals(rows, waves, eliteHpMul);
  const wins = measuredWins(FIGHT_REPORT_PATH);
  const measured = [...wins.keys()].sort((a, b) => a - b);
  const gold = (totals, ref, exponent) =>
    [...totals.values()].map(
      (night) => pricedNight(night, ref, exponent) / night.reward,
    );
  const rho = (totals, ref, exponent) =>
    spearman(
      measured.map((night) => pricedNight(totals.get(night), ref, exponent)),
      measured.map((night) => wins.get(night)),
    );
  const spread = (values) => Math.max(...values) / Math.min(...values);
  const cv = (values) => {
    const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
    return (
      Math.sqrt(
        values.reduce((sum, value) => sum + (value - mean) ** 2, 0) /
          values.length,
      ) / mean
    );
  };
  const order = (ref, exponent) =>
    measured
      .map((night) => [night, pricedNight(now.get(night), ref, exponent)])
      .sort((a, b) => a[1] - b[1])
      .map(([night]) => night)
      .join(" < ");
  let factored = null;
  try {
    factored = nightTotals(
      rows,
      JSON.parse(
        execFileSync(
          "git",
          ["show", `${FACTORED_WAVES_REV}:public/data/waves.json`],
          { encoding: "utf8" },
        ),
      ),
      eliteHpMul,
    );
  } catch {
    console.log(
      `(no factored baseline: ${FACTORED_WAVES_REV} is not in this clone)\n`,
    );
  }
  const twins = (ref, exponent) =>
    measured
      .filter((night) => factored?.has(night))
      .map(
        (night) =>
          pricedNight(now.get(night), ref, exponent) /
          pricedNight(factored.get(night), ref, exponent),
      );
  const pct = (value) =>
    `${value >= 1 ? "+" : ""}${round((value - 1) * 100, 0)}%`;
  const range = (values) =>
    values.length === 0
      ? "—"
      : `${pct(Math.min(...values))} to ${pct(Math.max(...values))}`;
  const twinNights = measured.filter((night) => factored?.has(night));

  console.log(
    `Measured night wins (${FIGHT_REPORT_PATH}): ${measured
      .map((night) => `${night}: ${wins.get(night)}%`)
      .join(", ")}\n`,
  );

  console.log("## BODIES_REF is a scale\n");
  console.log(
    "The price order and the rank correlation are the same in every row; only the level moves.\n",
  );
  console.log("| REF | priced, night 5 | level | ρ(priced, win) | /gold 1–20 | spread |");
  console.log("|---|---|---|---|---|---|");
  for (const ref of SWEEP_REFS) {
    const values = gold(now, ref, CONCENTRATION_EXP);
    console.log(
      `| ${ref} | ${round(pricedNight(now.get(measured[0]), ref, CONCENTRATION_EXP), 0)} | ×${round((ref / BODIES_REF) ** CONCENTRATION_EXP, 2)} | ${round(rho(now, ref, CONCENTRATION_EXP), 2)} | ${round(Math.min(...values), 2)}–${round(Math.max(...values), 2)} | ${round(spread(values), 2)} |`,
    );
  }

  const geo = (values) =>
    Math.exp(
      values.reduce((sum, value) => sum + Math.log(value), 0) / values.length,
    );
  const anchorCount = geo(measured.map((night) => now.get(night).bodies));
  const liveGold = geo(
    measured.map(
      (night) =>
        pricedNight(now.get(night), BODIES_REF, CONCENTRATION_EXP) /
        now.get(night).reward,
    ),
  );
  const factoredGold = factored
    ? geo(
        twinNights.map(
          (night) => factored.get(night).total / factored.get(night).reward,
        ),
      )
    : null;
  console.log(
    `\nAnchor: the measured nights' body count has a geometric mean of ${round(
      anchorCount,
      2,
    )}, and \`/gold\` a geometric mean of ${round(
      liveGold,
      2,
    )} at the live constants against ${
      factoredGold === null ? "—" : round(factoredGold, 2)
    } for the factored sum.\n`,
  );

  console.log("\n## The exponent sets the level, not the order\n");
  console.log("| exponent | twins 5–12 | ρ(priced, win) | priced order, 5–12 | /gold 1–20 | spread | cv |");
  console.log("|---|---|---|---|---|---|---|");
  for (const exponent of SWEEP_EXPONENTS) {
    const values = gold(now, BODIES_REF, exponent);
    console.log(
      `| ${exponent} | ${range(twins(BODIES_REF, exponent))} | ${round(rho(now, BODIES_REF, exponent), 2)} | ${order(BODIES_REF, exponent)} | ${round(Math.min(...values), 2)}–${round(Math.max(...values), 2)} | ${round(spread(values), 2)} | ${round(cv(values), 2)} |`,
    );
  }

  console.log(`\n### Twins at the current constants (${BODIES_REF}, ${CONCENTRATION_EXP})\n`);
  if (twinNights.length === 0) {
    console.log("_unavailable: the factored baseline is not in this clone_\n");
  } else {
    const live = new Map(
      twinNights.map((night) => [
        night,
        pricedNight(now.get(night), BODIES_REF, CONCENTRATION_EXP) /
          pricedNight(factored.get(night), BODIES_REF, CONCENTRATION_EXP),
      ]),
    );
    console.log(`| night | ${twinNights.join(" | ")} |`);
    console.log(`|---|${twinNights.map(() => "---").join("|")}|`);
    console.log(
      `| tiered ÷ factored | ${twinNights.map((night) => round(live.get(night), 3)).join(" | ")} |`,
    );
  }

  console.log("\n## /gold spread, nights 1–20\n");
  console.log("Rows are identical down each column: REF is a scale.\n");
  console.log(`| REF \\ exp | ${SWEEP_EXPONENTS.join(" | ")} |`);
  console.log(`|---|${SWEEP_EXPONENTS.map(() => "---").join("|")}|`);
  for (const ref of SWEEP_REFS) {
    const row = SWEEP_EXPONENTS.map((exponent) =>
      round(spread(gold(now, ref, exponent)), 2),
    );
    console.log(`| ${ref} | ${row.join(" | ")} |`);
  }
}

const METHOD = [
  "A body's price is the damage it deals over the time it takes to remove it: `hp × dps`.",
  "`dps` is damage per activation over windup + active + recovery + cooldown (the cooldown is a",
  "gap after recovery). Both axes are normalised to the grunt, then multiplied back onto one scale:",
  "",
  "```",
  "cost      = 10 · hp / 55                  how hard it is to remove",
  "pressure  = 10 · dps / 8.33               how hard it hits while alive",
  "challenge = sqrt(cost · pressure)          grunt = 10",
  "```",
  "",
  "- `cost` 10 = one grunt's worth of your damage budget; 20 = twice a grunt's HP.",
  "- `press` 10 = a grunt's damage rate (8.3 dps); 20 = twice as hard.",
  "- The axes weigh the same. A damage-heavy split (`cost^0.4 · pressure^0.6`) was tried on",
  "  30 Nov 2026 and dropped: the tier-2 swap is HP-heavy (hp ×1.18–1.49, damage ×1.0–1.75, only",
  "  `grunt_t2` at 1.75), and measured, the nights whose damage total *fell* are the ones that got",
  "  harder — weighting damage pushes their price down 2–4%. The counts were authored at 0.5 / 0.5,",
  "  so the measured pair at constant price carries no axis information either way.",
  "- `auth÷meas` is the role premium: what the authored CR pays for reach, speed and role that",
  "  the mechanical price cannot see. Compare it inside a class only — a javelineer and a bruiser",
  "  are not competing for the same CR slot.",
  "- `CR@class` re-bases the measured price onto the class median premium: the CR a body would",
  "  carry if it followed its own class's pricing and nothing else. `Δ` is authored minus that.",
  "  Positive means authored expensive for what it does; negative means underpriced against its",
  "  peers.",
  "",
  "Enemy attacks resolve against one target, so there is no crowd term: splash radii in the data",
  "are visual, and a lobber or arrow-rain volley prices as a single hit sequence.",
  "",
  "Not in the number: reach (ranged bodies are unpunishable by melee), the ward's screen aura,",
  "dash burst that cannot be dodge-tanked, body-blocking, and the fact that a high-HP body also",
  "buys time for the rest of the wave.",
];

const enemies = readJson(ENEMIES_PATH);
const measured = measure(enemies);
const gruntRow = measured.find((row) => row.id === "grunt");
if (!gruntRow)
  throw new Error("enemies.json has no grunt to normalise against");
const rows = normalise(measured, gruntRow);
const waves = readJson(WAVES_PATH);
const eliteHpMul = readJson(GAMEPLAY_PATH).waves.eliteHpMul;
const variantsAt = process.argv.indexOf("--variants");

/** Price a variant proposal file against each base line's tuned premium. */
function priceVariants(path, write) {
  const file = readJson(path);
  const priced = normalise(measure(file), gruntRow);
  const byId = new Map(rows.map((row) => [row.id, row]));
  const header = [
    "variant",
    "base",
    "tier",
    "hp",
    "dmg",
    "dps",
    "cost",
    "press",
    "challenge",
    "CR",
    "note",
  ];
  const body = [];
  const ladder = new Map();
  for (const row of priced) {
    const source = file[row.id];
    const base = byId.get(source.baseId);
    if (!base)
      throw new Error(`variant ${row.id} names unknown base ${source.baseId}`);
    const premium = base.authored / base.challenge;
    const cr = Math.round(row.challenge * premium + (source.roleBump ?? 0));
    body.push([
      row.id,
      source.baseId,
      String(source.tier ?? ""),
      String(row.hp),
      String(row.perActivation),
      String(row.dps),
      String(row.cost),
      String(row.pressure),
      String(row.challenge),
      `**${cr}**`,
      source.roleNote ?? "",
    ]);
    if (!ladder.has(source.baseId))
      ladder.set(source.baseId, { base: base.authored });
    ladder.get(source.baseId)[`t${source.tier}`] = cr;
    if (write) source.challengeRating = cr;
  }
  console.log(toMarkdown(header, body).join("\n"));
  console.log("\n| line | base | T2 | T3 | T2× | T3× |");
  console.log("|---|---|---|---|---|---|");
  for (const [id, row] of [...ladder.entries()].sort(
    (a, b) => a[1].base - b[1].base,
  )) {
    console.log(
      `| ${id} | ${row.base} | ${row.t2 ?? "—"} | ${row.t3 ?? "—"} | ${row.t2 ? round(row.t2 / row.base, 2) : "—"}× | ${row.t3 ? round(row.t3 / row.base, 2) : "—"}× |`,
    );
  }
  if (write) {
    writeFileSync(path, `${JSON.stringify(file, null, 2)}\n`);
    console.log(`\nwrote challengeRating into ${path}`);
  }
}

if (variantsAt !== -1) {
  const path = process.argv[variantsAt + 1];
  if (!path || path.startsWith("--"))
    throw new Error("--variants needs a path");
  priceVariants(path, process.argv.includes("--write"));
} else if (process.argv.includes("--json")) {
  console.log(JSON.stringify({ rows, waves }, null, 2));
} else if (process.argv.includes("--sweep")) {
  sweep(rows, waves, eliteHpMul);
} else if (process.argv.includes("--doc")) {
  const doc = [
    "# Enemy challenge",
    "",
    "Generated by `node scripts/enemy-challenge.mjs --doc`. Do not hand-edit: re-run it after",
    "changing `public/data/enemies.json` or `public/data/waves.json`.",
    "",
    ...METHOD,
    "",
    "## Melee",
    "",
    ...toMarkdown(
      COLUMNS.map(([name]) => name),
      classBody(rows, "melee"),
    ),
    "",
    `Median authored÷measured across melee bodies: ×${classPremium(rows, "melee")}.`,
    "",
    "## Ranged",
    "",
    ...toMarkdown(
      COLUMNS.map(([name]) => name),
      classBody(rows, "ranged"),
    ),
    "",
    `Median authored÷measured across ranged bodies: ×${classPremium(rows, "ranged")}.`,
    "",
    "## Siege and wall damage",
    "",
    "`wall dps` is damage per second against the town wall; `struct dps` multiplies it by",
    "`structureDamageMul` for breach damage.",
    "",
    ...toMarkdown(
      ["enemy", "wall dps", "struct dps", "structureDamageMul"],
      rows
        .filter((row) => row.behavior === "wallSiege")
        .map((row) => [
          row.id,
          String(row.wallDps),
          String(row.structureDps),
          String(round(row.structureDps / row.wallDps)),
        ]),
    ),
    "",
    "## Night curve",
    "",
    "Total challenge of the authored wave beside the reward it pays. A group's price is scaled by",
    "its own optional `hpMul`/`damageMul`; no campaign night sets either — the ramp lives in the",
    "tier rows (`grunt_t2`, `grunt_t3`), so each night's curve is the sum of the bodies it spawns.",
    "",
    "The sum is linear in the body count, and measured difficulty is not: nights 5–12 re-authored",
    "onto tier-2 bodies at their old challenge with ~24% fewer bodies lost 25–34 points of win rate",
    "at nights 7–10 (648 real fights, 30 Nov 2026). `conc` prices that — `(30 / bodies)^0.5`, the",
    "quadratic-mean ratio rather than the sum — and `priced` is the challenge times it: the same",
    "budget in fewer, heavier bodies costs more. The exponent is a shape, not a fit; the pair moved",
    "price and count together, so it reproduces the swap's average cost, not which nights paid it",
    "(the largest multiplier of the run, night 6 at ×1.20, is also its easiest",
    "night at 90%). `/gold` divides `priced` by the reward: the tuning target when",
    "re-authoring composition.",
    "",
    ...nightTable(rows, waves, eliteHpMul),
    "",
  ].join("\n");
  writeFileSync(DOC_PATH, doc);
  console.log(`wrote ${DOC_PATH} (${doc.length} chars)`);
} else if (process.argv.includes("--all")) {
  console.log(
    toMarkdown(
      COLUMNS.map(([name]) => name),
      rows.map((row) => COLUMNS.map(([, get]) => String(get(row)))),
    ).join("\n"),
  );
} else {
  printClass(rows, "melee");
  printClass(rows, "ranged");
  if (process.argv.includes("--waves")) {
    console.log("\n");
    console.log(nightTable(rows, waves, eliteHpMul).join("\n"));
  }
}
