#!/usr/bin/env node
/**
 * Menu open-time audit. Serves an E2E build, drives Chromium and times each
 * menu from the real canvas tap to the first frame that draws it: the Town
 * menus, and the night report's four boards from the night-end card.
 *
 *   npm run build:e2e
 *   npm run perf:menus                       # 5 runs, cpu x4
 *   node scripts/perf/menu-audit.mjs --dist dist --baseline-dist dist-base --gate
 *   node scripts/perf/menu-audit.mjs --menus nightReport,nightReportSpells
 *
 * Menus: endless (Haunted Well), wavePlanner (Plague Clinic), trader (Market
 * Stall), blacksmith (Moon Brazier), spellSort (Daylit Beacon), and the
 * night-end report's four boards (Overview, Damage, Spells, Field), timed on a
 * seeded night with a few structures and casts so the report is not empty. Each
 * run is a fresh browser context, so the first open of a menu is "cold" (lazy
 * chunk, first-time work) and the second is "warm". With --baseline-dist the two builds run interleaved
 * (A, B, A, B, …) so runner drift hits both equally, and the report compares
 * them.
 *
 * Per open (scripts/perf/menuProbe.js):
 *   tapToFrameMs     pointerdown → first frame drawn with the menu up
 *   longestTaskMs    longest main-thread task in the open (Chromium longtask)
 *   worstFrameMs     worst rAF gap from the tap until 500 ms after ready
 *   newText / newObjects / texUpload / measureText
 *                    deterministic work counters (same build + save → same
 *                    numbers on any machine), the low-noise regression signal
 *
 * Options
 *   --dist <dir>           E2E build under test (default dist)
 *   --baseline-dist <dir>  E2E build to compare against (A/B mode)
 *   --runs <n>             fresh-context runs per build (default 5)
 *   --cpu <rate>           CDP CPU throttling (default 4 ≈ mid-range phone)
 *   --dpr <n>              device pixel ratio (default 1; Text renders at DPR)
 *   --menus a,b            subset of endless,wavePlanner,trader,blacksmith,
 *                          spellSort,saveMenu,nightReport,nightReportDamage,
 *                          nightReportSpells,nightReportField
 *   --early                also open Endless / Wave Planner / spell bar before
 *                          the Town prefetch settles (a player who taps
 *                          straight away)
 *   --cpuprofile           write a .cpuprofile per open of run 1 (early,
 *                          cold and warm)
 *   --gate                 exit 1 when the build regresses past the thresholds
 *   --work-regress <f>     allowed growth in newText / texUpload (default 0.10)
 *   --time-regress <f>     allowed growth in tap→frame median (default 0.30)
 *   --time-floor-ms <ms>   ignore time growth below this (default 75)
 *   --out <dir>            output folder (default docs/perf-results/<date>-menu)
 */
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { topSelfTime } from "./cpu-profile-top.mjs";

const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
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

const RUNS = Number(args.runs ?? 5);
const CPU = Number(args.cpu ?? 4);
const DPR = Number(args.dpr ?? 1);
const PORT = Number(args.port ?? 47331);
const EARLY = args.early === "1";
const CPU_PROFILE = args.cpuprofile === "1";
const GATE = args.gate === "1";
const WORK_REGRESS = Number(args["work-regress"] ?? 0.1);
const TIME_REGRESS = Number(args["time-regress"] ?? 0.3);
const TIME_FLOOR_MS = Number(args["time-floor-ms"] ?? 75);
const OUT = path.resolve(
  root,
  args.out ?? `docs/perf-results/${new Date().toISOString().slice(0, 10)}-menu`,
);
const PROBE = path.join(root, "scripts/perf/menuProbe.js");

/**
 * The night the report boards are timed on. Seeds come from the shipped data,
 * so a balance change cannot leave a stale hp here: four structure kinds along
 * the wall side of the field (two are hit below), and the first three instant
 * projectile spells (cast below) for the Spells board.
 */
const STRUCTURES = JSON.parse(
  fs.readFileSync(path.join(root, "public/data/structures.json"), "utf8"),
);
const SPELLS = JSON.parse(
  fs.readFileSync(path.join(root, "public/data/spells.json"), "utf8"),
).spells;

function placedStructure(uid, typeId, tileX, tileY) {
  const stats = STRUCTURES.types[typeId].levels[0];
  return {
    uid,
    typeId,
    tileX,
    tileY,
    level: 1,
    hp: stats.hp,
    ...(stats.charges === undefined ? {} : { charges: stats.charges }),
  };
}

const SEED_STRUCTURES = [
  placedStructure("seed-palisade", "palisade", 0, 14),
  placedStructure("seed-turret", "arrow_turret", 2, 14),
  placedStructure("seed-trap", "spike_trap", 5, 15),
  placedStructure("seed-keg", "powder_keg", 6, 15),
];
const SEED_BAR = SPELLS.filter(
  (spell) =>
    spell.castableInDefense &&
    spell.channelMs === 0 &&
    spell.mechanicType === "projectile",
)
  .slice(0, 3)
  .map((spell) => spell.id);
if (SEED_BAR.length < 3) {
  throw new Error("no instant projectile spells to seed the report night");
}

