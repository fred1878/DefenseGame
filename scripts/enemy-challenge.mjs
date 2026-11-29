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
 * the cooldown when recovery ends, so it is a gap, not a total. Ranged kits use
 * their own timing block and their own `damage`; splash kits add the extra
 * targets the sim's crowd model expects at 10 bodies alive.
 *
 * Authored `challengeRating` is printed beside the measured value. The ratio is
 * the *role premium* — what the CR pays for range, reach and speed that the
 * mechanical price does not see. That gap is the design lever for variants.
 *
 *   node scripts/enemy-challenge.mjs           # per-enemy table
 *   node scripts/enemy-challenge.mjs --waves   # + per-night composition budget
 *   node scripts/enemy-challenge.mjs --json    # machine readable
 */
import { readFileSync } from "node:fs";

const ENEMIES_PATH = "public/data/enemies.json";
const WAVES_PATH = "public/data/waves.json";
/** Same spread the economy sim uses for crowd targeting (`DEFAULT_POWER_MODEL`). */
const SPREAD_AREA_WU2 = 320_000;
/** Bodies alive in a typical mid-wave scrum, for splash pricing. */
const ALIVE = 10;

const round = (value, digits = 2) => Number(value.toFixed(digits));
const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));

/** Seconds per attack: the cooldown is a gap after recovery, not part of it. */
function swingSec(kit) {
  return (kit.windupMs + kit.activeMs + kit.recoveryMs + kit.cooldownMs) / 1000;
}

/** Expected extra targets for a splash of `radiusWu`, as a damage multiplier. */
function splashMul(radiusWu, scale = 1) {
  const share = Math.min(1, (Math.PI * radiusWu * radiusWu) / SPREAD_AREA_WU2);
  return 1 + (ALIVE - 1) * share * scale;
}

function kitDps(kit, damage) {
  const swing = swingSec(kit);
  return { swing, dps: damage / swing };
}

/**
 * Player-facing kit for an enemy. Returns the cadence of the primary attack and
 * the damage per activation, including the bursts that do not fit a plain
 * `damage / cycle` (charge dashes, zone ticks, hybrid melee/ranged blocks).
 */
function primaryKit(id, enemy) {
  const combat = enemy.combat ?? {};
  const dash = combat.charger;
  const melee = combat.melee;
  const ranged =
    combat.stationaryRanged ?? combat.javelineer ?? combat.lobber ?? undefined;
  const arrowRain = combat.arrowRain;

  if (id === "reaver" && melee) {
    // rangedHybrid: `maxMeleeSwings` melee swings, then retreat and shoot.
    const meleeBlock = 3 * swingSec(melee) * 1;
    const swing = meleeBlock + swingSec(combat.stationaryRanged);
    const damage = 3 * enemy.damage + combat.stationaryRanged.damage;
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
    const perZone =
      arrowRain.damage *
      arrowRain.tickDamageScale *
      arrowRain.maxTicks *
      splashMul(arrowRain.zoneRadiusWu);
    const d = kitDps(arrowRain, perZone);
    return { name: "zone", ...d };
  }

  if (combat.lobber) {
    const lob = combat.lobber;
    const d = kitDps(
      lob,
      lob.damage * splashMul(lob.blastRadiusWu, lob.blastDamageScale),
    );
    return { name: "lob", ...d };
  }

  if (melee) {
    const d = kitDps(melee, enemy.damage);
    return { name: "melee", ...d };
  }

  if (ranged) {
    const d = kitDps(ranged, ranged.damage);
    return { name: "ranged", ...d };
  }

  throw new Error(`No attack kit for enemy ${id}`);
}

const RANGED_KITS = new Set([
  "stationaryRanged",
  "javelineer",
  "lobber",
  "arrowRain",
]);

/** Coarse role, for grouping the authored-vs-measured premium. */
function roleOf(enemy) {
  if (enemy.behavior === "wallSiege") return "siege";
  if (enemy.behavior === "ward") return "support";
  if (enemy.behavior === "rangedHybrid") return "ranged";
  return Object.keys(enemy.combat ?? {}).some((key) => RANGED_KITS.has(key))
    ? "ranged"
    : "melee";
}

