#!/usr/bin/env node
/**
 * Deterministic screenshots for visual-parity checks (perf fixes must not change
 * pixels). The page runs on a virtual clock: requestAnimationFrame only fires when
 * the driver ticks, each tick advances time by exactly 1/60 s, Math.random is
 * seeded, and the driver never ticks while a request, image decode, audio decode or
 * font load is pending. Two builds driven through the same scenario therefore land
 * on the same frame with the same state, and their screenshots can be diffed.
 *
 *   node scripts/perf/visual-parity.mjs --dist <built E2E dir> --out <png dir>
 *        [--mode webgl|canvas|both] [--only a,b] [--port 47318] [--dpr 2.625]
 *   node scripts/perf/visual-parity.mjs --compare <dirA> <dirB> [--tolerance N]
 *
 * `--compare` fails on any differing pixel by default. `--tolerance N` allows a
 * per-channel delta of up to N (reporting it as noise) and still fails on
 * anything above: moving a texture between sheets of different sizes shifts
 * WebGL sampling by an LSB on ~0.02 % of pixels even when every frame is right.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { createCanvas, loadImage } from "@napi-rs/canvas";

const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const argv = process.argv.slice(2);
const args = {};
for (let i = 0; i < argv.length; i++) {
  if (!argv[i].startsWith("--")) continue;
  const v = argv[i + 1];
  args[argv[i].slice(2)] = v && !v.startsWith("--") ? v : "1";
}

/** Per-channel delta treated as sampling noise rather than a difference. */
const TOLERANCE = Number(args.tolerance ?? 0);

if (args.compare) {
  const a = path.resolve(args.compare);
  const b = path.resolve(argv[argv.indexOf("--compare") + 2]);
  process.exit((await compareDirs(a, b)) ? 0 : 1);
}

const PORT = Number(args.port ?? 47318);
const BASE = `http://127.0.0.1:${PORT}`;
const MODES =
  args.mode === "webgl"
    ? ["webgl"]
    : args.mode === "canvas"
      ? ["canvas"]
      : ["webgl", "canvas"];
const ONLY = args.only ? new Set(args.only.split(",")) : null;
const OUT = path.resolve(args.out ?? "/workspace/perf-parity/shots");
const GAME_W = 540;
const GAME_H = 1200;
const CLINIC = "town-building-town_special_plague_clinic";
const BLACKSMITH = "town-building-town_special_moon_brazier";
const STALL = "town-building-town_market_stall_daylit";

const INIT = ({ forceCanvas }) => {
  localStorage.clear();
  let seed = 1234;
  Math.random = () => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let t = seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const VP = { now: 1000, queue: [], pending: 0, frames: 0 };
  window.__VP__ = VP;
  const t0 = Date.now();
  performance.now = () => VP.now;
  Date.now = () => t0 + VP.now;
  let id = 0;
  window.requestAnimationFrame = (cb) => {
    VP.queue.push([++id, cb]);
    return id;
  };
  window.cancelAnimationFrame = (h) => {
    VP.queue = VP.queue.filter(([i]) => i !== h);
  };
  VP.tick = () => {
    VP.now += 1000 / 60;
    VP.frames++;
    const q = VP.queue;
    VP.queue = [];
    for (const [, cb] of q) cb(VP.now);
  };
  const desc = Object.getOwnPropertyDescriptor(
    HTMLImageElement.prototype,
    "src",
  );
  Object.defineProperty(HTMLImageElement.prototype, "src", {
    set(v) {
      VP.pending++;
      let done = false;
      const fin = () => {
        if (done) return;
        done = true;
        VP.pending--;
      };
      this.addEventListener("load", fin, { once: true });
      this.addEventListener("error", fin, { once: true });
      desc.set.call(this, v);
    },
    get() {
      return desc.get.call(this);
    },
  });
  const AC = window.AudioContext || window.webkitAudioContext;
  if (AC) {
    const dec = AC.prototype.decodeAudioData;
    AC.prototype.decodeAudioData = function (...a) {
      VP.pending++;
      const p = dec.apply(this, a);
      p.then(
        () => VP.pending--,
        () => VP.pending--,
      );
      return p;
    };
  }
  if (forceCanvas) {
    const orig = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
      if (/webgl/i.test(String(type))) return null;
      return orig.call(this, type, ...rest);
    };
  }
};