const BUILDS = [
  { label: "head", dist: path.resolve(root, args.dist ?? "dist") },
  ...(args["baseline-dist"]
    ? [{ label: "base", dist: path.resolve(root, args["baseline-dist"]) }]
    : []),
];

/** Every report board closes the shared report frame with this target. */
const REPORT_CLOSE = "defense-report-close";

/**
 * Building tap target → ids that prove the menu is open, and its close button.
 * The night report opens from the night-end card, not Town (it has `target`,
 * no `building`); a `tab` entry is one board switched in place after the report
 * is up, so its ready predicate is the e2e API, not a tap target.
 */
const MENUS = {
  endless: {
    building: "town-building-town_special_haunted_well",
    ready: ["endless-start", "endless-close"],
    close: "endless-close",
  },
  wavePlanner: {
    building: "town-building-town_special_plague_clinic",
    ready: ["wave-planner-start", "wave-planner-close"],
    close: "wave-planner-close",
  },
  trader: {
    building: "town-building-town_market_stall",
    ready: ["shop-close", "shop-tab-sell", "shop-card-0"],
    close: "shop-close",
  },
  blacksmith: {
    building: "town-building-town_special_moon_brazier",
    ready: ["shop-close", "shop-tab-sell", "shop-card-0"],
    close: "shop-close",
  },
  spellSort: {
    // Slot 0 alone proves the sheet is up, so a base build from before the
    // Done tap target still reports ready (and is timed).
    building: "town-building-town_special_witchlight_beacon_daylit",
    ready: ["spell-sort-slot-0"],
    close: "spell-sort-done",
  },
  saveMenu: {
    building: "town-building-town_market_stall_daylit",
    ready: ["save-menu-close", "save-menu-slot-0"],
    close: "save-menu-close",
  },
  nightReport: {
    target: "defense-night-report-link",
    ready: ["defense-report-tab-overview", REPORT_CLOSE],
    close: REPORT_CLOSE,
  },
  ...Object.fromEntries(
    ["damage", "spells", "field"].map((board) => [
      `nightReport${board[0].toUpperCase()}${board.slice(1)}`,
      {
        tab: board,
        ready: [`api:nightReportBoard:${board}`],
        close: REPORT_CLOSE,
      },
    ]),
  ),
};
/** Report screens are the menus with no Town building to tap. */
const isReport = (id) => MENUS[id].building === undefined;
const MENU_IDS = (args.menus ?? Object.keys(MENUS).join(",")).split(",");
for (const id of MENU_IDS) {
  if (!MENUS[id]) throw new Error(`unknown menu ${id}`);
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json",
  ".png": "image/png",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".mp3": "audio/mpeg",
  ".ttf": "font/ttf",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ------------------------------------------------------------------ server */

/** One static server; `/<label>/…` serves that build (each build is rooted at /). */
function serve() {
  let current = BUILDS[0].dist;
  const server = http.createServer((req, res) => {
    const rel = decodeURIComponent((req.url ?? "/").split("?")[0]);
    let file = path.join(current, rel.endsWith("/") ? `${rel}index.html` : rel);
    if (!file.startsWith(current)) {
      res.writeHead(400).end();
      return;
    }
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      file = path.join(current, "index.html");
    }
    res.writeHead(200, {
      "content-type": MIME[path.extname(file)] ?? "application/octet-stream",
      "cache-control": "no-store",
    });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) =>
    server.listen(PORT, "127.0.0.1", () =>
      resolve({
        close: () => server.close(),
        use: (dist) => {
          current = dist;
        },
      }),
    ),
  );
}

/* ------------------------------------------------------------------ driver */

async function tapTargets(page) {
  return page.evaluate(
    () => window.__DEFENSEGAME_E2E__?.api?.getUiTapTargets?.() ?? {},
  );
}

/** Wait until `id` is reported at the same spot twice (no tween moving it). */
async function stableTarget(page, id, timeout = 30_000) {
  const until = Date.now() + timeout;
  let last = null;
  while (Date.now() < until) {
    const pt = (await tapTargets(page))[id];
    if (pt && last && pt.x === last.x && pt.y === last.y) return pt;
    last = pt ?? null;
    await sleep(60);
  }
  throw new Error(`tap target ${id} never settled`);
}

/** `stableTarget` with a null instead of a throw (does this build have it?). */
async function targetWithin(page, id, timeout = 5_000) {
  try {
    return await stableTarget(page, id, timeout);
  } catch {
    return null;
  }
}

/** Tap game coordinates (540×1200 logical canvas) through the real input path. */
async function tapGame(page, pt) {
  const box = await page.locator("canvas").first().boundingBox();
  await page.touchscreen.tap(
    box.x + (pt.x / 540) * box.width,
    box.y + (pt.y / 1200) * box.height,
  );
}

async function startProfile(cdp) {
  await cdp.send("Profiler.enable");
  await cdp.send("Profiler.setSamplingInterval", { interval: 200 });
  await cdp.send("Profiler.start");
}

