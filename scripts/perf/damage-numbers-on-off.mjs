#!/usr/bin/env node
/**
 * Busy-night A/B of the floating damage numbers, in the real game: one 60-enemy
 * night recorded with the numbers on (`?dmgNum=1`) and one with them off
 * (`?dmgNum=0`), from the same E2E build, on the same machine.
 *
 *   npm run build:e2e
 *   node scripts/perf/damage-numbers-on-off.mjs [--seconds 8] [--repeat 2]
 *        [--setting on|off|both] [--dpr 1] [--port 47317] [--out perf-results]
 *        [--dist dist]
 *
 * The settings alternate run by run (on, off, on, off), so a drift in machine
 * load spreads over both instead of landing on one.
 *
 * Each run prints frame time (rAF delta) p50 / p90 / max, game CPU per frame
 * (prestep -> postrender) and WebGL draws per frame, counted by
 * `scripts/perf/renderProbe.js`. A JSON copy lands in `perf-results/`.
 *
 * A tab that is off-screen, minimised or in a background window renders far
 * below 60 fps, and then frame time measures the browser's timer, not the game.
 * The driver samples the idle Town screen before each run and stops if that
 * sample is not at screen rate, so a throttled window cannot print frame
 * numbers at all.
 *
 * `dist/` must come from `npm run build:e2e` (the `?e2e=1` API drives the
 * night). Nothing here ships.
 */
import fs from "node:fs";
import path from "node:path";
import {
  bootGamePage,
  keepNightAlive,
  root,
  startPreviewServer,
  waitFor,
} from "./nightPage.mjs";

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, all) => {
    if (a.startsWith("--"))
      acc.push([
        a.slice(2),
        all[i + 1]?.startsWith("--") ? "1" : (all[i + 1] ?? "1"),
      ]);
    return acc;
  }, []),
);
const PORT = Number(args.port ?? 47317);
const SECONDS = Number(args.seconds ?? 8);
const REPEAT = Number(args.repeat ?? 2);
const DPR = Number(args.dpr ?? 1);
const SETTINGS =
  args.setting === "on"
    ? ["on"]
    : args.setting === "off"
      ? ["off"]
      : ["on", "off"];
const OUT = path.resolve(root, args.out ?? "perf-results");
const BASE = `http://127.0.0.1:${PORT}`;
/** JSON file of this session, named on the first saved run. */
let file = null;

const ENEMY_DEFS = [
  "grunt",
  "bruiser",
  "skirmisher",
  "charger",
  "lobber",
  "sentry_archer",
  "javelineer",
  "reaver",
];

const pct = (xs, q) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * (s.length - 1)))];
};
const r1 = (x) => Math.round(x * 10) / 10;
const maxOf = (xs) => (xs.length ? Math.max(...xs) : 0);
/** Median; with an even count, the mean of the two middle runs. */
const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};

function stats(frames, wallMs) {
  const raf = frames.map((f) => f.rafMs).filter((x) => x > 0);
  const cpu = frames.map((f) => f.stepMs);
  const draws = frames.map((f) => f.draw);
  return {
    frames: frames.length,
    fps: r1(frames.length / (wallMs / 1000)),
    frameMs: {
      p50: r1(pct(raf, 0.5)),
      p90: r1(pct(raf, 0.9)),
      max: r1(maxOf(raf)),
    },
    cpuMs: { p50: r1(pct(cpu, 0.5)), p90: r1(pct(cpu, 0.9)) },
    draw: {
      p50: Math.round(pct(draws, 0.5)),
      p90: Math.round(pct(draws, 0.9)),
      max: Math.round(maxOf(draws)),
    },
  };
}

/**
 * A visible tab idles at the screen rate: 16.7 ms on a 60 Hz screen, 33.3 ms on
 * a 30 Hz one. A hidden or background window renders at about 1 fps, so 50 ms
 * (20 fps) passes every real screen and still stops a throttled window.
 */
const SLOW_IDLE_MS = 50;

/**
 * Median rAF delta over 60 frames, sampled in the page. Only an idle screen can
 * separate "slow machine" from "throttled tab": the night itself is heavy by
 * design, so its frame time proves nothing about the window.
 */
function idleFrameMs() {
  return new Promise((resolve) => {
    const ds = [];
    let last = performance.now();
    const tick = (t) => {
      ds.push(t - last);
      last = t;
      if (ds.length < 60) {
        requestAnimationFrame(tick);
        return;
      }
      ds.sort((a, b) => a - b);
      resolve(ds[Math.floor(ds.length / 2)]);
    };
    requestAnimationFrame(tick);
  });
}

/**
 * The live `DamageNumberFx` and its gate. The driver fails a run whose gate
 * does not match the URL flag: two runs that both had the numbers off would
 * otherwise print "delta 0" as if it were a measurement.
 */
