/**
 * Page setup shared by the perf drivers in this folder: the preview server for
 * an E2E build, the Chromium boot that waits for Town with the render probe
 * attached, and the god-mode hold that keeps a night running while it records.
 *
 * Used by `render-audit.mjs` and `damage-numbers-on-off.mjs`; nothing here
 * ships.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const PROBE_SCRIPT = fs.readFileSync(
  path.join(root, "scripts/perf/renderProbe.js"),
  "utf8",
);

/** Poll a page until `fn` returns true; the drivers want 100 ms polling. */
export async function waitFor(page, fn, arg, timeout = 45_000) {
  await page.waitForFunction(fn, arg, { timeout, polling: 100 });
}

/**
 * Start `vite preview` over an E2E build and resolve once it answers on `port`.
 * The child is detached: stop it with `process.kill(-child.pid, "SIGTERM")`.
 */
export function startPreviewServer({ port, dist }) {
  const child = spawn(
    "npx",
    [
      "vite",
      "preview",
      "--port",
      String(port),
      "--strictPort",
      "--host",
      "127.0.0.1",
      ...(dist ? ["--outDir", dist] : []),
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
      if (String(d).includes(String(port))) {
        clearTimeout(to);
        resolve(child);
      }
    });
    child.on("exit", (c) => reject(new Error(`preview exited ${c}`)));
  });
}

/** Seeded Math.random so spawns, tiles and FX jitter repeat run to run. */
function seedRandom() {
  let a = 1234;
  Math.random = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Open the game in a fresh context and wait until Town is interactive with
 * `window.__PERF__` attached to the Phaser game. `query` is appended to the
 * `?e2e=1` boot URL (`&dmgNum=1`, a scenario's own params).
 *
 * Returns the context (close it to end the run) and the renderer description.
 */
export async function bootGamePage(
  browser,
  {
    base,
    query = "",
    mode = "webgl",
    sync = false,
    throttle = 0,
    seed = true,
    viewport = { width: 540, height: 1200 },
    deviceScaleFactor = 1,
  } = {},
) {
  if (!base)
    throw new Error("bootGamePage needs the base URL of the preview server");
  const ctx = await browser.newContext({ viewport, deviceScaleFactor });
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    localStorage.removeItem("defensegame-e2e-save");
    for (let i = 0; i < 5; i++)
      localStorage.removeItem(`defensegame-e2e-save-slot-${i}`);
  });
  await page.addInitScript(
    `window.__PERF_FORCE_CANVAS__ = ${mode === "canvas"}; window.__PERF_SYNC__ = ${!!sync};`,
  );
  await page.addInitScript(PROBE_SCRIPT);
  if (throttle) {
    const cdp = await ctx.newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", {
      rate: Number(throttle),
    });
  }
  if (seed) await page.addInitScript(seedRandom);
  await page.goto(`${base}/?e2e=1${query}`, { waitUntil: "networkidle" });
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
  return { ctx, page, renderer };
}

/** Hold a night open: wall and hero stay up, the spawn plan never completes. */
export async function keepNightAlive(page) {
  await page.evaluate(() => {
    const a = window.__DEFENSEGAME_E2E__.api;
    a.setGodMode(true);
    a.setManualReturnToTown(true);
    // The E2E god-mode flag is not read by combat, so top the hero up directly
    // too and the defeat modal never covers the recording.
    const d = window.__DEFENSEGAME_GAME__.scene.getScene("Defense");
    const tick = () => {
      if (!d.run) return;
      d.run.wallHp = 1e9;
      d.run.spawnPlanComplete = false;
      const dmg = d.run.player?.damageable;
      if (dmg) dmg.hp = dmg.maxHp;
    };
    tick();
    d.events.on("preupdate", tick);
  });
}