/** Page wrapper: settle-then-tick stepping. */
function driver(page) {
  let inflight = 0;
  page.on("request", () => inflight++);
  page.on("requestfinished", () => inflight--);
  page.on("requestfailed", () => inflight--);
  const settle = async () => {
    for (let stable = 0, n = 0; stable < 3 && n < 2000; n++) {
      const busy =
        inflight > 0 ||
        (await page.evaluate(
          () => window.__VP__.pending > 0 || document.fonts.status !== "loaded",
        ));
      stable = busy ? 0 : stable + 1;
      await new Promise((r) => setTimeout(r, busy ? 20 : 5));
    }
  };
  const d = {
    async tick(n = 1) {
      for (let i = 0; i < n; i++) {
        await settle();
        await page.evaluate(() => window.__VP__.tick());
      }
    },
    async until(fn, arg, max = 3000) {
      for (let i = 0; i < max; i++) {
        if (await page.evaluate(fn, arg)) return;
        await d.tick();
      }
      throw new Error(`until: timed out ${fn.toString().slice(0, 80)}`);
    },
    async tapAt(x, y) {
      const b = await page.locator("#game canvas").boundingBox();
      await page.mouse.click(
        b.x + (x / GAME_W) * b.width,
        b.y + (y / GAME_H) * b.height,
      );
      await d.tick(2);
    },
    async targets(ids) {
      await d.until((ids) => {
        const t = window.__DEFENSEGAME_E2E__?.api?.getUiTapTargets() ?? {};
        return ids.every((i) => i in t);
      }, ids);
    },
    async tap(id) {
      await d.targets([id]);
      const pt = await page.evaluate(
        (id) => window.__DEFENSEGAME_E2E__.api.getUiTapTargets()[id],
        id,
      );
      await d.tapAt(pt.x, pt.y);
    },
    api: (fn, arg) => page.evaluate(fn, arg),
  };
  return d;
}

async function startDefense(d) {
  await d.api(() => {
    void window.__DEFENSEGAME_E2E__.api.startNight();
  });
  await d.until(
    () =>
      window.__DEFENSEGAME_E2E__?.scene === "Defense" &&
      window.__DEFENSEGAME_E2E__?.ready === true,
  );
  await d.api(() => {
    const a = window.__DEFENSEGAME_E2E__.api;
    a.setManualReturnToTown(true);
    const s = window.__DEFENSEGAME_GAME__.scene.getScene("Defense");
    s.events.on("preupdate", () => {
      if (!s.run) return;
      s.run.wallHp = 1e9;
      const dmg = s.run.player?.damageable;
      if (dmg) dmg.hp = dmg.maxHp;
    });
  });
}

