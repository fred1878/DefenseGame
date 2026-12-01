#!/usr/bin/env node
/**
 * Rendering performance audit (measure-only). Serves an E2E build (`dist/`,
 * from `npm run build:e2e`), drives each screen in headless Chromium and
 * records per-frame timings, WebGL / Canvas2D call counts, Phaser churn
 * (Text re-rasters, Graphics clears, objects added) and a display-list census.
 *
 *   npm run build:e2e
 *   node scripts/perf/render-audit.mjs [--mode webgl|canvas|both] [--frames 180]
 *        [--only town-idle,defense-combat] [--port 47313] [--out perf-results]
 *        [--sync]  (1px readback after each frame: software-GL raster wait as gpuSyncMs)
 *        [--throttle 4]  (DevTools CPU throttling, phone-like CPU)
 *
 * WebGL runs on Chromium's software GL (SwiftShader), like CI. "canvas" forces
 * Phaser's Canvas fallback by refusing WebGL contexts in the page.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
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
const PORT = Number(args.port ?? 47313);
const FRAMES = Number(args.frames ?? 180);
const WARMUP = Number(args.warmup ?? 60);
const MODES =
  args.mode === "webgl"
    ? ["webgl"]
    : args.mode === "canvas"
      ? ["canvas"]
      : ["webgl", "canvas"];
const ONLY = args.only ? new Set(args.only.split(",")) : null;
const OUT = path.resolve(root, args.out ?? "perf-results");
const BASE = `http://127.0.0.1:${PORT}`;
const probe = fs.readFileSync(
  path.join(root, "scripts/perf/renderProbe.js"),
  "utf8",
);

const GAME_W = 540;
const GAME_H = 1200;
const CLINIC = "town-building-town_special_plague_clinic";
const BLACKSMITH = "town-building-town_special_moon_brazier";
const STALL = "town-building-town_market_stall_daylit";

async function waitFor(page, fn, arg, timeout = 45_000) {
  await page.waitForFunction(fn, arg, { timeout, polling: 100 });
}
async function canvasBox(page) {
  const box = await page.locator("#game canvas").boundingBox();
  if (!box) throw new Error("no canvas");
  return box;
}
async function tapGame(page, x, y) {
  const b = await canvasBox(page);
  await page.mouse.click(
    b.x + (x / GAME_W) * b.width,
    b.y + (y / GAME_H) * b.height,
  );
}
async function tapTarget(page, id) {
  await waitFor(
    page,
    (id) => !!window.__DEFENSEGAME_E2E__?.api?.getUiTapTargets()?.[id],
    id,
  );
  const pt = await page.evaluate(
    (id) => window.__DEFENSEGAME_E2E__.api.getUiTapTargets()[id],
    id,
  );
  await tapGame(page, pt.x, pt.y);
}
async function waitTargets(page, ids) {
  await waitFor(
    page,
    (ids) => {
      const t = window.__DEFENSEGAME_E2E__?.api?.getUiTapTargets() ?? {};
      return ids.every((i) => i in t);
    },
    ids,
  );
}
const api = (page, fn, arg) => page.evaluate(fn, arg);
async function startDefense(page, extra) {
  await api(page, () => window.__DEFENSEGAME_E2E__.api.startNight());
  await waitFor(
    page,
    () =>
      window.__DEFENSEGAME_E2E__?.scene === "Defense" &&
      window.__DEFENSEGAME_E2E__?.ready === true,
  );
  if (extra) await extra();
}
/** Busy nights: keep the wall and hero up so the night never ends mid-recording. */
async function keepNightAlive(page) {
  await api(page, () => {
    const a = window.__DEFENSEGAME_E2E__.api;
    a.setGodMode(true);
    a.setManualReturnToTown(true);
    const d = window.__DEFENSEGAME_GAME__.scene.getScene("Defense");
    const tick = () => {
      if (!d.run) return;
      d.run.wallHp = 1e9;
      d.run.spawnPlanComplete = false;
      // The E2E god-mode flag is not read by combat; keep the hero up directly
      // so the defeat modal never covers the recording.
      const dmg = d.run.player?.damageable;
      if (dmg) dmg.hp = dmg.maxHp;
    };
    tick();
    d.events.on("preupdate", tick);
  });
}

