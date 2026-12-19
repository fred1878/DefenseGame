#!/usr/bin/env node
/**
 * Load-time audit (measure-only). Serves a built `dist/` (production or E2E)
 * through a static server that shapes bandwidth **for every client of the
 * origin**, and drives headless Chromium.
 *
 *   npm run build:app                # production dist
 *   node scripts/perf/load-audit.mjs --scenario cold --profile fast3g
 *
 *   VITE_E2E=true VITE_BUILD_ID=e2e-local VITE_BASE=/ npx vite build --outDir dist-e2e
 *   node scripts/perf/load-audit.mjs --scenario night --dist dist-e2e
 *
 *   node scripts/perf/load-audit.mjs --scenario cold --origin https://fred1878.github.io/DefenseGame
 *   (no Chromium here? run it on a runner: Actions → "Perf live origin")
 *
 * `--origin <url>` measures a deployed build instead of `dist/`: no static
 * server, no shaped link (shaping lives in the server, so a remote origin is
 * measured on its real network), and the byte/request tables come from the
 * page's Resource Timing. The `cold` and `boot` scenarios work; `night` needs
 * an E2E build's hooks and stays local.
 *
 * Scenarios
 *   cold   Navigation → `defensegame:town-handoff` on a shaped link. Reports the boot mark
 *          breakdown, bytes the origin served, and a repeat (warm) visit.
 *   night  Town → Defense first frame in an E2E build: wall time, long tasks
 *          and (with --cpuprofile) a per-function CPU profile of the handoff.
 *
 * Bandwidth is shaped on the server (shared token bucket) rather than through
 * CDP Network emulation, which only covers the page's own requests — a
 * workbox install fetch from the service worker would otherwise be unshaped.
 */
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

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

const SCENARIO = args.scenario ?? "cold";
const DIST = path.resolve(root, args.dist ?? "dist");
const PORT = Number(args.port ?? 47321);
const RUNS = Number(args.runs ?? 3);
const CPU = Number(args.cpu ?? 4);
const PROFILE = args.profile ?? "fast3g";
const SW_MODES =
  args.sw === "on" ? [true] : args.sw === "both" ? [true, false] : [false];
const OUT = path.resolve(
  root,
  args.out ?? `docs/perf-results/${new Date().toISOString().slice(0, 10)}-load`,
);
const CPU_PROFILE = args.cpuprofile === "1";
// `--cpuprofile all` profiles every run: the A/B in perf-boot-ab.yml needs a
// per-run `_processTexture` sample, not one lucky boot.
const CPU_PROFILE_ALL = args.cpuprofile === "all";
const LABEL = args.label ?? "";
const OUT_SUFFIX = LABEL ? `-${LABEL}` : "";
// A remote origin (GitHub Pages) is measured as it is: nothing is served or
// shaped locally, so `--profile` cannot apply to it. The trailing slash is
// stripped because every navigation appends one (`${ORIGIN}/`).
const REMOTE_ORIGIN = args.origin
  ? String(args.origin).replace(/\/+$/, "")
  : null;
const ORIGIN = REMOTE_ORIGIN ?? `http://127.0.0.1:${PORT}`;

const PROFILES = {
  "4g": { bytesPerSec: 1_250_000, rttMs: 60 },
  fast3g: { bytesPerSec: 200_000, rttMs: 150 },
  slow3g: { bytesPerSec: 50_000, rttMs: 400 },
  // The live Pages link as the `--origin` runs measured it
  // (docs/PERF_LOAD_AUDIT.md): 6-16 ms per request on a warm connection and
  // 2.2 MB to Town in ~0.6 s. 4g charges 60 ms per request, 4-10x the live
  // cost, so an A/B on 4g overstates what a lower request count is worth. This
  // profile is still an upper bound: the local server is HTTP/1.1 with 6
  // connections, not HTTP/2.
  pages: { bytesPerSec: 3_500_000, rttMs: 12 },
};

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".mp3": "audio/mpeg",
  ".ttf": "font/ttf",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ------------------------------------------------------------------ server */

const CHUNK = 16 * 1024;
const TEXT_EXTENSIONS = new Set([
  ".html",
  ".js",
  ".mjs",
  ".css",
  ".json",
  ".webmanifest",
  ".svg",
  ".txt",
]);
const KIND_BY_EXTENSION = {
  js: "js",
  png: "image",
  jpg: "image",
  webp: "image",
  ttf: "font",
  woff: "font",
  woff2: "font",
  mp3: "audio",
  html: "html",
  webmanifest: "manifest",
};

/** Decoded request path with the index fallback, or null when it is malformed. */
function requestPath(url) {
  let decoded;
  try {
    decoded = decodeURIComponent((url ?? "/").split("?")[0] ?? "/");
  } catch {
    return null;
  }
  return decoded.endsWith("/") ? `${decoded}index.html` : decoded;
}