const SCENARIOS = [
  { id: "town-idle", run: async (d) => d.targets([CLINIC]) },
  {
    id: "town-gear-panel",
    run: async (d) => {
      await d.tap("town-gear");
      await d.targets(["inv-close"]);
    },
  },
  {
    id: "town-talents-panel",
    run: async (d) => {
      await d.tap("town-talents");
      await d.targets(["talents-close"]);
    },
  },
  {
    id: "town-blacksmith-shop",
    run: async (d) => {
      await d.tap(BLACKSMITH);
      await d.targets(["shop-card-0"]);
    },
  },
  {
    id: "town-save-menu",
    run: async (d) => {
      await d.tap(STALL);
      await d.targets(["save-menu-close"]);
    },
  },
  {
    id: "town-endless-panel",
    run: async (d) => {
      await d.api(() => window.__DEFENSEGAME_E2E__.api.openEndlessPanel());
      await d.targets(["endless-close", "endless-start"]);
    },
  },
  {
    id: "town-wave-planner",
    run: async (d) => {
      await d.tap(CLINIC);
      await d.targets(["wave-planner-start"]);
    },
  },
  {
    id: "town-spell-sort",
    run: async (d) => {
      await d.api(() => window.__DEFENSEGAME_E2E__.api.openSpellSortPanel());
      await d.until(() =>
        window.__DEFENSEGAME_E2E__.api.isSpellSortPanelOpen(),
      );
    },
  },
  {
    id: "defense-idle",
    run: async (d) => startDefense(d),
  },
  {
    id: "defense-nameplates",
    run: async (d) => {
      await startDefense(d);
      await d.api(() => {
        const a = window.__DEFENSEGAME_E2E__.api;
        const defs = ["grunt", "bruiser", "skirmisher", "charger", "lobber"];
        for (let i = 0; i < 15; i++) {
          a.spawnTestEnemyByDef(
            defs[i % defs.length],
            -200 + (i % 5) * 100,
            -260 + Math.floor(i / 5) * 90,
          );
        }
      });
      await d.tick(3);
      // Spread HP across the bar range (full, partial, sliver, empty-ish).
      await d.api(() => {
        const s = window.__DEFENSEGAME_GAME__.scene.getScene("Defense");
        const list = s.run.enemies ?? [];
        list.forEach((e, i) => {
          const dmg = e.damageable;
          if (!dmg) return;
          dmg.hp = Math.max(1, Math.round(dmg.maxHp * ((15 - i) / 15)));
        });
      });
    },
  },
  {
    id: "defense-night-won",
    run: async (d) => {
      await startDefense(d);
      await d.api(() => {
        const a = window.__DEFENSEGAME_E2E__.api;
        a.setSpawnPlanComplete(true);
        a.killAllEnemies();
      });
      await d.until(
        () =>
          window.__DEFENSEGAME_E2E__.api.nightEnded() &&
          window.__DEFENSEGAME_E2E__.api.hasReturnButton(),
      );
    },
  },
];

function startServer(dist) {
  const child = spawn(
    "npx",
    [
      "vite",
      "preview",
      "--port",
      String(PORT),
      "--strictPort",
      "--host",
      "127.0.0.1",
      "--outDir",
      dist,
    ],
    {
      cwd: root,
      env: { ...process.env, VITE_BASE: "/" },
      stdio: ["ignore", "pipe", "pipe"],
      detached: true,
    },
  );
  return new Promise((resolve, reject) => {
    const to = setTimeout(() => reject(new Error("preview timeout")), 30_000);
    child.stdout.on("data", (b) => {
      if (String(b).includes(String(PORT))) {
        clearTimeout(to);
        resolve(child);
      }
    });
    child.on("exit", (c) => reject(new Error(`preview exited ${c}`)));
  });
}