/** Each scenario: optional query, setup (before recording), optional `during` (runs while recording). */
const SCENARIOS = [
  { id: "town-idle", setup: async (p) => waitTargets(p, [CLINIC]) },
  {
    id: "town-drag-pan",
    setup: async (p) => waitTargets(p, [CLINIC]),
    during: async (p) => {
      const b = await canvasBox(p);
      for (let k = 0; k < 3; k++) {
        await p.mouse.move(b.x + b.width * 0.5, b.y + b.height * 0.55);
        await p.mouse.down();
        await p.mouse.move(b.x + b.width * 0.2, b.y + b.height * 0.4, {
          steps: 20,
        });
        await p.mouse.move(b.x + b.width * 0.7, b.y + b.height * 0.6, {
          steps: 20,
        });
        await p.mouse.up();
      }
    },
  },
  {
    id: "town-gear-panel",
    setup: async (p) => {
      await tapTarget(p, "town-gear");
      await waitTargets(p, ["inv-close"]);
    },
  },
  {
    id: "town-talents-panel",
    setup: async (p) => {
      await tapTarget(p, "town-talents");
      await waitTargets(p, ["talents-close"]);
    },
  },
  {
    id: "town-blacksmith-shop",
    setup: async (p) => {
      await tapTarget(p, BLACKSMITH);
      await waitTargets(p, ["shop-card-0"]);
    },
  },
  {
    id: "town-save-menu",
    setup: async (p) => {
      await tapTarget(p, STALL);
      await waitTargets(p, ["save-menu-close"]);
    },
  },
  {
    id: "town-endless-panel",
    setup: async (p) => {
      await api(p, () => window.__DEFENSEGAME_E2E__.api.openEndlessPanel());
      await waitTargets(p, ["endless-close", "endless-start"]);
    },
  },
  {
    id: "town-wave-planner",
    setup: async (p) => {
      await tapTarget(p, CLINIC);
      await waitTargets(p, ["wave-planner-start"]);
    },
  },
  {
    id: "town-spell-sort",
    setup: async (p) => {
      await api(p, () => window.__DEFENSEGAME_E2E__.api.openSpellSortPanel());
      await waitFor(p, () =>
        window.__DEFENSEGAME_E2E__.api.isSpellSortPanelOpen(),
      );
    },
  },
  {
    id: "town-debug-menu",
    setup: async (p) => {
      await waitTargets(p, [CLINIC]);
      const pt = await p.evaluate(() => {
        const town = window.__DEFENSEGAME_GAME__.scene.getScene("Town");
        const walk = (l) => {
          for (const o of l) {
            if (o.type === "Text" && o.text === "Debug") return o;
            if (o.list) {
              const r = walk(o.list);
              if (r) return r;
            }
          }
          return null;
        };
        const t = walk(town.children.list);
        const b = t.getBounds();
        return { x: b.centerX, y: b.centerY };
      });
      await tapGame(p, pt.x, pt.y);
      await waitFor(p, () =>
        window.__DEFENSEGAME_GAME__.scene.isActive("DebugMenu"),
      );
    },
  },
  {
    id: "defense-idle",
    setup: async (p) =>
      startDefense(p, () =>
        api(p, () => window.__DEFENSEGAME_E2E__.api.setGodMode(true)),
      ),
  },
  {
    id: "defense-campaign-night",
    query: "&campaignWaves=1",
    setup: async (p) =>
      startDefense(p, async () => {
        await api(p, () => window.__DEFENSEGAME_E2E__.api.setGodMode(true));
        await p.waitForTimeout(4000); // let the first groups spawn
      }),
  },
  {
    id: "defense-combat-40",
    setup: async (p) =>
      startDefense(p, async () => {
        await keepNightAlive(p);
        await api(p, () => {
          const a = window.__DEFENSEGAME_E2E__.api;
          a.setGodMode(true);
          const defs = [
            "grunt",
            "bruiser",
            "skirmisher",
            "charger",
            "lobber",
            "sentry_archer",
            "javelineer",
            "reaver",
          ];
          for (let i = 0; i < 40; i++) {
            const ang = (i / 40) * Math.PI * 2;
            const r = 160 + (i % 4) * 60;
            a.spawnTestEnemyByDef(
              defs[i % defs.length],
              Math.cos(ang) * r,
              Math.sin(ang) * r,
            );
          }
        });
        await p.waitForTimeout(1500);
      }),
  },
  {
    id: "defense-busy-spells",
    setup: async (p) =>
      startDefense(p, async () => {
        await keepNightAlive(p);
        await api(p, () => {
          const a = window.__DEFENSEGAME_E2E__.api;
          a.setGodMode(true);
          const defs = [
            "grunt",
            "bruiser",
            "skirmisher",
            "charger",
            "lobber",
            "sentry_archer",
            "javelineer",
            "reaver",
          ];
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
        });
        await p.waitForTimeout(1000);
      }),
    // Keep spells, projectiles and damage numbers flowing while recording.
    during: async (p) => {
      for (let k = 0; k < 12; k++) {
        await api(
          p,
          (slot) => {
            const a = window.__DEFENSEGAME_E2E__.api;
            void a.castSpell(slot);
            a.tapRanged();
            if (a.getEnemyCount() < 30) {
              for (let i = 0; i < 10; i++)
                a.spawnTestEnemyByDef(
                  "grunt",
                  Math.cos(i) * 200,
                  Math.sin(i) * 200,
                );
            }
          },
          k % 6,
        );
        await p.waitForTimeout(250);
      }
    },
  },
  {
    id: "defense-night-won",
    setup: async (p) =>
      startDefense(p, async () => {
        await api(p, () => {
          const a = window.__DEFENSEGAME_E2E__.api;
          a.setGodMode(true);
          a.setManualReturnToTown(true);
          a.setSpawnPlanComplete(true);
          a.killAllEnemies();
        });
        await waitFor(
          p,
          () =>
            window.__DEFENSEGAME_E2E__.api.nightEnded() &&
            window.__DEFENSEGAME_E2E__.api.hasReturnButton(),
        );
        await p.waitForTimeout(1000);
      }),
  },
];