function servableFile(distDir, file) {
  return (
    file.startsWith(distDir) &&
    fs.existsSync(file) &&
    !fs.statSync(file).isDirectory()
  );
}

/** GitHub Pages sends gzip for text and `max-age=600`; version.json is live. */
function responseBody(file, urlPath, acceptEncoding) {
  const raw = fs.readFileSync(file);
  const ext = path.extname(file);
  const gzip = TEXT_EXTENSIONS.has(ext) && /gzip/.test(acceptEncoding ?? "");
  const data = gzip ? zlib.gzipSync(raw) : raw;
  return {
    raw,
    data,
    headers: {
      "content-type": MIME[ext] ?? "application/octet-stream",
      "content-length": data.length,
      "cache-control": urlPath.endsWith("version.json")
        ? "no-store"
        : "public, max-age=600",
      ...(gzip ? { "content-encoding": "gzip" } : {}),
    },
  };
}

/** Coarse transfer kind for the byte tables. */
function kindOf(urlPath) {
  if (urlPath.startsWith("/data/")) return "json";
  const ext = path.extname(urlPath).replace(".", "");
  return KIND_BY_EXTENSION[ext] ?? (ext || "other");
}

function createStaticServer(distDir) {
  /** Every request the origin served, in wall-clock ms. */
  const log = [];
  let rate = Infinity; // bytes/sec, aggregate across all connections
  let rttMs = 0;
  let nextSlot = 0; // ms timestamp the next body byte may go out
  let tag = "idle";

  async function pace(bytes) {
    if (!Number.isFinite(rate)) return;
    const now = performance.now();
    const startAt = Math.max(nextSlot, now);
    nextSlot = startAt + (bytes / rate) * 1000;
    const wait = startAt - now;
    if (wait > 0.5) await sleep(wait);
  }

  const server = http.createServer((req, res) => {
    void handleRequest(req, res);
  });

  async function handleRequest(req, res) {
    const startedAt = Date.now();
    const urlPath = requestPath(req.url);
    if (!urlPath) {
      res.writeHead(400).end("bad path");
      return;
    }
    const file = path.resolve(distDir, `.${urlPath}`);
    const entry = {
      tag,
      path: urlPath,
      at: startedAt,
      bytes: 0,
      status: 0,
      durationMs: 0,
      // Workbox precache fetches come from the service worker: no Referer.
      fromWorker: !req.headers.referer,
    };
    log.push(entry);
    if (!servableFile(distDir, file)) {
      entry.status = 404;
      res.writeHead(404).end("not found");
      return;
    }
    const body = responseBody(file, urlPath, req.headers["accept-encoding"]);
    entry.bytes = body.data.length;
    entry.rawBytes = body.raw.length;
    if (rttMs > 0) await sleep(rttMs / 2);
    entry.status = 200;
    res.writeHead(200, body.headers);
    await writeBody(res, body.data);
    if (rttMs > 0) await sleep(rttMs / 2);
    res.end();
    entry.durationMs = Date.now() - startedAt;
  }

  async function writeBody(res, data) {
    for (let off = 0; off < data.length; off += CHUNK) {
      const chunk = data.subarray(off, off + CHUNK);
      await pace(chunk.length);
      if (!res.write(chunk)) await new Promise((r) => res.once("drain", r));
    }
  }

  return {
    listen: () =>
      new Promise((r) => server.listen(PORT, "127.0.0.1", () => r(undefined))),
    close: () => new Promise((r) => server.close(() => r(undefined))),
    setLink({ bytesPerSec, rttMs: rtt }) {
      rate = bytesPerSec;
      rttMs = rtt;
      nextSlot = performance.now();
    },
    setTag(next) {
      tag = next;
    },
    entries(sinceTag) {
      return log.filter((e) => e.tag === sinceTag);
    },
    totals(sinceTag, until) {
      const rows = log.filter(
        (e) => e.tag === sinceTag && (until === undefined || e.at < until),
      );
      const acc = {
        requests: rows.length,
        bytes: 0,
        pageBytes: 0,
        workerRequests: 0,
        workerBytes: 0,
        byKind: {},
      };
      for (const r of rows) {
        const kind = kindOf(r.path);
        if (!acc.byKind[kind]) acc.byKind[kind] = { requests: 0, bytes: 0 };
        const bucket = acc.byKind[kind];
        bucket.requests++;
        bucket.bytes += r.bytes;
        acc.bytes += r.bytes;
        if (r.fromWorker) {
          acc.workerBytes += r.bytes;
          acc.workerRequests++;
        } else {
          acc.pageBytes += r.bytes;
        }
      }
      return acc;
    },
  };
}