async function shoot(browser, mode, sc) {
  const ctx = await browser.newContext({
    viewport: { width: GAME_W, height: GAME_H },
    deviceScaleFactor: Number(args.dpr ?? 1),
  });
  const page = await ctx.newPage();
  await page.addInitScript(INIT, { forceCanvas: mode === "canvas" });
  const d = driver(page);
  await page.goto(`${BASE}/?e2e=1`, { waitUntil: "load" });
  await d.until(
    () =>
      window.__DEFENSEGAME_E2E__?.ready === true &&
      window.__DEFENSEGAME_E2E__?.scene === "Town",
  );
  await d.until(
    () => window.__DEFENSEGAME_E2E__?.assetsLoaded === true,
    null,
    6000,
  );
  await d.tick(10);
  await sc.run(d);
  await d.tick(Number(args.settle ?? 30));
  const dir = path.join(OUT, mode);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${sc.id}.png`);
  // Read the backing store at native resolution in the same task as the render
  // (no preserveDrawingBuffer needed, no CSS scaling).
  await d.tick(0);
  const url = await page.evaluate(() => {
    window.__VP__.tick();
    return document.querySelector("#game canvas").toDataURL("image/png");
  });
  fs.writeFileSync(file, Buffer.from(url.split(",")[1], "base64"));
  const frames = await page.evaluate(() => window.__VP__.frames);
  await ctx.close();
  return { file, frames };
}

async function readPng(f) {
  const img = await loadImage(fs.readFileSync(f));
  const c = createCanvas(img.width, img.height);
  const g = c.getContext("2d");
  g.drawImage(img, 0, 0);
  const { data } = g.getImageData(0, 0, img.width, img.height);
  return { width: img.width, height: img.height, data };
}
function writePng(f, width, height, data) {
  const c = createCanvas(width, height);
  const g = c.getContext("2d");
  const id = g.createImageData(width, height);
  id.data.set(data);
  g.putImageData(id, 0, 0);
  fs.writeFileSync(f, c.toBuffer("image/png"));
}

/** Per-pixel diff of two equal-size images; differences are drawn magenta. */
function diffPixels(A, B) {
  const data = new Uint8ClampedArray(A.data.length);
  const stats = { n: 0, over: 0, maxd: 0, x0: 1e9, y0: 1e9, x1: -1, y1: -1 };
  for (let i = 0; i < A.data.length; i += 4) {
    const dd = Math.max(
      Math.abs(A.data[i] - B.data[i]),
      Math.abs(A.data[i + 1] - B.data[i + 1]),
      Math.abs(A.data[i + 2] - B.data[i + 2]),
    );
    if (dd === 0) {
      const g = (A.data[i] + A.data[i + 1] + A.data[i + 2]) / 9;
      data[i] = g;
      data[i + 1] = g;
      data[i + 2] = g;
      data[i + 3] = 255;
      continue;
    }
    stats.n++;
    if (dd > TOLERANCE) stats.over++;
    stats.maxd = Math.max(stats.maxd, dd);
    const x = (i / 4) % A.width;
    const y = Math.floor(i / 4 / A.width);
    stats.x0 = Math.min(stats.x0, x);
    stats.y0 = Math.min(stats.y0, y);
    stats.x1 = Math.max(stats.x1, x);
    stats.y1 = Math.max(stats.y1, y);
    data[i] = 255;
    data[i + 1] = 0;
    data[i + 2] = 255;
    data[i + 3] = 255;
  }
  return { stats, data };
}

function describeDiff(stats) {
  if (stats.n === 0) return "identical";
  const tolerance = stats.over
    ? `${stats.over} above tolerance ${TOLERANCE}`
    : `all within tolerance ${TOLERANCE}`;
  return (
    `${stats.n} px differ (max channel delta ${stats.maxd}, ${tolerance}, ` +
    `bbox ${stats.x0},${stats.y0}-${stats.x1},${stats.y1})`
  );
}

/** Pixel diff of same-named PNGs; writes `<name>.diff.png` next to B when they differ. */
async function compareDirs(a, b) {
  let ok = true;
  for (const mode of fs.readdirSync(a)) {
    const da = path.join(a, mode);
    if (!fs.statSync(da).isDirectory()) continue;
    for (const f of fs
      .readdirSync(da)
      .filter((x) => x.endsWith(".png") && !x.includes(".diff"))) {
      const fb = path.join(b, mode, f);
      if (!fs.existsSync(fb)) {
        console.log(`${mode}/${f}: missing in B`);
        ok = false;
        continue;
      }
      const A = await readPng(path.join(da, f));
      const B = await readPng(fb);
      if (A.width !== B.width || A.height !== B.height) {
        console.log(`${mode}/${f}: size differs`);
        ok = false;
        continue;
      }
      const { stats, data } = diffPixels(A, B);
      if (stats.over) ok = false;
      if (stats.n)
        writePng(fb.replace(/\.png$/, ".diff.png"), A.width, A.height, data);
      console.log(`${mode}/${f}: ${describeDiff(stats)}`);
    }
  }
  return ok;
}

const dist = path.resolve(args.dist ?? "dist");
const server = await startServer(dist);
try {
  const browser = await chromium.launch({
    args: [
      "--use-gl=angle",
      "--use-angle=swiftshader",
      "--enable-unsafe-swiftshader",
    ],
  });
  for (const mode of MODES) {
    for (const sc of SCENARIOS) {
      if (ONLY && !ONLY.has(sc.id)) continue;
      try {
        const r = await shoot(browser, mode, sc);
        console.log(
          `${mode} ${sc.id}: ${path.relative(OUT, r.file)} @frame ${r.frames}`,
        );
      } catch (e) {
        console.log(
          `${mode} ${sc.id}: FAILED ${String(e.message).split("\n")[0]}`,
        );
      }
    }
  }
  await browser.close();
} finally {
  try {
    process.kill(-server.pid, "SIGTERM");
  } catch {}
}
process.exit(0);