const pct = (xs, q) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * (s.length - 1)))];
};
const mean = (xs) =>
  xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;
const r1 = (x) => Math.round(x * 10) / 10;

function summarize(frames) {
  const keys = Object.keys(frames[0] ?? {}).filter(
    (k) => typeof frames[0][k] === "number",
  );
  const avg = {};
  for (const k of keys) avg[k] = r1(mean(frames.map((f) => f[k])));
  return {
    frames: frames.length,
    stepMs: {
      p50: r1(
        pct(
          frames.map((f) => f.stepMs),
          0.5,
        ),
      ),
      p95: r1(
        pct(
          frames.map((f) => f.stepMs),
          0.95,
        ),
      ),
    },
    updateMs: {
      p50: r1(
        pct(
          frames.map((f) => f.updateMs),
          0.5,
        ),
      ),
      p95: r1(
        pct(
          frames.map((f) => f.updateMs),
          0.95,
        ),
      ),
    },
    renderMs: {
      p50: r1(
        pct(
          frames.map((f) => f.renderMs),
          0.5,
        ),
      ),
      p95: r1(
        pct(
          frames.map((f) => f.renderMs),
          0.95,
        ),
      ),
    },
    rafMs: {
      p50: r1(
        pct(
          frames.map((f) => f.rafMs),
          0.5,
        ),
      ),
      p95: r1(
        pct(
          frames.map((f) => f.rafMs),
          0.95,
        ),
      ),
    },
    gpuSyncMs: {
      p50: r1(
        pct(
          frames.map((f) => f.gpuSyncMs),
          0.5,
        ),
      ),
      p95: r1(
        pct(
          frames.map((f) => f.gpuSyncMs),
          0.95,
        ),
      ),
    },
    stepMaxMs: r1(Math.max(0, ...frames.map((f) => f.stepMs))),
    // Rare events that a per-frame average rounds away (shader links = hitches).
    totals: {
      programLink: frames.reduce((a, f) => a + (f.programLink ?? 0), 0),
      texAdded: frames.reduce((a, f) => a + (f.texAdded ?? 0), 0),
    },
    avg,
  };
}