function measure(enemies) {
  const rows = Object.entries(enemies).map(([id, enemy]) => {
    const combat = enemy.combat ?? {};
    const kit = primaryKit(id, enemy);
    // Wall hits use the melee cadence; ranged kits hit the wall on their own.
    const wallTiming =
      combat.melee ??
      combat.stationaryRanged ??
      combat.javelineer ??
      combat.lobber ??
      combat.arrowRain;
    const wallSwing = swingSec(wallTiming);
    const wallDps = combat.wall.damage / wallSwing;
    const structureDps =
      (combat.wall.damage * (enemy.structureDamageMul ?? 1)) / wallSwing;
    return {
      id,
      behavior: enemy.behavior,
      role: roleOf(enemy),
      hp: enemy.hp,
      speedWu: enemy.speedWu,
      perActivation: round(kit.dps * kit.swing, 1),
      kit: kit.name,
      swingMs: round(kit.swing * 1000, 0),
      dps: round(kit.dps, 2),
      wallDps: round(wallDps, 2),
      structureDps: round(structureDps, 2),
      authored: enemy.challengeRating,
      weight: enemy.weight,
    };
  });
  return rows;
}

function normalise(rows) {
  const grunt = rows.find((row) => row.id === "grunt");
  if (!grunt) throw new Error("enemies.json has no grunt to normalise against");
  return rows.map((row) => {
    const cost = (10 * row.hp) / grunt.hp;
    const pressure = (10 * row.dps) / grunt.dps;
    const challenge = Math.sqrt(cost * pressure);
    return {
      ...row,
      cost: round(cost),
      pressure: round(pressure),
      challenge: round(challenge),
      premium: round(row.authored / challenge),
      valuePerSlot: round(challenge / row.weight, 3),
    };
  });
}

/** Least squares of log(authored) on log(cost) and log(pressure). */
function fitAuthored(rows) {
  const n = rows.length;
  const xs = rows.map((row) => [1, Math.log(row.cost), Math.log(row.pressure)]);
  const ys = rows.map((row) => Math.log(row.authored));
  const ata = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  const aty = [0, 0, 0];
  for (let i = 0; i < n; i += 1) {
    for (let r = 0; r < 3; r += 1) {
      aty[r] += xs[i][r] * ys[i];
      for (let c = 0; c < 3; c += 1) ata[r][c] += xs[i][r] * xs[i][c];
    }
  }
  // 3x3 solve (Gaussian elimination with partial pivoting).
  const m = ata.map((row, i) => [...row, aty[i]]);
  for (let col = 0; col < 3; col += 1) {
    let pivot = col;
    for (let r = col + 1; r < 3; r += 1) {
      if (Math.abs(m[r][col]) > Math.abs(m[pivot][col])) pivot = r;
    }
    [m[col], m[pivot]] = [m[pivot], m[col]];
    for (let r = 0; r < 3; r += 1) {
      if (r === col) continue;
      const f = m[r][col] / m[col][col];
      for (let c = col; c < 4; c += 1) m[r][c] -= f * m[col][c];
    }
  }
  const beta = [0, 1, 2].map((i) => m[i][3] / m[i][i]);
  const meanY = ys.reduce((a, b) => a + b, 0) / n;
  let ssRes = 0;
  let ssTot = 0;
  for (let i = 0; i < n; i += 1) {
    const pred = beta[0] + beta[1] * xs[i][1] + beta[2] * xs[i][2];
    ssRes += (ys[i] - pred) ** 2;
    ssTot += (ys[i] - meanY) ** 2;
  }
  return {
    a: Math.exp(beta[0]),
    costExp: beta[1],
    pressureExp: beta[2],
    r2: 1 - ssRes / ssTot,
  };
}