/* ------------------------------------------------------------------- page */

const INIT = () => {
  performance.setResourceTimingBufferSize(4000);
  window.__LONG_TASKS__ = [];
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries())
        window.__LONG_TASKS__.push({ start: e.startTime, dur: e.duration });
    }).observe({ type: "longtask", buffered: true });
  } catch {
    /* no longtask support */
  }
};

const DISABLE_SW = () => {
  const sw = navigator.serviceWorker;
  if (!sw) return;
  Object.defineProperty(sw, "register", {
    value: () => Promise.reject(new Error("sw disabled by load-audit")),
    configurable: true,
  });
};

async function collect(page) {
  return page.evaluate(() => {
    const marks = {};
    for (const m of performance.getEntriesByType("mark"))
      marks[m.name] = Number(m.startTime.toFixed(1));
    const measures = {};
    for (const m of performance.getEntriesByType("measure"))
      measures[m.name] = Number(m.duration.toFixed(1));
    const paints = {};
    for (const p of performance.getEntriesByType("paint"))
      paints[p.name] = Number(p.startTime.toFixed(1));
    const nav = performance.getEntriesByType("navigation")[0];
    const resources = performance.getEntriesByType("resource").map((r) => ({
      url: r.name.replace(location.origin, ""),
      type: r.initiatorType,
      start: Number(r.startTime.toFixed(1)),
      dur: Number(r.duration.toFixed(1)),
      transfer: r.transferSize,
      encoded: r.encodedBodySize,
      // Per-request cost. A cross-origin origin without Timing-Allow-Origin
      // reports 0 for these; the Pages assets are same-origin, so they land.
      requestStart: Number(r.requestStart.toFixed(1)),
      responseStart: Number(r.responseStart.toFixed(1)),
      responseEnd: Number(r.responseEnd.toFixed(1)),
      connectStart: Number(r.connectStart.toFixed(1)),
      connectEnd: Number(r.connectEnd.toFixed(1)),
      secure: Number(r.secureConnectionStart.toFixed(1)),
      protocol: r.nextHopProtocol,
    }));
    return {
      now: Number(performance.now().toFixed(1)),
      marks,
      measures,
      paints,
      nav: nav
        ? {
            ttfb: Number(nav.responseStart.toFixed(1)),
            dcl: Number(nav.domContentLoadedEventEnd.toFixed(1)),
            load: Number(nav.loadEventEnd.toFixed(1)),
            // The document's own connection: subresources usually reuse it.
            connectMs: Number((nav.connectEnd - nav.connectStart).toFixed(1)),
            tlsMs:
              nav.secureConnectionStart > 0
                ? Number(
                    (nav.connectEnd - nav.secureConnectionStart).toFixed(1),
                  )
                : null,
          }
        : null,
      resources,
      longTasks: window.__LONG_TASKS__ ?? [],
      hasController: !!navigator.serviceWorker?.controller,
    };
  });
}

async function swState(page) {
  return page.evaluate(async () => {
    if (!navigator.serviceWorker) return null;
    const regs = await navigator.serviceWorker.getRegistrations();
    const keys = "caches" in window ? await caches.keys() : [];
    let precached = 0;
    for (const key of keys) {
      const cache = await caches.open(key);
      precached += (await cache.keys()).length;
    }
    return {
      registrations: regs.length,
      states: regs.map((r) => ({
        installing: r.installing?.state,
        waiting: r.waiting?.state,
        active: r.active?.state,
      })),
      cacheNames: keys,
      cachedEntries: precached,
      controller: !!navigator.serviceWorker.controller,
    };
  });
}

function median(values) {
  const v = values.filter((n) => Number.isFinite(n)).sort((a, b) => a - b);
  if (v.length === 0) return null;
  return v[Math.floor(v.length / 2)];
}

const round1 = (n) => (n === null ? null : Number(n.toFixed(1)));

function percentile(values, p) {
  const v = values.filter((n) => Number.isFinite(n)).sort((a, b) => a - b);
  if (v.length === 0) return null;
  return v[Math.min(v.length - 1, Math.floor(v.length * p))];
}

/**
 * Byte and request totals from the page's Resource Timing, for `--origin`.
 * `encodedBodySize` is what left the origin (gzip included); a service
 * worker's own fetches cannot be told apart from the page's here.
 */