async function runScenario(browser, mode, sc) {
  const ctx = await browser.newContext({
    viewport: { width: 540, height: 1200 },
    deviceScaleFactor: 1,
  });
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    localStorage.removeItem("defensegame-e2e-save");
    for (let i = 0; i < 5; i++)
      localStorage.removeItem(`defensegame-e2e-save-slot-${i}`);
  });
  await page.addInitScript(
    `window.__PERF_FORCE_CANVAS__ = ${mode === "canvas"}; window.__PERF_SYNC__ = ${!!args.sync};`,
  );
  await page.addInitScript(probe);
  if (args.throttle) {
    // Approximate a mid-range phone CPU (DevTools CPU throttling).
    const cdp = await ctx.newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", {
      rate: Number(args.throttle),
    });
  }
  await page.addInitScript(() => {
    // Seeded Math.random so spawns / tiles repeat run to run.
    let a = 1234;
    Math.random = () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  });
  await page.goto(`${BASE}/?e2e=1${sc.query ?? ""}`, {
    waitUntil: "networkidle",
  });
  await waitFor(
    page,
    () =>
      window.__DEFENSEGAME_E2E__?.ready === true &&
      window.__DEFENSEGAME_E2E__?.scene === "Town" &&
      !!window.__DEFENSEGAME_GAME__,
  );
  await page.evaluate(() =>
    window.__PERF__.attach(window.__DEFENSEGAME_GAME__),
  );
  await waitFor(
    page,
    () => window.__DEFENSEGAME_E2E__?.assetsLoaded === true,
    null,
    60_000,
  ).catch(() => {});
  const renderer = await page.evaluate(() => {
    const g = window.__DEFENSEGAME_GAME__;
    return {
      canvas: `${g.canvas.width}x${g.canvas.height}`,
      type:
        g.renderer.type === 2
          ? "WEBGL"
          : g.renderer.type === 1
            ? "CANVAS"
            : String(g.renderer.type),
      gl: (() => {
        try {
          const gl = g.renderer.gl;
          const ext = gl?.getExtension("WEBGL_debug_renderer_info");
          return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : null;
        } catch {
          return null;
        }
      })(),
    };
  });
  await sc.setup(page);
  // What-if experiments: `--inject file.js` runs after setup (e.g. hide a layer to price
  // a fix before writing it). Never used for the baseline numbers.
  if (args.inject) {
    await page.evaluate(fs.readFileSync(args.inject, "utf8"));
    await page.waitForTimeout(300);
  }
  // Warm up, then record.
  await page.evaluate(
    (n) =>
      new Promise((res) => {
        let k = 0;
        const g = window.__DEFENSEGAME_GAME__;
        const on = () => {
          if (++k >= n) {
            g.events.off("postrender", on);
            res();
          }
        };
        g.events.on("postrender", on);
      }),
    WARMUP,
  );
  await page.evaluate(() => {
    window.__PERF__.frames = [];
    window.__PERF__.texAddedKeys = {};
    window.__PERF__.recording = true;
  });
  let cdp = null;
  if (args.profile) {
    cdp = await ctx.newCDPSession(page);
    await cdp.send("Profiler.enable");
    await cdp.send("Profiler.setSamplingInterval", { interval: 200 });
    await cdp.send("Profiler.start");
  }
  const t0 = Date.now();
  const during = sc.during ? sc.during(page) : Promise.resolve();
  await during;
  await page.waitForFunction(
    (n) => window.__PERF__.frames.length >= n,
    FRAMES,
    { timeout: 180_000, polling: 100 },
  );
  const wallMs = Date.now() - t0;
  let profileTop = null;
  if (cdp) {
    const { profile } = await cdp.send("Profiler.stop");
    profileTop = topSelfTime(profile);
  }
  const {
    frames,
    census,
    texAddedKeys,
    linked,
    flushPairs,
    sceneAtEnd,
    enemiesAtEnd,
  } = await page.evaluate(() => {
    window.__PERF__.recording = false;
    return {
      frames: window.__PERF__.frames,
      census: window.__PERF__.census(),
      texAddedKeys: window.__PERF__.texAddedKeys,
      linked: window.__PERF__.linked ?? [],
      flushPairs: window.__PERF__.flushPairs ?? {},
      sceneAtEnd: window.__DEFENSEGAME_E2E__?.scene,
      enemiesAtEnd: window.__DEFENSEGAME_E2E__?.api?.getEnemyCount?.() ?? null,
    };
  });
  await ctx.close();
  return {
    id: sc.id,
    mode,
    inject: args.inject ?? null,
    sync: !!args.sync,
    throttle: Number(args.throttle ?? 1),
    renderer,
    wallMs,
    profileTop,
    texAddedKeys,
    linked,
    flushPairs: Object.fromEntries(
      Object.entries(flushPairs)
        .sort((a, b) => b[1] - a[1])
        .map(([k, v]) => [k, Math.round((v / frames.length) * 10) / 10]),
    ),
    sceneAtEnd,
    enemiesAtEnd,
    summary: summarize(frames),
    census,
  };
}