/** Time one tap (the screen is already reachable) and read the probe. */
async function measureTap(page, pt, ready, { cdp, profileName } = {}) {
  await page.evaluate((r) => window.__menuProbe.arm(r), ready);
  if (profileName) await startProfile(cdp);
  await tapGame(page, pt);
  await page.waitForFunction(() => window.__menuProbe.result !== null, null, {
    timeout: 70_000,
    polling: 50,
  });
  const result = await page.evaluate(() => window.__menuProbe.result);
  // A cold and a warm open of the same menu are profiled: the difference is
  // the build, the constant part is everything else.
  let profileTop;
  if (profileName) {
    const { profile } = await cdp.send("Profiler.stop");
    fs.writeFileSync(
      path.join(OUT, `${profileName}.cpuprofile`),
      JSON.stringify(profile),
    );
    profileTop = topSelfTime(profile);
  }
  return profileTop ? { ...result, profileName, profileTop } : result;
}

/** The report is only reachable from the night-end card; tap it unmeasured. */
async function openReport(page) {
  const board = await page.evaluate(
    () => window.__DEFENSEGAME_E2E__?.api?.nightReportBoard?.() ?? null,
  );
  if (board !== null) return;
  const link = await stableTarget(page, "defense-night-report-link");
  await tapGame(page, link);
  await page.waitForFunction(
    () => window.__DEFENSEGAME_E2E__?.api?.nightReportBoard?.() === "overview",
    null,
    { timeout: 20_000, polling: 50 },
  );
  await stableTarget(page, "defense-report-close");
}

/** Close a measured menu and let the card (or Town) settle. */
async function closeMenu(page, menuId, origin) {
  const close = (await tapTargets(page))[MENUS[menuId].close];
  if (close) {
    await tapGame(page, close);
    await page.waitForFunction(
      (id) =>
        !(id in (window.__DEFENSEGAME_E2E__?.api?.getUiTapTargets?.() ?? {})),
      MENUS[menuId].close,
      { timeout: 20_000, polling: 50 },
    );
    await sleep(300);
    return;
  }
  // A base build from before this menu grew its close target (the PR that
  // adds the menu runs against the old build): there is no button to tap, so
  // reload rather than leave the modal blocking the next open.
  await page.reload({ waitUntil: "load" });
  await bootTown(page, origin);
  if (isReport(menuId)) await bootNightEnd(page);
  await sleep(300);
}

async function measureOpen(page, menuId, { cdp, profileName, origin } = {}) {
  const menu = MENUS[menuId];
  if (menu.tab) await openReport(page);
  // A base build's older report may not have this board: give up quickly
  // instead of waiting out the settle timeout, then leave the frame closed.
  const pt = menu.tab
    ? await targetWithin(page, `defense-report-tab-${menu.tab}`, 5_000)
    : await stableTarget(page, menu.target ?? menu.building);
  if (!pt) {
    await closeMenu(page, menuId, origin);
    return { unsupported: true };
  }
  const result = await measureTap(page, pt, menu.ready, { cdp, profileName });
  await closeMenu(page, menuId, origin);
  return result;
}

/**
 * A deterministic night-end card: three structures, three casts, one kill, some
 * damage and a win, so the Spells and Field boards have real rows. The report's
 * own screens are what is timed, not getting here.
 */