function printTable(rows) {
  const cols = [
    ["enemy", (r) => r.id],
    ["kit", (r) => r.kit],
    ["hp", (r) => r.hp],
    ["perAct", (r) => r.perActivation],
    ["swing", (r) => `${r.swingMs}ms`],
    ["dps", (r) => r.dps],
    ["wall", (r) => r.wallDps],
    ["cost", (r) => r.cost],
    ["press", (r) => r.pressure],
    ["challenge", (r) => r.challenge],
    ["auth", (r) => r.authored],
    ["×", (r) => r.premium],
    ["w", (r) => r.weight],
  ];
  console.log(`| ${cols.map(([h]) => h).join(" | ")} |`);
  console.log(`|${cols.map(() => "---").join("|")}|`);
  for (const row of rows) {
    console.log(`| ${cols.map(([, get]) => get(row)).join(" | ")} |`);
  }
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor((sorted.length - 1) / 2);
  return (sorted[mid] + sorted[mid + (sorted.length % 2 === 0 ? 1 : 0)]) / 2;
}

/** Author CR as a power of the measured challenge, and the premium by role. */
function printShape(rows, fit) {
  console.log(
    `\nauthored CR ≈ ${round(fit.a, 2)} · cost^${round(fit.costExp, 2)} · pressure^${round(
      fit.pressureExp,
      2,
    )} (R²=${round(fit.r2, 2)})`,
  );
  const byRole = new Map();
  for (const row of rows) {
    if (!byRole.has(row.role)) byRole.set(row.role, []);
    byRole.get(row.role).push(row.premium);
  }
  const parts = [...byRole.entries()].map(
    ([role, values]) =>
      `${role} ×${round(median(values))} (n=${values.length})`,
  );
  console.log(`role premium median (authored ÷ measured): ${parts.join(", ")}`);
  const sorted = [...rows].sort((a, b) => b.premium - a.premium);
  console.log(
    `premium spread: ${sorted[0].id} ×${sorted[0].premium} … ${
      sorted[sorted.length - 1].id
    } ×${sorted[sorted.length - 1].premium}`,
  );
}

function printWaves(rows, waves, eliteHpMul = 2) {
  const byId = new Map(rows.map((row) => [row.id, row]));
  const nights = Object.keys(waves)
    .map(Number)
    .sort((a, b) => a - b);
  console.log(
    "\n| night | bodies | challenge | /gold | ranged % | siege % | top contributor | reward |",
  );
  console.log("|---|---|---|---|---|---|---|---|");
  for (const night of nights) {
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
      const scale = Math.sqrt(
        (group.hpMul ?? 1) * (group.damageMul ?? 1) * elite,
      );
      const value = row.challenge * scale * group.count;
      bodies += group.count;
      total += value;
      perEnemy.set(group.enemyId, (perEnemy.get(group.enemyId) ?? 0) + value);
      if (row.kit === "ranged" || row.kit === "zone" || row.kit === "lob")
        ranged += value;
      if (row.behavior === "wallSiege") siege += value;
    }
    const top = [...perEnemy.entries()].sort((a, b) => b[1] - a[1])[0];
    console.log(
      `| ${night} | ${bodies} | ${round(total, 0)} | ${round(total / entry.rewardGold, 2)} | ${round(
        (100 * ranged) / total,
        0,
      )}% | ${round((100 * siege) / total, 0)}% | ${top[0]} ${round(
        (100 * top[1]) / total,
        0,
      )}% | ${entry.rewardGold} |`,
    );
  }
}

const enemies = readJson(ENEMIES_PATH);
const rows = normalise(measure(enemies));
const wantsWaves = process.argv.includes("--waves");
const wantsJson = process.argv.includes("--json");

if (wantsJson) {
  const waves = wantsWaves ? readJson(WAVES_PATH) : undefined;
  console.log(JSON.stringify({ rows, fit: fitAuthored(rows), waves }, null, 2));
} else {
  printTable(rows);
  printShape(rows, fitAuthored(rows));
  if (wantsWaves) {
    printWaves(
      rows,
      readJson(WAVES_PATH),
      readJson("public/data/gameplay.json").waves.eliteHpMul,
    );
  }
}