function pageTotals(resources) {
  const acc = {
    requests: 0,
    bytes: 0,
    pageBytes: 0,
    workerRequests: 0,
    workerBytes: 0,
    byKind: {},
  };
  for (const r of resources) {
    const kind = kindOf(r.url.split(/[?#]/)[0]);
    const bytes = r.encoded || r.transfer || 0;
    if (!acc.byKind[kind]) acc.byKind[kind] = { requests: 0, bytes: 0 };
    acc.byKind[kind].requests++;
    acc.byKind[kind].bytes += bytes;
    acc.requests++;
    acc.bytes += bytes;
  }
  acc.pageBytes = acc.bytes;
  return acc;
}

/**
 * What one request costs on the measured origin: how long it waited before the
 * first byte, how long it took in total, and what the one-time connection
 * setup cost. This is the "per-request overhead" a remote link adds.
 */
function summariseOverhead(resources, nav) {
  const waits = resources
    .map((r) => r.responseStart - r.requestStart)
    .filter((n) => n > 0);
  // A reused connection reports no connect time; a Chromium may still put a
  // non-zero `connectStart` on it, so the setup is read from its duration.
  const setups = resources
    .filter((r) => r.connectEnd - r.connectStart > 0)
    .sort((a, b) => a.start - b.start);
  const first = setups[0];
  return {
    requests: resources.length,
    protocol: resources.find((r) => r.protocol)?.protocol ?? null,
    connectionsOpened: setups.length,
    // A page whose subresources all reuse the document's connection reports no
    // setup on any of them; the navigation entry has it.
    connectMs: first
      ? Number((first.connectEnd - first.connectStart).toFixed(1))
      : (nav?.connectMs ?? null),
    tlsMs:
      first && first.secure > 0
        ? Number((first.connectEnd - first.secure).toFixed(1))
        : (nav?.tlsMs ?? null),
    waitMedianMs: round1(median(waits)),
    waitP90Ms: round1(percentile(waits, 0.9)),
    totalMedianMs: round1(median(resources.map((r) => r.dur))),
  };
}

/* ---------------------------------------------------------------- scenario */

async function coldRun(browser, server, { useSw, profile, label }) {
  const link = PROFILES[profile] ?? PROFILES["4g"];
  server.setLink(link);
  server.setTag(label);

  const context = await browser.newContext({
    viewport: { width: 540, height: 1200 },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  await page.addInitScript(INIT);
  if (!useSw) await page.addInitScript(DISABLE_SW);
  const cdp = await context.newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: CPU });

  const pageStart = Date.now();
  const t0 = Date.now();
  await page.goto(`${ORIGIN}/`, { waitUntil: "commit" });
  await page.waitForFunction(
    () => performance.getEntriesByName("defensegame:town-handoff").length > 0,
    null,
    { timeout: 300_000, polling: 50 },
  );
  const handoffAt = Date.now();
  const atHandoff = await collect(page);

  // Let the background town prefetch (everything reachable from Town) finish,
  // capped: it is background work, but it decides how soon the first night can
  // start without a loading overlay.
  let prefetchDone = true;
  try {
    await page.waitForFunction(
      () =>
        performance.getEntriesByName("defensegame:town-prefetch").length > 0,
      null,
      { timeout: 120_000, polling: 100 },
    );
  } catch {
    prefetchDone = false;
  }
  const prefetchAt = Date.now();
  const afterPrefetch = await collect(page);
  const sw = await swState(page);

  const servedAtHandoff = REMOTE_ORIGIN
    ? pageTotals(atHandoff.resources)
    : server.totals(label, handoffAt);
  const servedAtPrefetch = REMOTE_ORIGIN
    ? pageTotals(afterPrefetch.resources)
    : server.totals(label, prefetchAt);

  const result = {
    label,
    profile,
    cpuThrottle: CPU,
    serviceWorker: useSw,
    navigationToHandoffMs: atHandoff.now,
    navigationToPrefetchDoneMs: prefetchDone ? afterPrefetch.now : null,
    serverWallMs: { handoff: handoffAt - t0, prefetch: prefetchAt - t0 },
    pwaMs: pageStart,
    paints: atHandoff.paints,
    nav: atHandoff.nav,
    boot: atHandoff.measures,
    marks: atHandoff.marks,
    longTasks: atHandoff.longTasks,
    longTaskTotalMs: Number(
      atHandoff.longTasks.reduce((s, t) => s + t.dur, 0).toFixed(1),
    ),
    // Per request on this origin: queue wait, total, one-time connect + TLS.
    requestOverhead: summariseOverhead(atHandoff.resources, atHandoff.nav),
    served: { atHandoff: servedAtHandoff, atPrefetch: servedAtPrefetch },
    requestsAtHandoff: atHandoff.resources.length,
    backgroundRequests:
      afterPrefetch.resources.length - atHandoff.resources.length,
    sw,
    // Cold-cache resources the page itself asked for, slowest first.
    slowest: atHandoff.resources
      .slice()
      .sort((a, b) => b.dur - a.dur)
      .slice(0, 12),
    // Biggest transfers before the Town handoff.
    largest: atHandoff.resources
      .slice()
      .sort((a, b) => b.transfer - a.transfer)
      .slice(0, 15)
      .map((r) => ({
        url: r.url,
        kb: Math.round(r.transfer / 1024),
        start: r.start,
        dur: r.dur,
      })),
  };

  // Repeat visit in the same context: SW active (if enabled), HTTP cache warm.
  if (useSw === false || sw?.cachedEntries > 0) {
    server.setTag(`${label}-again`);
    await page.reload({ waitUntil: "commit" });
    await page.waitForFunction(
      () => performance.getEntriesByName("defensegame:town-handoff").length > 0,
      null,
      { timeout: 300_000, polling: 50 },
    );
    const again = await collect(page);
    result.repeatVisit = {
      navigationToHandoffMs: again.now,
      boot: again.measures,
      served: REMOTE_ORIGIN
        ? pageTotals(again.resources)
        : server.totals(`${label}-again`),
      longTaskTotalMs: Number(
        again.longTasks.reduce((s, t) => s + t.dur, 0).toFixed(1),
      ),
    };
  }

  await context.close();
  return result;
}

async function bootRun(browser, server, { label, doProfile, link }) {
  server.setLink(link);
  server.setTag(label);
  const context = await browser.newContext({
    viewport: { width: 540, height: 1200 },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  await page.addInitScript(INIT);
  await page.addInitScript(DISABLE_SW);
  // A boot that never reaches Town otherwise looks like a 5-minute hang; keep
  // the page's own errors so the failure says what actually broke.
  const pageErrors = [];
  page.on("pageerror", (e) => pageErrors.push(String(e.message)));
  page.on("console", (m) => {
    if (m.type() === "error") pageErrors.push(`console: ${m.text()}`);
  });
  const cdp = await context.newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: CPU });
  await page.goto(`${ORIGIN}/`, { waitUntil: "commit" });
  if (doProfile) {
    await cdp.send("Profiler.enable");
    await cdp.send("Profiler.setSamplingInterval", { interval: 200 });
    await cdp.send("Profiler.start");
  }
  try {
    await page.waitForFunction(
      () => performance.getEntriesByName("defensegame:town-handoff").length > 0,
      null,
      { timeout: 300_000, polling: 50 },
    );
  } catch {
    const errors = pageErrors.slice(-5);
    throw new Error(
      `${label}: no town handoff at ${page.url()} (${errors.length ? errors.join(" | ") : "no page errors"})`,
    );
  }
  let profile = null;
  let textureMs = null;
  if (doProfile) {
    const { profile: p } = await cdp.send("Profiler.stop");
    profile = summarizeProfile(p);
    // Sheet decode/upload is the cost the atlas repack targets.
    textureMs =
      profile.top.find((t) => t.name.startsWith("_processTexture"))?.ms ?? 0;
  }
  const data = await collect(page);
  await context.close();
  return {
    label,
    navigationToHandoffMs: data.now,
    textureMs,
    boot: data.measures,
    longTasks: data.longTasks,
    longTaskTotalMs: Number(
      data.longTasks.reduce((s, t) => s + t.dur, 0).toFixed(1),
    ),
    largest: data.resources
      .slice()
      .sort((a, b) => b.transfer - a.transfer)
      .slice(0, 20)
      .map((r) => ({
        url: r.url,
        kb: Math.round(r.transfer / 1024),
        start: r.start,
        dur: r.dur,
      })),
    served: REMOTE_ORIGIN ? pageTotals(data.resources) : server.totals(label),
    requestOverhead: summariseOverhead(data.resources, data.nav),
    profile,
  };
}

async function nightRun(browser, server, { warm, label, labelProfile }) {
  server.setLink({ bytesPerSec: Infinity, rttMs: 0 });
  server.setTag(label);
  const context = await browser.newContext({
    viewport: { width: 540, height: 1200 },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  await page.addInitScript(INIT);
  const cdp = await context.newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: CPU });

  const bootStart = Date.now();
  await page.goto(`${ORIGIN}/`, { waitUntil: "commit" });
  await page.waitForFunction(
    () => window.__DEFENSEGAME_E2E__?.scene === "Town",
    null,
    { timeout: 300_000, polling: 50 },
  );
  await page.waitForFunction(
    () => window.__DEFENSEGAME_E2E__?.assetsLoaded === true,
    null,
    { timeout: 300_000, polling: 100 },
  );
  const townReadyMs = Date.now() - bootStart;

  if (labelProfile) {
    await cdp.send("Profiler.enable");
    await cdp.send("Profiler.setSamplingInterval", { interval: 200 });
    await cdp.send("Profiler.start");
  }
  const startAt = Date.now();
  // Poll inside the page (rAF granularity) so the handoff has a phase breakdown
  // instead of one wall-clock number.
  const marks = await page.evaluate(async () => {
    const g = window.__DEFENSEGAME_GAME__;
    const t0 = performance.now();
    const out = {};
    window.__DEFENSEGAME_E2E__.api.startNight();
    for (let i = 0; i < 4000; i++) {
      const d = g.scene.getScene("Defense");
      if (d && out.sceneAdded === undefined)
        out.sceneAdded = performance.now() - t0;
      if (d?.scene?.isActive?.() && out.sceneActive === undefined)
        out.sceneActive = performance.now() - t0;
      if ((d?.run?.enemies?.length ?? 0) > 0 && out.firstEnemy === undefined)
        out.firstEnemy = performance.now() - t0;
      if (
        window.__DEFENSEGAME_E2E__?.scene === "Defense" &&
        window.__DEFENSEGAME_E2E__?.ready &&
        out.ready === undefined
      ) {
        out.ready = performance.now() - t0;
        break;
      }
      await new Promise((r) => requestAnimationFrame(r));
    }
    out.windowStart = Number(t0.toFixed(1));
    out.windowEnd = Number(performance.now().toFixed(1));
    out.longTasks = window.__LONG_TASKS__.filter((t) => t.start >= t0);
    return out;
  });
  const defenseAt = Date.now();
  const windowStart = marks.windowStart;
  const windowEnd = marks.windowEnd;

  let profile = null;
  if (labelProfile) {
    const { profile: p } = await cdp.send("Profiler.stop");
    profile = summarizeProfile(p);
  }
  const pageAfter = await page.evaluate(
    () => performance.getEntriesByType("resource").length,
  );
  await context.close();
  const round = (n) => (n === undefined ? undefined : Number(n.toFixed(1)));
  return {
    label,
    warm: !!warm,
    cpuThrottle: CPU,
    bootToTownMs: townReadyMs,
    nightStartMs: defenseAt - startAt,
    pageNightStartMs: Number((windowEnd - windowStart).toFixed(1)),
    phases: {
      sceneAdded: round(marks.sceneAdded),
      sceneActive: round(marks.sceneActive),
      firstEnemy: round(marks.firstEnemy),
      ready: round(marks.ready),
    },
    rows: server.entries(label).map((e) => ({
      path: e.path,
      bytes: e.bytes,
      durationMs: e.durationMs,
    })),
    longTasks: marks.longTasks,
    resourcesAtReady: pageAfter,
    profile,
  };
}

/**
 * Self time per function from a CDP CPU profile. The profile runs exactly
 * around the handoff, so no windowing is needed (CDP timestamps are on their
 * own epoch and do not line up with `performance.now()`).
 */
function summarizeProfile(profile) {
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  const self = new Map();
  const samples = profile.samples;
  const deltas = profile.timeDeltas;
  for (let i = 0; i < samples.length; i++) {
    const node = byId.get(samples[i]);
    if (!node) continue;
    const cf = node.callFrame;
    const name = cf.functionName || "(anonymous)";
    const where = cf.url
      ? `${cf.url.replace(/^.*\/(assets|node_modules)\//, "$1/")}:${cf.lineNumber + 1}`
      : "";
    const key = `${name} ${where}`.trim();
    self.set(key, (self.get(key) ?? 0) + deltas[i] / 1000);
  }
  const total = [...self.values()].reduce((a, b) => a + b, 0);
  return {
    durationMs: Number(
      ((profile.endTime - profile.startTime) / 1000).toFixed(1),
    ),
    sampledMs: Number(total.toFixed(1)),
    top: [...self.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 25)
      .map(([name, ms]) => ({ name, ms: Number(ms.toFixed(1)) })),
  };
}

/* ------------------------------------------------------------------- main */

function printColdTable(rows) {
  const header = [
    "sw",
    "run",
    "handoff ms",
    "prefetch ms",
    "wait ms",
    "boot-assets",
    "boot-data",
    "fresh-check",
    "gamemain",
    "served KB",
    "longtask ms",
  ];
  const lines = [header.join("\t")];
  for (const r of rows)
    lines.push(
      [
        r.serviceWorker ? "on" : "off",
        r.label,
        r.navigationToHandoffMs,
        r.navigationToPrefetchDoneMs ?? "n/a",
        r.requestOverhead?.waitMedianMs ?? "-",
        r.boot["defensegame:boot-assets"] ?? "-",
        r.boot["defensegame:boot-data"] ?? "-",
        r.boot["defensegame:ensure-fresh-build"] ?? "-",
        r.boot["defensegame:gamemain-import"] ?? "-",
        Math.round(r.served.atHandoff.bytes / 1024),
        r.longTaskTotalMs,
      ].join("\t"),
    );
  process.stdout.write(`\n${lines.join("\n")}\n`);
}

function coldSummary(rows, useSw) {
  const subset = rows.filter((r) => r.serviceWorker === useSw);
  const pick = (key) => median(subset.map((r) => r.boot[key]));
  return {
    runs: subset.length,
    handoffMs: median(subset.map((r) => r.navigationToHandoffMs)),
    prefetchMs: median(
      subset.map((r) => r.navigationToPrefetchDoneMs).filter((n) => n !== null),
    ),
    bootMs: {
      assets: pick("defensegame:boot-assets"),
      data: pick("defensegame:boot-data"),
      freshCheck: pick("defensegame:ensure-fresh-build"),
      gamemainImport: pick("defensegame:gamemain-import"),
      phaserImport: pick("defensegame:phaser-import"),
      phaserGameInit: pick("defensegame:phaser-game-init"),
    },
    servedKBAtHandoff: median(
      subset.map((r) => Math.round(r.served.atHandoff.bytes / 1024)),
    ),
    servedKBAtPrefetch: median(
      subset.map((r) => Math.round(r.served.atPrefetch.bytes / 1024)),
    ),
    requestsAtHandoff: median(subset.map((r) => r.served.atHandoff.requests)),
    requestWaitMs: median(subset.map((r) => r.requestOverhead?.waitMedianMs)),
    connectMs: median(subset.map((r) => r.requestOverhead?.connectMs)),
    longTaskMs: median(subset.map((r) => r.longTaskTotalMs)),
    repeatVisitMs: median(
      subset.map((r) => r.repeatVisit?.navigationToHandoffMs),
    ),
    swPrecachedEntries: median(subset.map((r) => r.sw?.cachedEntries ?? 0)),
  };
}

async function writeCold(server, browser) {
  const rows = [];
  for (let i = 0; i < RUNS; i++) {
    for (const useSw of SW_MODES) {
      const label = `cold-${useSw ? "sw" : "nosw"}-${i}`;
      rows.push(
        await coldRun(browser, server, { useSw, profile: PROFILE, label }),
      );
    }
  }
  printColdTable(rows);
  const summary = Object.fromEntries(
    SW_MODES.map((useSw) => [useSw ? "sw" : "nosw", coldSummary(rows, useSw)]),
  );
  const out = {
    scenario: "cold",
    ...(REMOTE_ORIGIN
      ? { origin: ORIGIN }
      : { dist: path.relative(root, DIST) }),
    profile: REMOTE_ORIGIN ? "real network" : PROFILE,
    cpuThrottle: CPU,
    link: PROFILES[PROFILE],
    summary,
    runs: rows,
  };
  const file = path.join(
    OUT,
    `cold-${REMOTE_ORIGIN ? "origin" : PROFILE}-cpu${CPU}.json`,
  );
  fs.writeFileSync(file, JSON.stringify(out, null, 2));
  process.stdout.write(
    `\nsummary: ${JSON.stringify(summary, null, 2)}\n-> ${file}\n`,
  );
}

function bootSummary(rows) {
  const pick = (key) => median(rows.map((r) => r.boot[key]));
  return {
    profile: PROFILE,
    cpuThrottle: CPU,
    runs: rows.length,
    handoffMs: median(rows.map((r) => r.navigationToHandoffMs)),
    textureMs: median(
      rows.map((r) => r.textureMs).filter((n) => Number.isFinite(n)),
    ),
    bootMs: {
      assets: pick("defensegame:boot-assets"),
      data: pick("defensegame:boot-data"),
      freshCheck: pick("defensegame:ensure-fresh-build"),
      gamemainImport: pick("defensegame:gamemain-import"),
    },
    longTaskMs: median(rows.map((r) => r.longTaskTotalMs)),
    served: rows[0].served,
  };
}

async function writeBoot(server, browser) {
  const rows = [];
  const link = PROFILES[PROFILE] ?? PROFILES["4g"];
  for (let i = 0; i < RUNS; i++)
    rows.push(
      await bootRun(browser, server, {
        label: `boot-${i}`,
        doProfile: CPU_PROFILE_ALL || (CPU_PROFILE && i === 0),
        link,
      }),
    );
  const summary = bootSummary(rows);
  process.stdout.write(
    `\nboot (ms): ${JSON.stringify(summary)}\n` +
      rows
        .map(
          (r) =>
            `${r.label}: handoff ${r.navigationToHandoffMs} ms, _processTexture ${r.textureMs ?? "-"} ms, longtasks ${r.longTaskTotalMs} ms\n`,
        )
        .join(""),
  );
  // With many profiled runs the per-function tables are noise; print the first.
  for (const r of rows.filter((r) => r.profile).slice(0, 1))
    process.stdout.write(
      `profile self ms (${r.profile.durationMs} ms):\n${r.profile.top
        .map((t) => `  ${t.ms.toFixed(1)}\t${t.name}`)
        .join("\n")}\n`,
    );
  const file = path.join(OUT, `boot-${PROFILE}-cpu${CPU}${OUT_SUFFIX}.json`);
  fs.writeFileSync(file, JSON.stringify({ summary, rows }, null, 2));
  process.stdout.write(`-> ${file}\n`);
}

function nightSummary(rows) {
  const phase = (key) => median(rows.map((r) => r.phases[key]));
  return {
    cpuThrottle: CPU,
    nightStartMs: median(rows.map((r) => r.nightStartMs)),
    pageNightStartMs: median(rows.map((r) => r.pageNightStartMs)),
    phasesMs: {
      sceneAdded: phase("sceneAdded"),
      sceneActive: phase("sceneActive"),
      firstEnemy: phase("firstEnemy"),
      ready: phase("ready"),
    },
    longTasks: rows.map((r) => r.longTasks.length),
    longTaskMs: rows.map((r) =>
      Number(r.longTasks.reduce((s, t) => s + t.dur, 0).toFixed(1)),
    ),
    bootToTownMs: median(rows.map((r) => r.bootToTownMs)),
  };
}

function printNightRows(rows) {
  return rows
    .map(
      (r) =>
        `${r.label}: night ${r.nightStartMs} ms, page ${r.pageNightStartMs} ms, phases ${JSON.stringify(r.phases)}, longtasks ${r.longTasks.length} (${(r.longTasks.reduce((s, t) => s + t.dur, 0) || 0).toFixed(0)} ms)\n` +
        (r.profile
          ? `  profile self ms (${r.profile.durationMs} ms):\n${r.profile.top
              .map((t) => `    ${t.ms.toFixed(1)}\t${t.name}`)
              .join("\n")}\n`
          : ""),
    )
    .join("");
}

/**
 * No local server for `--origin`: the page's own Resource Timing is the only
 * record of what was fetched, so `totals()` is filled from the page instead.
 */
function remoteStats() {
  return {
    remote: true,
    listen: async () => {},
    close: async () => {},
    setLink: () => {},
    setTag: () => {},
    entries: () => [],
    totals: () => null,
  };
}

/**
 * A production build defaults to the Pages base `/DefenseGame/`, which the
 * harness (serving DIST at the origin root) cannot resolve: every asset 404s and
 * the run hangs until the handoff timeout. Fail in a second instead.
 */
function assertRootBase(distDir) {
  const html = fs.readFileSync(path.join(distDir, "index.html"), "utf8");
  const absolute = [...html.matchAll(/(?:src|href)="([^"]+)"/g)]
    .map((m) => m[1])
    .filter((u) => u.startsWith("/") && !u.startsWith("//"));
  const missing = absolute.find(
    (u) => !servableFile(distDir, path.resolve(distDir, `.${requestPath(u)}`)),
  );
  if (missing)
    throw new Error(
      `${distDir}/index.html references ${missing}, which is not in the build — build with VITE_BASE=/ ` +
        `(a production build defaults to /DefenseGame/, and this harness serves the origin root)`,
    );
}

async function main() {
  if (REMOTE_ORIGIN && SCENARIO === "night")
    throw new Error(
      "--origin measures a deployed build, which has no E2E hooks: run night against --dist dist-e2e",
    );
  fs.mkdirSync(OUT, { recursive: true });
  let server = remoteStats();
  if (!REMOTE_ORIGIN) {
    if (!fs.existsSync(path.join(DIST, "index.html")))
      throw new Error(`${DIST} has no index.html — build first`);
    assertRootBase(DIST);
    server = createStaticServer(DIST);
    await server.listen();
  }
  const browser = await chromium.launch();
  try {
    if (SCENARIO === "cold") await writeCold(server, browser);
    else if (SCENARIO === "boot") await writeBoot(server, browser);
    else if (SCENARIO === "night") await writeNight(server, browser);
    else throw new Error(`unknown scenario ${SCENARIO}`);
  } finally {
    await browser.close();
    await server.close();
  }
}

async function writeNight(server, browser) {
  const rows = [];
  for (let i = 0; i < RUNS; i++)
    rows.push(
      await nightRun(browser, server, {
        label: `night-${i}`,
        labelProfile: CPU_PROFILE && i === 0,
      }),
    );
  const summary = nightSummary(rows);
  process.stdout.write(
    `\nnight start (ms): ${JSON.stringify(summary)}\n${printNightRows(rows)}`,
  );
  const file = path.join(OUT, `night-cpu${CPU}.json`);
  fs.writeFileSync(file, JSON.stringify({ summary, rows }, null, 2));
  process.stdout.write(`-> ${file}\n`);
}

await main();