function readNumbersState() {
  const s = window.__DEFENSEGAME_GAME__.scene.getScene("Defense");
  const hosts = Object.values(s).find(
    (v) => v && typeof v === "object" && v.damageNumbers,
  );
  const fx =
    hosts?.damageNumbers ??
    Object.values(s).find(
      (v) => v && typeof v.isEnabled === "boolean" && "usesGlyphAtlas" in v,
    );
  if (!fx) return { enabled: null, labelsAtEnd: null, glyphAtlas: null };
  return {
    enabled: fx.isEnabled ?? null,
    labelsAtEnd: fx.texts?.size ?? null,
    glyphAtlas: fx.usesGlyphAtlas ?? null,
  };
}

/** One recorded night: 60 enemies in a ring, auto attack on, spells every 250 ms. */
async function measure(browser, setting) {
  const { ctx, page, renderer } = await bootGamePage(browser, {
    base: BASE,
    query: `&dmgNum=${setting === "on" ? 1 : 0}`,
    deviceScaleFactor: DPR,
  });
  // Town is idle: the one place where a low frame rate means the window is
  // throttled, not that the game is slow. Stop here rather than record numbers
  // that measure the browser's timer.
  const idleMs = await page.evaluate(idleFrameMs);
  if (idleMs > SLOW_IDLE_MS) {
    await ctx.close();
    throw new Error(
      `the tab idles at ${r1(1000 / idleMs)} fps on the Town screen (median rAF ${r1(idleMs)} ms, under 20 fps): ` +
        "a hidden, minimised or background window is throttled, so frame time would measure " +
        "the browser timer and not the game. Keep the browser window visible and on screen, then run again.",
    );
  }
  await page.evaluate(() => window.__DEFENSEGAME_E2E__.api.startNight());
  await waitFor(
    page,
    () =>
      window.__DEFENSEGAME_E2E__?.scene === "Defense" &&
      window.__DEFENSEGAME_E2E__?.ready === true,
  );
  await keepNightAlive(page);
  // Fresh lookup: `__DEFENSEGAME_E2E__` is replaced when the scene changes.
  await page.evaluate((defs) => {
    const a = window.__DEFENSEGAME_E2E__.api;
    a.setGodMode(true);
    for (let i = 0; i < 60; i++) {
      const ang = (i / 60) * Math.PI * 2;
      const r = 140 + (i % 5) * 50;
      a.spawnTestEnemyByDef(
        defs[i % defs.length],
        Math.cos(ang) * r,
        Math.sin(ang) * r,
      );
    }
    a.setAutoAttackEnabled(true);
  }, ENEMY_DEFS);
  // Let the crowd close in and the first numbers appear before recording.
  await page.waitForTimeout(1500);
  const gate = await page.evaluate(readNumbersState);
  if (gate.enabled !== (setting === "on")) {
    await ctx.close();
    throw new Error(
      `numbers are ${gate.enabled === null ? "not found" : gate.enabled ? "on" : "off"} in the "${setting}" run: check ?dmgNum and the build`,
    );
  }

  await page.evaluate(() => {
    window.__PERF__.frames = [];
    window.__PERF__.recording = true;
  });
  const t0 = Date.now();
  // Keep spells, projectiles and damage numbers flowing, on both settings the
  // same way, from one background loop so the timer does not set the pace.
  await page.evaluate(async (seconds) => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    for (let k = 0; k < seconds * 4; k++) {
      const a = window.__DEFENSEGAME_E2E__?.api;
      if (!a) break;
      void a.castSpell(k % 6);
      a.tapRanged();
      if (a.getEnemyCount() < 30) {
        for (let i = 0; i < 10; i++)
          a.spawnTestEnemyByDef("grunt", Math.cos(i) * 200, Math.sin(i) * 200);
      }
      await sleep(250);
    }
  }, SECONDS);
  const wallMs = Date.now() - t0;
  const { frames, enemiesAtEnd, sceneAtEnd, labelsAtEnd } = await page.evaluate(
    () => {
      window.__PERF__.recording = false;
      return {
        frames: window.__PERF__.frames,
        enemiesAtEnd:
          window.__DEFENSEGAME_E2E__?.api?.getEnemyCount?.() ?? null,
        sceneAtEnd: window.__DEFENSEGAME_E2E__?.scene,
        labelsAtEnd: (() => {
          const s = window.__DEFENSEGAME_GAME__.scene.getScene("Defense");
          const hosts = Object.values(s).find(
            (v) => v && typeof v === "object" && v.damageNumbers,
          );
          return hosts?.damageNumbers?.texts?.size ?? null;
        })(),
      };
    },
  );
  await ctx.close();
  return {
    setting,
    renderer,
    dpr: DPR,
    idleMs: r1(idleMs),
    glyphAtlas: gate.glyphAtlas,
    labelsAtEnd,
    wallMs,
    sceneAtEnd,
    enemiesAtEnd,
    ...stats(frames, wallMs),
  };
}