async function bootNightEnd(page) {
  await page.evaluate(
    ({ structures, spellIds }) => {
      const api = window.__DEFENSEGAME_E2E__?.api;
      const save = api?.getSave();
      if (!api || !save) return;
      // Structures are read from the save when the night starts.
      const slots = [...save.spellBar.slots];
      spellIds.forEach((id, i) => {
        slots[i] = id;
      });
      // A reload rebuilds the bar from its pages, and the active page's slots
      // win over the top-level mirror: a seed that writes only `slots` is
      // dropped, and the night casts whatever the bar held before (in CI it
      // did not hold the seeded spells, so their casts never started).
      const active = save.spellBar.activePage ?? 0;
      const pages = (save.spellBar.pages ?? []).map((page, i) =>
        i === active
          ? {
              ...page,
              slots: [...slots],
              autoCastSpellIds: (page.autoCastSpellIds ?? []).filter((id) =>
                slots.includes(id),
              ),
            }
          : page,
      );
      api.setSave({
        gold: 5000,
        night: 18,
        defense: { ...save.defense, structures },
        spellBar: { ...save.spellBar, slots, pages },
      });
    },
    { structures: SEED_STRUCTURES, spellIds: SEED_BAR },
  );
  // Town starts the night from the save it booted with, so boot it on the
  // seeded save: a setSave after boot is overwritten when the run starts.
  await page.reload({ waitUntil: "load" });
  await page.waitForFunction(
    () =>
      window.__DEFENSEGAME_E2E__?.ready === true &&
      window.__DEFENSEGAME_E2E__.scene === "Town",
    null,
    { timeout: 90_000, polling: 50 },
  );
  await page.waitForFunction(
    () => window.__DEFENSEGAME_E2E__?.assetsLoaded === true,
    null,
    { timeout: 120_000, polling: 100 },
  );
  await page.evaluate(() => {
    const api = window.__DEFENSEGAME_E2E__?.api;
    api?.setManualReturnToTown(true);
    api?.startNight();
  });
  await page.waitForFunction(
    () => {
      const s = window.__DEFENSEGAME_E2E__;
      return s?.scene === "Defense" && s?.ready === true;
    },
    null,
    { timeout: 90_000, polling: 50 },
  );
  const casts = await page.evaluate(async (spellIds) => {
    const api = window.__DEFENSEGAME_E2E__?.api;
    if (!api) throw new Error("seeded night: E2E api missing");
    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const tally = () => api.getCastTally().casts;
    const total = () =>
      Object.values(tally()).reduce((sum, count) => sum + count, 0);
    const waitUntil = async (done, ms) => {
      const stop = performance.now() + ms;
      while (!done() && performance.now() < stop) await sleep(50);
      return done();
    };
    const probe = () => ({
      casts: tally(),
      bar: api.getSave()?.spellBar.slots ?? null,
      cast: api.getSpellCastState(),
      attack: api.getAttackPhase(),
      auto: api.getAutoAttackEnabled(),
      nightEnded: api.nightEnded(),
      enemies: api.getEnemyCount(),
    });
    api.setGodMode(true);
    // A press that lands while the hero is swinging only queues, and the bar's
    // one-slot queue drops the older press when the next one arrives: a
    // back-to-back run of presses can lose a spell for good. The seeded night
    // is about the report panels, not the fight, so keep auto-attack off,
    // press on an idle hero and read the cast count back after each press.
    api.setAutoAttackEnabled(false);
    const slots = api.getSave()?.spellBar.slots ?? [];
    // The seed has to survive the reload, or the night casts the old bar and
    // the Spells board is not what this node measured.
    const bar = slots.slice(0, spellIds.length);
    if (bar.join() !== spellIds.join()) {
      throw new Error(
        `seeded night: bar is ${JSON.stringify(bar)}, ` +
          `wanted ${JSON.stringify(spellIds)}`,
      );
    }
    const idle = () =>
      api.getSpellCastState().phase === null && api.getAttackPhase() === "idle";
    const trace = [];
    for (let slot = 0; slot < spellIds.length; slot++) {
      const before = total();
      for (let press = 0; press < 4 && total() === before; press++) {
        await waitUntil(idle, 2_000);
        await api.castSpell(slot);
        const grew = await waitUntil(() => total() > before, 800);
        const cast = api.getSpellCastState();
        trace.push({
          slot,
          grew,
          phase: cast.phase,
          active: cast.activeSpellId,
          attack: api.getAttackPhase(),
        });
      }
    }
    // Let the last windup finish so every seeded projectile has flown before
    // the night ends under it.
    await waitUntil(() => api.getSpellCastState().phase === null, 5_000);
    // Field's taken / lost meters and breach log: one damaged, one destroyed.
    api.damageDefenseStructure("seed-palisade", 40);
    api.damageDefenseStructure("seed-keg", 200);
    api.spawnTestEnemy(80, 0);
    api.spawnTestEnemy(-60, 0);
    api.damageFirstLivingEnemy(120);
    api.killAllEnemies();
    api.damagePlayer(20);
    api.forceWinNight();
    // An empty Spells board would silently be the old measurement: say what
    // each press did and what the run looked like instead.
    const landed = tally();
    if (total() < spellIds.length) {
      throw new Error(
        `seeded night: ${total()} of ${spellIds.length} casts started ` +
          `(presses: ${JSON.stringify(trace)}; ` +
          `run: ${JSON.stringify(probe())})`,
      );
    }
    return landed;
  }, SEED_BAR);
  console.log(`seeded casts: ${Object.keys(casts).join(", ")}`);
  await page.waitForFunction(
    () => {
      const api = window.__DEFENSEGAME_E2E__?.api;
      return api?.nightEnded?.() === true && api?.hasReturnButton?.() === true;
    },
    null,
    { timeout: 30_000, polling: 50 },
  );
}

/** Last console errors/warnings and page errors per page, for timeout reports. */
const PAGE_LOGS = new WeakMap();
const PAGE_LOG_LINES = 25;

function watchPageConsole(page) {
  const lines = [];
  PAGE_LOGS.set(page, lines);
  const push = (line) => {
    lines.push(line.slice(0, 300));
    if (lines.length > PAGE_LOG_LINES) lines.shift();
  };
  page.on("console", (m) => {
    if (m.type() !== "error" && m.type() !== "warning") return;
    // Chromium's GPU-stall and link-preload warnings are on every run.
    if (/GL Driver Message|preloaded using link preload/.test(m.text())) return;
    push(`console.${m.type()}: ${m.text()}`);
  });
  page.on("pageerror", (e) => push(`pageerror: ${e.message}`));
  page.on("requestfailed", (r) =>
    push(`requestfailed: ${r.url()} (${r.failure()?.errorText ?? "?"})`),
  );
}

/**
 * `page.waitForFunction` that says what it was waiting for on a timeout, with
 * the E2E state the page reports and its last console errors. The bare
 * Playwright TimeoutError names neither (its `log` is empty for a polled
 * predicate), which is all a CI log would otherwise show.
 */