/** Self time per function (ms) from a CDP CPU profile, top 25 with source position. */
function topSelfTime(profile) {
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  const self = new Map();
  const dts = profile.timeDeltas;
  for (let i = 0; i < profile.samples.length; i++) {
    const n = byId.get(profile.samples[i]);
    const dt = (dts[i + 1] ?? 0) / 1000;
    const cf = n.callFrame;
    const key = `${cf.functionName || "(anon)"} ${cf.url.split("/").pop()}:${cf.lineNumber + 1}`;
    self.set(key, (self.get(key) ?? 0) + dt);
  }
  const total = [...self.values()].reduce((a, b) => a + b, 0);
  return {
    totalMs: Math.round(total),
    top: [...self.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 25)
      .map(([k, v]) => [k, Math.round(v * 10) / 10]),
  };
}

function startServer() {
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
      ...(args.dist ? ["--outDir", args.dist] : []),
    ],
    {
      cwd: root,
      env: { ...process.env, VITE_BASE: "/" },
      stdio: ["ignore", "pipe", "pipe"],
      detached: true,
    },
  );
  return new Promise((resolve, reject) => {
    const to = setTimeout(
      () => reject(new Error("preview did not start")),
      30_000,
    );
    child.stdout.on("data", (d) => {
      if (String(d).includes(String(PORT))) {
        clearTimeout(to);
        resolve(child);
      }
    });
    child.on("exit", (c) => reject(new Error(`preview exited ${c}`)));
  });
}

/**
 * Floor for software GL on this machine: a bare 540×1200 WebGL canvas that
 * clears and draws `quads` full-screen textured quads per frame, synced with a
 * 1px readback (same as --sync). Game numbers above this are the game's cost.
 */