const pad = (v, w) => String(v).padStart(w);
function printRun(r) {
  console.log(
    `${pad(r.setting, 4)}${pad(r.fps, 8)}${pad(r.frameMs.p50, 11)}${pad(r.frameMs.p90, 11)}${pad(r.frameMs.max, 11)}${pad(r.cpuMs.p50, 9)}${pad(r.draw.p50, 11)}${pad(r.draw.p90, 11)}${pad(r.draw.max, 11)}${pad(r.enemiesAtEnd ?? "-", 8)}`,
  );
}
function printHead() {
  console.log(
    `\n${pad("dmg", 4)}${pad("fps", 8)}${pad("frame p50", 11)}${pad("frame p90", 11)}${pad("frame max", 11)}${pad("cpu p50", 9)}${pad("draws p50", 11)}${pad("draws p90", 11)}${pad("draws max", 11)}${pad("enemies", 8)}`,
  );
}

/** Median of the per-run figures, the row to read when the spread is wide. */
function medianRow(setting, runs) {
  const med = (pick) => median(runs.map(pick));
  return {
    setting: `${setting}*`,
    fps: med((r) => r.fps),
    frameMs: {
      p50: med((r) => r.frameMs.p50),
      p90: med((r) => r.frameMs.p90),
      max: med((r) => r.frameMs.max),
    },
    cpuMs: { p50: med((r) => r.cpuMs.p50), p90: med((r) => r.cpuMs.p90) },
    draw: {
      p50: med((r) => r.draw.p50),
      p90: med((r) => r.draw.p90),
      max: med((r) => r.draw.max),
    },
    enemiesAtEnd: "",
  };
}

function fail(message) {
  console.error(message);
  process.exitCode = 1;
}

/** Bad arguments, or null. Checked before anything starts a server. */
function argError() {
  if (!Number.isFinite(SECONDS) || SECONDS <= 0)
    return "--seconds must be a positive number";
  if (!Number.isInteger(REPEAT) || REPEAT < 1)
    return "--repeat must be a whole number of 1 or more";
  if (!Number.isFinite(DPR) || DPR <= 0)
    return "--dpr must be a positive number";
  if (!["on", "off", "both"].includes(args.setting ?? "both"))
    return "--setting must be on, off or both";
  return null;
}

/** Write the results so far; the file name is fixed by the first call. */
function save(results) {
  if (!file) {
    fs.mkdirSync(OUT, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    file = path.join(OUT, `damage-numbers-on-off-${stamp}.json`);
  }
  fs.writeFileSync(
    file,
    JSON.stringify(
      { seconds: SECONDS, repeat: REPEAT, dpr: DPR, results },
      null,
      2,
    ),
  );
}

/** One line under a run: canvas, backend, frame count and what was on screen. */
function printDetail(r) {
  const gl = r.renderer.gl ?? r.renderer.type;
  const backend =
    r.glyphAtlas === null
      ? ""
      : r.glyphAtlas
        ? ", glyph atlas"
        : ", canvas Text";
  console.log(
    `     ${r.renderer.canvas} @${r.dpr}x ${r.renderer.type} ${gl} — ${r.frames} frames in ${Math.round(r.wallMs / 100) / 10} s, idle ${r.idleMs} ms, ${r.enemiesAtEnd ?? "?"} enemies, ${r.labelsAtEnd ?? "?"} live labels at end${backend}`,
  );
}

/** Median row per setting, then the draw delta. */
function printSummary(results) {
  console.log("\nmedian of the runs per setting (* rows):");
  printHead();
  for (const setting of SETTINGS) {
    printRun(
      medianRow(
        setting,
        results.filter((r) => r.setting === setting),
      ),
    );
  }
  const on = results.filter((r) => r.setting === "on").map((r) => r.draw.p50);
  const off = results.filter((r) => r.setting === "off").map((r) => r.draw.p50);
  if (on.length && off.length) {
    console.log(
      `\nmedian draws: on ${Math.round(median(on))}, off ${Math.round(median(off))}, delta ${Math.round(median(on) - median(off))}`,
    );
  }
}

async function main() {
  const bad = argError();
  if (bad) return fail(bad);
  let chromium;
  try {
    ({ chromium } = await import("@playwright/test"));
  } catch {
    return fail(
      "damage-numbers-on-off needs Playwright (left out of the lean install):\n" +
        "  npm ci && npx playwright install chromium\n" +
        "then run this script again.",
    );
  }
  if (!fs.existsSync(path.join(root, args.dist ?? "dist", "index.html"))) {
    return fail(
      `no E2E build at ${args.dist ?? "dist"}/: run \`npm run build:e2e\` first.`,
    );
  }

  const server = await startPreviewServer({ port: PORT, dist: args.dist });
  const results = [];
  try {
    const browser = await chromium.launch();
    printHead();
    // Alternate the settings run by run so machine drift hits both.
    const order = Array.from({ length: REPEAT }, () => SETTINGS).flat();
    for (const setting of order) {
      const r = await measure(browser, setting);
      results.push(r);
      printRun(r);
      printDetail(r);
      save(results);
    }
    await browser.close();
  } finally {
    try {
      process.kill(-server.pid, "SIGTERM");
    } catch {
      // already gone
    }
  }
  printSummary(results);
  if (file) console.log(`wrote ${path.relative(root, file)}`);
}

main().catch((error) => {
  console.error(String(error?.message ?? error));
  process.exitCode = 1;
});