async function waitForPage(page, what, fn, timeout, polling = 100) {
  try {
    await page.waitForFunction(fn, null, { timeout, polling });
  } catch (err) {
    if (err?.name !== "TimeoutError") throw err;
    const state = await page
      .evaluate(() => {
        const g = window.__DEFENSEGAME_E2E__;
        return g
          ? JSON.stringify({
              ready: g.ready,
              scene: g.scene,
              assetsLoaded: g.assetsLoaded,
            })
          : "window.__DEFENSEGAME_E2E__ is not set";
      })
      .catch((e) => `unreadable (${e.message})`);
    const logs = PAGE_LOGS.get(page) ?? [];
    throw new Error(
      [
        `Timed out after ${timeout / 1000}s waiting for ${what}.`,
        `E2E state: ${state}`,
        logs.length
          ? `Page console (last ${logs.length}):\n${logs.map((l) => `  ${l}`).join("\n")}`
          : "Page console: no errors or warnings.",
      ].join("\n"),
      { cause: err },
    );
  }
}

async function bootTown(page, origin) {
  await page.goto(`${origin}/?e2e=1`, { waitUntil: "load" });
  await waitForPage(
    page,
    "the Town scene to report ready",
    () =>
      window.__DEFENSEGAME_E2E__?.ready === true &&
      window.__DEFENSEGAME_E2E__.scene === "Town",
    90_000,
    50,
  );
  // Same save every run: night 3 stock, enough gold that nothing is greyed.
  await page.evaluate(() =>
    window.__DEFENSEGAME_E2E__?.api?.setSave({ gold: 5000, night: 3 }),
  );
}

async function earlyOpens(page, { cdp, build, run, origin } = {}) {
  const out = [];
  for (const menuId of ["endless", "wavePlanner", "spellSort"]) {
    if (!MENU_IDS.includes(menuId)) continue;
    const prefetchDone = await page.evaluate(
      () => window.__DEFENSEGAME_E2E__?.assetsLoaded === true,
    );
    // The early open is the one with the prefetch still running, so profile it
    // too: it is where the worst frame lives.
    const profileName =
      CPU_PROFILE && run === 1 ? `${build.label}-${menuId}-early` : undefined;
    const r = await measureOpen(page, menuId, { cdp, profileName, origin });
    out.push({ menu: menuId, phase: "early", prefetchDone, ...r });
  }
  return out;
}

/** Time every report board twice, and report which boards this build has. */
async function reportOpens(page, { cdp, build, run, origin, reportIds }) {
  const opens = [];
  await bootNightEnd(page);
  // A base build from before the report exists has no link: say so instead
  // of timing four 30 s timeouts in every run.
  const supported =
    (await targetWithin(page, "defense-night-report-link", 5_000)) !== null;
  for (const phase of ["cold", "warm"]) {
    for (const menuId of reportIds) {
      const profileName =
        CPU_PROFILE && run === 1
          ? `${build.label}-${menuId}-${phase}`
          : undefined;
      const r = supported
        ? await measureOpen(page, menuId, { cdp, profileName, origin })
        : { unsupported: true };
      opens.push({ menu: menuId, phase, ...r });
    }
  }
  // A base build with fewer boards is known from what was measured, without
  // opening the report again.
  const screens = reportIds.filter((id) =>
    opens.some((o) => o.menu === id && !o.unsupported),
  );
  return { opens, screens };
}

async function oneRun(browser, origin, build, run) {
  const context = await browser.newContext({
    viewport: { width: 540, height: 1200 },
    deviceScaleFactor: DPR,
    hasTouch: true,
  });
  const page = await context.newPage();
  watchPageConsole(page);
  await page.addInitScript({ path: PROBE });
  const cdp = await context.newCDPSession(page);
  if (CPU > 1) await cdp.send("Emulation.setCPUThrottlingRate", { rate: CPU });
  await bootTown(page, origin);
  const opens = EARLY
    ? await earlyOpens(page, { cdp, build, run, origin })
    : [];
  await waitForPage(
    page,
    "the Town prefetch to publish assetsLoaded (a 'Could not load town assets' error below means a batch timed out)",
    () => window.__DEFENSEGAME_E2E__?.assetsLoaded === true,
    120_000,
  );
  await sleep(500);
  const townIds = MENU_IDS.filter((id) => !isReport(id));
  const reportIds = MENU_IDS.filter(isReport);
  for (const phase of ["cold", "warm"]) {
    for (const menuId of townIds) {
      const profileName =
        CPU_PROFILE && run === 1
          ? `${build.label}-${menuId}-${phase}`
          : undefined;
      const r = await measureOpen(page, menuId, { cdp, profileName, origin });
      opens.push({ menu: menuId, phase, ...r });
    }
  }
  if (reportIds.length) {
    const report = await reportOpens(page, {
      cdp,
      build,
      run,
      origin,
      reportIds,
    });
    opens.push(...report.opens);
    await context.close();
    return { build: build.label, run, opens, reportScreens: report.screens };
  }
  await context.close();
  return { build: build.label, run, opens };
}

/* ----------------------------------------------------------------- reports */