async function baseline(browser, quads) {
  const ctx = await browser.newContext({
    viewport: { width: 540, height: 1200 },
  });
  const page = await ctx.newPage();
  // Blank document only: the PWA manifest this used to open is gone, and `/`
  // would boot the whole game.
  await page.setContent("<!doctype html><title>webgl-baseline</title>");
  const out = await page.evaluate(
    async ({ quads, frames }) => {
      document.body.innerHTML = "";
      const c = document.createElement("canvas");
      c.width = 540;
      c.height = 1200;
      document.body.appendChild(c);
      const gl = c.getContext("webgl", {
        antialias: false,
        preserveDrawingBuffer: true,
      });
      const sh = (t, src) => {
        const x = gl.createShader(t);
        gl.shaderSource(x, src);
        gl.compileShader(x);
        return x;
      };
      const pr = gl.createProgram();
      gl.attachShader(
        pr,
        sh(
          gl.VERTEX_SHADER,
          "attribute vec2 p;varying vec2 v;void main(){v=p*.5+.5;gl_Position=vec4(p,0,1);}",
        ),
      );
      gl.attachShader(
        pr,
        sh(
          gl.FRAGMENT_SHADER,
          "precision mediump float;varying vec2 v;uniform sampler2D t;void main(){gl_FragColor=texture2D(t,v);}",
        ),
      );
      gl.linkProgram(pr);
      gl.useProgram(pr);
      const b = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([-1, -1, 3, -1, -1, 3]),
        gl.STATIC_DRAW,
      );
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        64,
        64,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        new Uint8Array(64 * 64 * 4).fill(128),
      );
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      const px = new Uint8Array(4);
      const raf = [],
        sync = [];
      let last = 0;
      await new Promise((res) => {
        const step = (t) => {
          if (last) raf.push(t - last);
          last = t;
          gl.clear(gl.COLOR_BUFFER_BIT);
          for (let i = 0; i < quads; i++) gl.drawArrays(gl.TRIANGLES, 0, 3);
          const s0 = performance.now();
          gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
          sync.push(performance.now() - s0);
          if (raf.length >= frames) res();
          else requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      });
      const med = (x) => [...x].sort((a, b) => a - b)[Math.floor(x.length / 2)];
      return { rafP50: med(raf), gpuSyncP50: med(sync) };
    },
    { quads, frames: 90 },
  );
  await ctx.close();
  return { quads, ...out };
}

const server = await startServer();
const results = [];
fs.mkdirSync(OUT, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const file = path.join(OUT, `render-audit-${stamp}.json`);
const flush = () =>
  fs.writeFileSync(
    file,
    JSON.stringify({ frames: FRAMES, warmup: WARMUP, results }, null, 2),
  );
try {
  for (const mode of MODES) {
    const browser = await chromium.launch({
      args: [
        "--use-gl=angle",
        "--use-angle=swiftshader",
        "--enable-unsafe-swiftshader",
      ],
    });
    if (mode === "webgl" && !args["no-baseline"]) {
      for (const q of [0, 1, 4]) {
        const b = await baseline(browser, q);
        results.push({
          id: `baseline-${q}-fullscreen-quads`,
          mode: "webgl-raw",
          baseline: b,
        });
        console.log(
          `baseline ${q} quads: raf p50 ${b.rafP50.toFixed(1)}ms, gpu ${b.gpuSyncP50.toFixed(1)}ms`,
        );
      }
    }
    for (const sc of SCENARIOS) {
      if (ONLY && !ONLY.has(sc.id)) continue;
      process.stdout.write(`${mode} ${sc.id} ... `);
      const ts = Date.now();
      try {
        const r = await runScenario(browser, mode, sc);
        results.push(r);
        const s = r.summary;
        console.log(
          `step p50 ${s.stepMs.p50}ms (upd ${s.updateMs.p50} / rnd ${s.renderMs.p50}), raf p50 ${s.rafMs.p50}ms, gpu ${s.gpuSyncMs.p50}ms, draws ${s.avg.draw}, tex binds ${s.avg.bindTexture}, objs ${r.census.total}, overdraw ${r.census.overdraw}x, scene ${r.sceneAtEnd} enemies ${r.enemiesAtEnd} [${((Date.now() - ts) / 1000).toFixed(0)}s]`,
        );
      } catch (e) {
        console.log(`FAILED: ${e.message.split("\n")[0]}`);
        results.push({
          id: sc.id,
          mode,
          error: String(e.message).split("\n")[0],
        });
      }
      flush();
    }
    await browser.close();
  }
} finally {
  try {
    process.kill(-server.pid, "SIGTERM");
  } catch {}
}
flush();
console.log(`wrote ${path.relative(root, file)}`);
process.exit(0);
