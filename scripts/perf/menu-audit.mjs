#!/usr/bin/env node
/**
 * Town menu open-time audit. Serves an E2E build, drives Chromium and times
 * each Town menu from the real canvas tap to the first frame that draws it.
 *
 *   npm run build:e2e
 *   npm run perf:menus                       # 5 runs, cpu x4
 *   node scripts/perf/menu-audit.mjs --dist dist --baseline-dist dist-base --gate
 *
 * Menus: endless (Haunted Well), wavePlanner (Plague Clinic), trader (Market
 * Stall), blacksmith (Moon Brazier), spellSort (Daylit Beacon). Each run is a
 * fresh browser context, so the first open of a menu is "cold" (lazy chunk,
 * first-time work) and the second is "warm". With --baseline-dist the two builds run interleaved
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
 *   --menus a,b            subset of endless,wavePlanner,trader,blacksmith,spellSort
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

const BUILDS = [
  { label: "head", dist: path.resolve(root, args.dist ?? "dist") },
  ...(args["baseline-dist"]
    ? [{ label: "base", dist: path.resolve(root, args["baseline-dist"]) }]
    : []),
];

/** Building tap target → ids that prove the menu is open, and its close button. */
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
};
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

async function measureOpen(page, menuId, { cdp, profileName, origin } = {}) {
  const menu = MENUS[menuId];
  const pt = await stableTarget(page, menu.building);
  await page.evaluate((ready) => window.__menuProbe.arm(ready), menu.ready);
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
  // Close and let Town settle before the next open.
  const close = (await tapTargets(page))[menu.close];
  if (close) {
    await tapGame(page, close);
    await page.waitForFunction(
      (id) =>
        !(id in (window.__DEFENSEGAME_E2E__?.api?.getUiTapTargets?.() ?? {})),
      menu.close,
      { timeout: 20_000, polling: 50 },
    );
    await sleep(300);
  } else {
    // A base build from before this menu grew its close target (the PR that
    // adds the menu runs against the old build): there is no button to tap, so
    // reload Town rather than leave the modal blocking the next open.
    await page.reload({ waitUntil: "load" });
    await bootTown(page, origin);
    await sleep(300);
  }
  return profileTop ? { ...result, profileName, profileTop } : result;
}

async function bootTown(page, origin) {
  await page.goto(`${origin}/?e2e=1`, { waitUntil: "load" });
  await page.waitForFunction(
    () =>
      window.__DEFENSEGAME_E2E__?.ready === true &&
      window.__DEFENSEGAME_E2E__.scene === "Town",
    null,
    { timeout: 90_000, polling: 50 },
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

async function oneRun(browser, origin, build, run) {
  const context = await browser.newContext({
    viewport: { width: 540, height: 1200 },
    deviceScaleFactor: DPR,
    hasTouch: true,
  });
  const page = await context.newPage();
  await page.addInitScript({ path: PROBE });
  const cdp = await context.newCDPSession(page);
  if (CPU > 1) await cdp.send("Emulation.setCPUThrottlingRate", { rate: CPU });
  await bootTown(page, origin);
  const opens = EARLY
    ? await earlyOpens(page, { cdp, build, run, origin })
    : [];
  await page.waitForFunction(
    () => window.__DEFENSEGAME_E2E__?.assetsLoaded === true,
    null,
    { timeout: 120_000, polling: 100 },
  );
  await sleep(500);
  for (const phase of ["cold", "warm"]) {
    for (const menuId of MENU_IDS) {
      const profileName =
        CPU_PROFILE && run === 1
          ? `${build.label}-${menuId}-${phase}`
          : undefined;
      const r = await measureOpen(page, menuId, { cdp, profileName, origin });
      opens.push({ menu: menuId, phase, ...r });
    }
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
 * column reads as a mystery number, or worse as our code; the profiles show it
 * is native canvas → texture work, so say that under the table people read.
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
    "The profiled opens identify it as native canvas → texture work, not our JavaScript:",
    `V8's \`(program)\` bucket plus \`texImage2D\` are ${Math.round(nativeShare)} % of the sampled time,`,
    "and no app function gets past a few milliseconds. That is the panel's labels being",
    `rasterised and uploaded at DPR ${DPR} (SwiftShader here): fewer labels lower the new-Text`,
    "and upload counters, not this number. The per-open breakdown follows below.",
    "",
  ].join("\n");
}

const grew = (head, base, frac, floor) =>
  head != null &&
  base != null &&
  head > base * (1 + frac) &&
  head - base >= floor;

/** Head vs base per menu:phase; `regressions` lists what breaks the gate. */
function compare(head, base) {
  const rows = [];
  const regressions = [];
  for (const [k, h] of Object.entries(head)) {
    const b = base[k];
    if (!b) continue;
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
            `${o.menu}:${o.phase}=${o.tapToFrameMs == null ? "timeout" : o.tapToFrameMs.toFixed(0)}`,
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
    `### Town menu open times — cpu x${CPU}, dpr ${DPR}, ${RUNS} run(s) per build`,
    "",
    ...BUILDS.map((b) => summaryTable(b.label, summaries[b.label])),
    ...BUILDS.map((b) => worstFrameSection(b.label, summaries[b.label])),
  ].filter(Boolean);
  const opens = runs.flatMap((r) => r.opens);
  const taskNote = constantTaskNote(opens);
  if (taskNote) parts.push(taskNote);
  const profiles = profileSection(opens);
  if (profiles) parts.push(profiles);
  let regressions = [];
  if (summaries.base) {
    const c = compare(summaries.head, summaries.base);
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
  process.exit(1);
});