const median = (xs) => {
  const s = xs.filter((x) => x != null).sort((a, b) => a - b);
  if (!s.length) return null;
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const r1 = (x) => (x == null ? null : Number(x.toFixed(1)));
const WORK_KEYS = [
  "newText",
  "newObjects",
  "texUpload",
  "measureText",
  "canvas2d",
];

function summarise(runs) {
  const groups = {};
  for (const run of runs) {
    for (const o of run.opens) {
      if (o.unsupported) continue;
      const k = `${o.menu}:${o.phase}`;
      groups[k] ??= [];
      groups[k].push(o);
    }
  }
  const summary = {};
  for (const [k, os] of Object.entries(groups)) {
    const s = {
      n: os.length,
      timedOut: os.filter((o) => o.timedOut).length,
      tapToFrameMs: r1(median(os.map((o) => o.tapToFrameMs))),
      tapToFrameMaxMs: r1(Math.max(...os.map((o) => o.tapToFrameMs ?? 0))),
      longestTaskMs: r1(median(os.map((o) => o.longestTaskMs))),
      worstFrameMs: r1(median(os.map((o) => o.worstFrameMs))),
    };
    for (const w of WORK_KEYS) s[w] = median(os.map((o) => o.work?.[w]));
    // Attribution of the widest frame gap: what that one frame spent itself on.
    const wf = os.map((o) => o.worstFrame).filter(Boolean);
    const wfm = (key) => median(wf.map((w) => w[key]));
    s.worstStartMs = r1(wfm("startMs"));
    s.worstEndMs = r1(wfm("endMs"));
    s.worstUploadImage = r1(wfm("texUploadImage"));
    s.worstUploadCanvas = r1(wfm("texUploadCanvas"));
    s.worstUploadPx = r1(wfm("texUploadPx"));
    s.worstMeasureText = r1(wfm("measureText"));
    s.worstFillText = r1(wfm("fillText"));
    s.worstLongestTaskMs = r1(wfm("longestTaskMs"));
    s.worstDrawCalls = r1(wfm("drawCalls"));
    s.worstFbCreate = r1(wfm("fbCreate"));
    s.worstFbAttach = r1(wfm("fbAttach"));
    s.worstShaderLink = r1(wfm("shaderLink"));
    s.worstReadyBefore = wf.filter((w) => w.readyBefore).length;
    s.worstReadyDuring = wf.filter((w) => w.readyDuring).length;
    summary[k] = s;
  }
  return summary;
}

const cell = (v) => String(v).replace(/\|/g, "\\|");

/**
 * One table per profiled open: what the open spent itself on, flat. This is the
 * part that names a long task — the summary table says a 343 ms task exists on
 * every open, this says whose code it is.
 */
function profileSection(opens) {
  const profiled = opens.filter((o) => o.profileTop?.top?.length);
  if (!profiled.length) return "";
  const blocks = profiled.map((o) => {
    const total = o.profileTop.totalMs || 1;
    const rows = o.profileTop.top.map(
      (f) =>
        `| ${cell(f.fn)} | ${cell(f.where ? `${f.where}:${f.line}` : "—")} | ${f.ms.toFixed(1)} | ${Math.round((f.ms / total) * 100)}% |`,
    );
    return [
      `#### ${o.menu}:${o.phase} — ${Math.round(total)} ms profiled`,
      "",
      "| function | where | self ms | % |",
      "|---|---|---|---|",
      ...rows,
      "",
    ].join("\n");
  });
  return [
    "### Where an open spends itself (V8 self time, profiled opens)",
    "",
    ...blocks,
  ].join("\n");
}

/**
 * What the widest frame gap spent. The summary table says how long it was; this
 * says whether it was the prefetch's assets (`<img>` sources) or the panel's own
 * labels (canvas sources), so the next fix targets the real cost.
 */
function worstFrameSection(label, summary) {
  const rows = Object.entries(summary).filter(
    ([, s]) => s.worstFrameMs != null && s.worstUploadImage != null,
  );
  if (!rows.length) return "";
  return [
    `#### ${label}: what the worst frame spends (medians)`,
    "",
    "The widest gap between animation frames, from the tap until 500 ms after the panel is up.",
    "`image` uploads are prefetched assets (`<img>` / ImageBitmap sources); `canvas` uploads are",
    "panel labels rasterised at DPR; `px` is the pixels uploaded. `draws` / `fb new` / `shaders`",
    "are the GL draw calls, framebuffer allocations and shader links inside the gap, i.e. what the",
    "frame itself did. `panel up` counts runs where the panel already reported its targets when the",
    "gap started, `ready in gap` runs where it became ready inside the gap (the gap holds the build).",
    "",
    "| menu:phase | worst frame ms | at ms from tap | image uploads | canvas uploads | px uploaded | measureText | fillText | draws | fb new | shaders | longest task ms | panel up | ready in gap |",
    "|---|---|---|---|---|---|---|---|---|---|---|---|---|---|",
    ...rows.map(
      ([k, s]) =>
        `| ${k} | ${s.worstFrameMs} | ${s.worstStartMs}–${s.worstEndMs} | ${s.worstUploadImage} | ${s.worstUploadCanvas} | ${s.worstUploadPx} | ${s.worstMeasureText} | ${s.worstFillText} | ${s.worstDrawCalls} | ${s.worstFbCreate} | ${s.worstShaderLink} | ${s.worstLongestTaskMs} | ${s.worstReadyBefore}/${s.n} | ${s.worstReadyDuring}/${s.n} |`,
    ),
    "",
  ].join("\n");
}

function summaryTable(label, summary) {
  const rows = Object.entries(summary).map(
    ([k, s]) =>
      `| ${k} | ${s.n} | ${s.tapToFrameMs} | ${s.tapToFrameMaxMs} | ${s.longestTaskMs} | ${s.worstFrameMs} | ${s.newText} | ${s.newObjects} | ${s.texUpload} | ${s.measureText} | ${s.timedOut} |`,
  );
  return [
    `#### ${label}`,
    "",
    "| menu:phase | n | tap→frame ms (median) | max ms | longest task ms | worst frame ms | new Text | new objects | tex uploads | measureText | timeouts |",
    "|---|---|---|---|---|---|---|---|---|---|---|",
    ...rows,
    "",
  ].join("\n");
}

/**
 * Label the one long task every open pays. Without this the `longest task ms`
 * column reads as a mystery number, or worse as our code. The profiles and the
 * worst-frame probe together say one frame rasterised on the CPU (SwiftShader)
 * and composited: no texture uploads, no text work, no app JS in the gap. A
 * paired x1/x4 reading of the same board shows most of the stall survives the
 * throttle change, so it is the software rasteriser, not CPU throughput.
 * Printed only when this run profiled opens (`--cpuprofile`), because the
 * percentages come from those samples.
 */
function constantTaskNote(opens) {
  const profiled = opens.filter((o) => o.profileTop?.top?.length);
  if (!profiled.length) return "";
  const taskMs = median(
    profiled.map((o) => o.longestTaskMs).filter((v) => v > 0),
  );
  const nativeShare = median(
    profiled.map((o) => {
      const total = o.profileTop.totalMs || 1;
      const ms = o.profileTop.top
        .filter((f) => f.fn === "(program)" || f.fn === "texImage2D")
        .reduce((sum, f) => sum + f.ms, 0);
      return Math.round((ms / total) * 100);
    }),
  );
  return [
    "### What the constant long task is",
    "",
    `Every open — cold or warm — pays one long task of ${taskMs == null ? "a constant" : `~${Math.round(taskMs)} ms`} (\`longest task ms\` above).`,
    `The profiled opens put ${Math.round(nativeShare)} % of samples in V8's \`(program)\` bucket`,
    "plus `texImage2D`, and no app function gets past a few milliseconds. With the worst-frame",
    "probe that is **one frame rasterised on the CPU (SwiftShader here) and composited**, not",
    "our JavaScript and not label uploads: the gap starts with the panel already up and holds",
    "only the scene's draw calls — 0 texture uploads, 0 `measureText`, 0 px uploaded.",
    "",
    "It is mostly the capture environment rather than CPU throughput. The same board on the same",
    "build, profiler off, 2 runs per rate, cold and warm (5 Dec 2026, night report Spells, DPR 1):",
    "",
    "| cpu | longest task ms | long-task total ms | tap→frame ms |",
    "|---|---|---|---|",
    "| x1 | 287 / 269 / 309 / 272 | 528–793 | 741 / 1042 / 1013 / 1052 |",
    "| x4 | 357 / 400 / 403 / 386 | 704–1124 | 1217 / 1460 / 1583 / 1162 |",
    "",
    "x4 adds ~110 ms to a ~280 ms floor, so ~70–75 % of the stall is throttle-invariant",
    "raster/composite work. Fewer labels lower the new-Text and upload counters, not this number.",
    "The per-open breakdown follows below.",
    "",
  ].join("\n");
}

const grew = (head, base, frac, floor) =>
  head != null &&
  base != null &&
  head > base * (1 + frac) &&
  head - base >= floor;

/**
 * Head vs base per menu:phase; `regressions` lists what breaks the gate. The
 * night report is only compared when both builds have the same boards: a
 * branch that adds one would otherwise gate its own new panels.
 */
function compare(head, base, { reportComparable = true } = {}) {
  const rows = [];
  const regressions = [];
  for (const [k, h] of Object.entries(head)) {
    const b = base[k];
    if (!b) continue;
    if (!reportComparable && isReport(k.split(":")[0])) continue;
    const pct = (x, y) =>
      x == null || !y ? "-" : `${(((x - y) / y) * 100).toFixed(0)}%`;
    rows.push(
      `| ${k} | ${b.tapToFrameMs} → ${h.tapToFrameMs} (${pct(h.tapToFrameMs, b.tapToFrameMs)}) | ${b.newText} → ${h.newText} | ${b.texUpload} → ${h.texUpload} | ${b.newObjects} → ${h.newObjects} |`,
    );
    if (grew(h.tapToFrameMs, b.tapToFrameMs, TIME_REGRESS, TIME_FLOOR_MS)) {
      regressions.push(
        `${k}: tap→frame ${b.tapToFrameMs} → ${h.tapToFrameMs} ms`,
      );
    }
    for (const w of ["newText", "texUpload"]) {
      if (grew(h[w], b[w], WORK_REGRESS, 10)) {
        regressions.push(`${k}: ${w} ${b[w]} → ${h[w]}`);
      }
    }
    if (h.timedOut > 0)
      regressions.push(`${k}: ${h.timedOut} open(s) timed out`);
  }
  const md = [
    "#### head vs base (medians)",
    "",
    "| menu:phase | tap→frame ms | new Text | tex uploads | new objects |",
    "|---|---|---|---|---|",
    ...rows,
    "",
    `Gate: tap→frame may grow ≤ ${TIME_REGRESS * 100}% (or < ${TIME_FLOOR_MS} ms); new Text / tex uploads ≤ ${WORK_REGRESS * 100}% (or < 10).`,
    "",
    regressions.length
      ? `**Regressions:**\n${regressions.map((r) => `- ${r}`).join("\n")}`
      : "No regressions past the thresholds.",
    "",
  ].join("\n");
  return { md, regressions };
}

/* -------------------------------------------------------------------- main */

async function runAll(server, browser) {
  const origin = `http://127.0.0.1:${PORT}`;
  const runs = [];
  for (let i = 1; i <= RUNS; i++) {
    // Interleave builds; flip the order each run so neither always goes first.
    const order = i % 2 ? BUILDS : [...BUILDS].reverse();
    for (const build of order) {
      server.use(build.dist);
      const r = await oneRun(browser, origin, build, i);
      runs.push(r);
      const line = r.opens
        .map(
          (o) =>
            `${o.menu}:${o.phase}=${
              o.unsupported
                ? "skip"
                : o.tapToFrameMs == null
                  ? "timeout"
                  : o.tapToFrameMs.toFixed(0)
            }`,
        )
        .join(" ");
      console.log(`run ${i}/${RUNS} ${build.label}: ${line}`);
    }
  }
  return runs;
}

async function main() {
  for (const b of BUILDS) {
    if (!fs.existsSync(path.join(b.dist, "index.html"))) {
      throw new Error(`No build at ${b.dist}; run npm run build:e2e first`);
    }
  }
  fs.mkdirSync(OUT, { recursive: true });
  const server = await serve();
  const browser = await chromium.launch({
    // Full Chromium (new headless): the headless shell reports no longtasks.
    channel: process.env.MENU_AUDIT_CHANNEL || "chromium",
    args: ["--enable-unsafe-swiftshader", "--enable-precise-memory-info"],
  });
  let runs;
  try {
    runs = await runAll(server, browser);
  } finally {
    await browser.close();
    server.close();
  }
  const summaries = Object.fromEntries(
    BUILDS.map((b) => [
      b.label,
      summarise(runs.filter((r) => r.build === b.label)),
    ]),
  );
  const parts = [
    `### Menu open times — cpu x${CPU}, dpr ${DPR}, ${RUNS} run(s) per build`,
    "",
    ...BUILDS.map((b) => summaryTable(b.label, summaries[b.label])),
    ...BUILDS.map((b) => worstFrameSection(b.label, summaries[b.label])),
  ].filter(Boolean);
  const opens = runs.flatMap((r) => r.opens);
  const unsupported = opens
    .filter((o) => o.unsupported)
    .map((o) => `${o.menu}:${o.phase}`);
  if (unsupported.length) {
    parts.push(
      [
        "#### Not in this build",
        "",
        `Skipped (this build does not have the screen): ${[...new Set(unsupported)].join(", ")}.`,
        "",
      ].join("\n"),
    );
  }
  const taskNote = constantTaskNote(opens);
  if (taskNote) parts.push(taskNote);
  const profiles = profileSection(opens);
  if (profiles) parts.push(profiles);
  const screensFor = (label) =>
    runs.find((x) => x.build === label && x.reportScreens)?.reportScreens ?? [];
  const headScreens = screensFor("head");
  const baseScreens = screensFor("base");
  const reportComparable =
    headScreens.length > 0 && headScreens.join("|") === baseScreens.join("|");
  const boardName = (id) => MENUS[id].tab ?? "overview";
  let regressions = [];
  if (summaries.base) {
    if (!reportComparable && MENU_IDS.some(isReport)) {
      parts.push(
        [
          "#### Report boards not compared",
          "",
          `The base build's report has a different set of boards (base: ${baseScreens.map(boardName).join(", ") || "none"}; head: ${headScreens.map(boardName).join(", ") || "none"}), so the report rows are measured but excluded from the gate.`,
          "",
        ].join("\n"),
      );
    }
    const c = compare(summaries.head, summaries.base, { reportComparable });
    parts.push(c.md);
    regressions = c.regressions;
  }
  const md = parts.join("\n");
  const settings = { cpu: CPU, dpr: DPR, runs: RUNS, menus: MENU_IDS };
  fs.writeFileSync(
    path.join(OUT, "menu-audit.json"),
    JSON.stringify({ settings, summaries, regressions, raw: runs }, null, 2),
  );
  fs.writeFileSync(path.join(OUT, "menu-audit.md"), md);
  console.log(`\n${md}`);
  if (GATE && regressions.length) {
    console.error(`\nMenu performance regressed:\n${regressions.join("\n")}`);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  // On CI the job log is long: annotate the failure so it is visible on the run
  // page, and keep the probe message (not the stack) in the annotation.
  if (process.env.GITHUB_ACTIONS) {
    for (const line of String(err?.message ?? err)
      .split("\n")
      .slice(0, 5)) {
      console.log(`::error title=menu audit::${line}`);
    }
  }
  process.exit(1);
});
