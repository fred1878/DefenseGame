import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import type { SaveGame } from "../src/core/save/saveTypes";

/**
 * Real-fight harness (@manual, driven by `npm run sim:fights`, see
 * docs/ECONOMY_SIM.md): replays sim starting saves in the real game with the
 * campaign wave running (`campaignWaves=1`) and a simple bot (auto-attack,
 * auto-cast, potions and bombs). Results are appended as JSON lines for
 * comparison with the power model's predicted win chance.
 *
 * Env: WIN_MODEL_SNAPSHOTS (snapshots JSON), WIN_MODEL_RESULTS (output
 * .jsonl), WIN_MODEL_REPEATS (fights per snapshot), WIN_MODEL_DATA_DIR
 * (optional folder of data JSON files served instead of /data/<name>.json,
 * e.g. candidate waves), WIN_MODEL_FULL_CAST=1 (full-cast bot, below),
 * WIN_MODEL_REALTIME=1 (old real-time loop instead of fixed steps, below),
 * WIN_MODEL_SEED (base random seed, default 1).
 *
 * Fixed steps (default): once Town has loaded, the browser's frame loop is
 * stopped and the fight is driven from the page in fixed 1/60 s game-time
 * steps, run headless (no rendering) as fast as the CPU allows. The bot acts
 * every 9 steps (150 ms of game time) and the trace is sampled every 60 steps
 * (one game second), and Math.random is seeded from night, tier and repeat,
 * so a fight no longer depends on how busy the machine is and replaying a
 * save gives the same fight. In real-time mode (the old harness) the game
 * runs at whatever frame rate the machine manages and the bot runs on a
 * wall-clock timer, so results change with machine load.
 */

type Snapshot = {
  id: string;
  night: number;
  tier: string;
  save: SaveGame;
  mode: "melee" | "ranged";
  strategy?: string;
  /** Per-snapshot data overrides folder; falls back to WIN_MODEL_DATA_DIR. */
  dataDir?: string;
};

const root = process.cwd();
const snapshotFile =
  process.env.WIN_MODEL_SNAPSHOTS ??
  path.join(root, "sim-output/win-model-snapshots.json");
const resultsFile =
  process.env.WIN_MODEL_RESULTS ??
  path.join(root, "sim-output/win-model-results.jsonl");
const snapshots: Snapshot[] = fs.existsSync(snapshotFile)
  ? (JSON.parse(fs.readFileSync(snapshotFile, "utf8")) as Snapshot[])
  : [];
const repeats = Number(process.env.WIN_MODEL_REPEATS ?? "1");
const dataDir = process.env.WIN_MODEL_DATA_DIR ?? "";
const fullCast = process.env.WIN_MODEL_FULL_CAST === "1";
/** WIN_MODEL_AUTO_ATTACK=0: HUD auto attack off, so only spells do damage. */
const autoAttack = process.env.WIN_MODEL_AUTO_ATTACK !== "0";
const fixedStep = process.env.WIN_MODEL_REALTIME !== "1";
const baseSeed = Number(process.env.WIN_MODEL_SEED ?? "1");
/**
 * One frame of game time in fixed-step mode (ms): 1/60 s, or
 * WIN_MODEL_STEP_MS to check how much the frame rate matters.
 */
const STEP_MS = Number(process.env.WIN_MODEL_STEP_MS ?? "0") || 1000 / 60;
/** WIN_MODEL_RENDER_EVERY=N: also render every N fixed steps (default never). */
const RENDER_EVERY = Number(process.env.WIN_MODEL_RENDER_EVERY ?? "0");
/** Bot interval in game ms (WIN_MODEL_BOT_MS, default 150). */
const BOT_MS = Number(process.env.WIN_MODEL_BOT_MS ?? "150");
const BOT_EVERY_STEPS = Math.max(1, Math.round(BOT_MS / STEP_MS));
const TRACE_EVERY_STEPS = Math.max(1, Math.round(1000 / STEP_MS));
/**
 * Fixed-step fights give up after this much game time; the row is written
 * with `timedOut: true` (not won).
 */
const MAX_GAME_MS =
  Number(process.env.WIN_MODEL_MAX_GAME_MS ?? "0") || 20 * 60_000;

/** Stable 32-bit seed for a night/tier/repeat (same for every variant). */
function fightSeed(snap: Snapshot, rep: number): number {
  let h = 2166136261 ^ baseSeed;
  for (const ch of `${snap.night}|${snap.tier}|${rep}`) {
    h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  }
  return h >>> 0;
}

/** Serve override data files (e.g. candidate waves.json) from a data dir. */
async function routeDataOverrides(page: Page, dir = dataDir): Promise<void> {
  if (!dir || !fs.existsSync(dir)) return;
  for (const file of fs.readdirSync(dir)) {
    if (!file.endsWith(".json")) continue;
    const body = fs.readFileSync(path.join(dir, file), "utf8");
    await page.route(`**/data/${file}*`, (route) =>
      route.fulfill({ body, contentType: "application/json" }),
    );
  }
}

async function waitForTown(page: Page): Promise<void> {
  await expect
    .poll(
      () =>
        page.evaluate(
          () =>
            window.__DEFENSEGAME_E2E__?.ready === true &&
            window.__DEFENSEGAME_E2E__?.scene === "Town" &&
            window.__DEFENSEGAME_E2E__?.assetsLoaded === true,
        ),
      // A cold 4-vCPU runner boots eight headless tabs for the first fights;
      // 60 s timed out there and dropped rows from the sample.
      { timeout: 120_000 },
    )
    .toBe(true);
}

async function bootCampaignNight(
  page: Page,
  save: SaveGame,
  seed: number | null,
  overridesDir = dataDir,
): Promise<void> {
  await routeDataOverrides(page, overridesDir);
  await page.goto("/?e2e=1&campaignWaves=1", { waitUntil: "networkidle" });
  await waitForTown(page);
  // Town keeps its own save copy, so persist the snapshot and reload.
  await page.evaluate((s) => window.__DEFENSEGAME_E2E__?.api?.setSave(s), save);
  await page.reload({ waitUntil: "networkidle" });
  await waitForTown(page);
  if (seed !== null) {
    // Fixed steps from here on: the night starts and loads under stepGame.
    // The Defense scene appears a frame or two after startNight: the fight
    // loop below steps into it and counts frames from the fight's first
    // frame, so the wait for the scene cannot shift where a replay starts.
    // Reset before the night starts: its first wave spawns on the first
    // Defense frame, and a reset after the scene appears dropped that body
    // from the per-enemy tally.
    await page.evaluate(
      ({ stepMs, seed, renderEvery }) => {
        const api = window.__DEFENSEGAME_E2E__?.api;
        api?.resetCombatTally();
        api?.resetEnemyTally();
        api?.startFixedStep(stepMs, seed, renderEvery);
        api?.startNight();
      },
      { stepMs: STEP_MS, seed, renderEvery: RENDER_EVERY },
    );
    return;
  }
  await page.evaluate(() => {
    const api = window.__DEFENSEGAME_E2E__?.api;
    api?.resetCombatTally();
    api?.resetEnemyTally();
    api?.startNight();
  });
  await expect
    .poll(
      () =>
        page.evaluate(
          () =>
            window.__DEFENSEGAME_E2E__?.scene === "Defense" &&
            window.__DEFENSEGAME_E2E__?.ready === true,
        ),
      { timeout: 30_000 },
    )
    .toBe(true);
}

/**
 * In-page bot, every 150 ms (game time with fixed steps): target the living
 * enemy nearest the north wall. Melee walks into it; ranged kites at 120–200px, stepping back north when
 * anything gets closer. Below 35% HP both back off toward the wall. Heals
 * need the player still, so under 70% HP the bot stops while a heal on the
 * auto-cast bar is ready, and it never moves during a heal. Drinks a potion
 * (Q) under 45% HP and throws a bomb (E) when 5+ enemies are within 160px.
 * Uses every ready gear active (Warbanner's Rally: heal + attack speed)
 * under 70% HP or with 5+ enemies within 160px.
 *
 * Full-cast mode (WIN_MODEL_FULL_CAST=1) finishes every cast: while a windup
 * or channel is running the bot holds still (no step, no retreat, so nothing
 * interrupts it), and when an auto-cast windup spell is ready with an enemy
 * close enough to target (60px melee, 200px ranged) it stops so auto-cast
 * can start it.
 *
 * Each row records the stepping ("fixed" or "realtime"), the seed and the
 * fight's game seconds. Real-time rows record the rendered frames per
 * second (fps) instead: on a busy machine the game runs fewer frames and
 * fights play out differently. Every row has the machine's 1-minute load
 * average (load1).
 *
 * With WIN_MODEL_AUTO_ATTACK=0 the bot turns the HUD auto attack off (the
 * game turns it on each night) and never taps attack, so the player makes
 * no weapon attacks; it still moves the same way.
 */
async function startBot(
  page: Page,
  mode: Snapshot["mode"],
  realtime: boolean,
): Promise<void> {
  await page.evaluate(
    ({ attackMode, fullCast, autoAttack, realtime }) => {
      const w = window as unknown as {
        __winModelBot?: number;
        __winModelBotTick?: () => void;
      };
      const isHeal = (id: string | null) =>
        id === "heal" || id === "flash_heal";
      const reach = attackMode === "melee" ? 60 : 200;
      // Heals need the player still (windup / channel): stop for a ready
      // one when hurt, never walk out of one. Full-cast also holds through
      // every cast and stops so a ready windup spell can start.
      const holdStill = (
        cast: { activeSpellId: string | null; readyWindupSpellIds: string[] },
        hpFrac: number,
        nearestDist: number,
      ): boolean => {
        if (isHeal(cast.activeSpellId)) return true;
        if (hpFrac < 0.7 && cast.readyWindupSpellIds.some(isHeal)) return true;
        if (!fullCast) return false;
        if (cast.activeSpellId) return true;
        return (
          hpFrac >= 0.35 &&
          cast.readyWindupSpellIds.length > 0 &&
          nearestDist < reach
        );
      };
      type Api = NonNullable<
        NonNullable<typeof window.__DEFENSEGAME_E2E__>["api"]
      >;
      const steer = (api: Api, dx: number, dy: number) => {
        const d = Math.hypot(dx, dy);
        if (d < 1) api.clearStick();
        else void api.setStick(dx / d, dy / d);
      };
      const distTo = (
        a: { x: number; y: number },
        b: { x: number; y: number },
      ) => Math.hypot(a.x - b.x, a.y - b.y);
      // Bot targets the enemy nearest the north wall, and the closest one.
      const pickTargets = (
        enemies: Array<{ x: number; y: number }>,
        me: { x: number; y: number },
      ) => {
        let target = enemies[0]!;
        let nearest = enemies[0]!;
        for (const e of enemies) {
          if (e.y < target.y) target = e;
          if (distTo(e, me) < distTo(nearest, me)) nearest = e;
        }
        return { target, nearest };
      };
      // Where to walk this tick (null = stand still).
      const stepTo = (
        me: { x: number; y: number },
        target: { x: number; y: number },
        nearest: { x: number; y: number },
        hpFrac: number,
      ): { dx: number; dy: number } | null => {
        const nearestDist = distTo(nearest, me);
        if (hpFrac < 0.35 && nearestDist < 160) {
          return { dx: me.x - nearest.x, dy: me.y - nearest.y - 60 };
        }
        if (attackMode === "melee") {
          if (distTo(target, me) < 40) return null;
          return { dx: target.x - me.x, dy: target.y - me.y };
        }
        if (nearestDist < 120) {
          return { dx: me.x - nearest.x, dy: me.y - nearest.y - 40 };
        }
        if (distTo(target, me) > 200) {
          return { dx: target.x - me.x, dy: target.y - me.y };
        }
        return null;
      };
      const syncSettings = (api: Api) => {
        if (api.getAttackMode() !== attackMode) api.setAttackMode(attackMode);
        if (api.getAutoAttackEnabled() !== autoAttack)
          api.setAutoAttackEnabled(autoAttack);
      };
      const driftHome = (api: Api, me: { x: number; y: number }) => {
        if (Math.hypot(me.x, me.y) < 30) api.clearStick();
        else steer(api, -me.x, -me.y);
      };
      // Potion / bomb / gear actives, then one step or a hold.
      const actAndStep = (
        api: Api,
        me: { x: number; y: number },
        enemies: Array<{ x: number; y: number }>,
        target: { x: number; y: number },
        nearest: { x: number; y: number },
        hpFrac: number,
      ) => {
        const press = (key: string) =>
          window.dispatchEvent(new KeyboardEvent("keydown", { key }));
        const crowded = enemies.filter((e) => distTo(e, me) < 160).length >= 5;
        if (hpFrac < 0.45) press("q");
        if (crowded) press("e");
        if (hpFrac < 0.7 || crowded) api.useReadyGearActives();
        const hold = holdStill(
          api.getSpellCastState(),
          hpFrac,
          distTo(nearest, me),
        );
        const step = hold ? null : stepTo(me, target, nearest, hpFrac);
        if (step) steer(api, step.dx, step.dy);
        else api.clearStick();
      };
      w.__winModelBotTick = () => {
        const api = window.__DEFENSEGAME_E2E__?.api;
        if (!api || window.__DEFENSEGAME_E2E__?.scene !== "Defense") return;
        syncSettings(api);
        const me = api.getPlayerPosition();
        const enemies = api.getLivingEnemyPositions();
        if (!enemies.length) return driftHome(api, me);
        const { target, nearest } = pickTargets(enemies, me);
        const hpFrac =
          api.getPlayerHp() / Math.max(1, api.getSave()?.player.hpMax ?? 100);
        actAndStep(api, me, enemies, target, nearest, hpFrac);
      };
      if (realtime)
        w.__winModelBot = window.setInterval(w.__winModelBotTick, 150);
    },
    { attackMode: mode, fullCast, autoAttack, realtime },
  );
}

/** What one fight left behind, whichever loop drove it. */
type NightOutcome = {
  last: { wall: number; hp: number; enemies: number };
  trace: number[][];
  gameSeconds: number;
  timedOut: boolean;
  endHp: { wall: number; hp: number } | null;
};

/**
 * Fixed steps: step Town into the night, then the bot every 150 ms of fight
 * time and a trace sample every fight second until Town is back. Frames are
 * counted from the fight's first frame, and the scene wait is inside this
 * loop: the old wait stepped a variable number of fight frames before the
 * bot started, so a replayed save began at a different frame with the
 * player idle and the same seed played a different fight.
 */
async function runFixedStepNight(page: Page): Promise<NightOutcome> {
  const out = await page.evaluate(
    async ({ botEvery, traceEvery, stepMs, maxGameMs }) => {
      // The e2e state object is replaced on updates: re-read it.
      const scene = () => window.__DEFENSEGAME_E2E__?.scene;
      const api = window.__DEFENSEGAME_E2E__?.api;
      const w = window as unknown as { __winModelBotTick?: () => void };
      const trace: number[][] = [];
      let last = { wall: 0, hp: 0, enemies: 0 };
      let steps = 0;
      let timedOut = false;
      let end = { wall: 0, hp: 0 };
      if (!api) return { trace, last, end, gameMs: 0, timedOut };
      const sample = () => {
        last = {
          wall: api.getDefenseWallHp(),
          hp: api.getPlayerHp(),
          enemies: api.getEnemyCount(),
        };
        trace.push([last.enemies, last.wall, last.hp]);
      };
      // Fight frames from the first Defense frame: bot and trace on the
      // fight's own schedule (same night/tier/repeat gives the same frames).
      const fight = async () => {
        // The tallies are reset before the night starts (bootCampaignNight):
        // its first body spawns on the first Defense frame.
        sample();
        while (scene() === "Defense") {
          if (steps * stepMs > maxGameMs) {
            timedOut = true;
            break;
          }
          if (steps % traceEvery === 0 && steps > 0) sample();
          if (steps % botEvery === 0) {
            w.__winModelBotTick?.();
          }
          // HP right before the night ends (shows wall vs player loss).
          end = { wall: api.getDefenseWallHp(), hp: api.getPlayerHp() };
          api.stepGame(1);
          steps += 1;
          // Let promises and events run now and then (fixed fight frames).
          if (steps % (botEvery * 4) === 0) {
            await new Promise((r) => setTimeout(r, 0));
          }
        }
      };
      // Town hands over to the Defense scene in a frame or two: step it out
      // before fight frame 0 (those frames do not touch the fight's state).
      for (let i = 0; i < 600 && scene() === "Town"; i++) {
        api.stepGame(1);
        await new Promise((r) => setTimeout(r, 0));
      }
      if (scene() === "Defense") await fight();
      return { trace, last, end, gameMs: steps * stepMs, timedOut };
    },
    {
      botEvery: BOT_EVERY_STEPS,
      traceEvery: TRACE_EVERY_STEPS,
      stepMs: STEP_MS,
      maxGameMs: MAX_GAME_MS,
    },
  );
  return {
    last: out.last,
    trace: out.trace,
    gameSeconds: out.gameMs / 1000,
    timedOut: out.timedOut,
    endHp: out.end,
  };
}

/** Old real-time loop: rendered frames per second, sampled once a second. */
async function runRealtimeNight(page: Page): Promise<NightOutcome> {
  await page.evaluate(() => {
    const w = window as unknown as { __winModelFrames?: number };
    w.__winModelFrames = 0;
    const tick = () => {
      w.__winModelFrames = (w.__winModelFrames ?? 0) + 1;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  const last = { wall: 0, hp: 0, enemies: 0 };
  const trace: number[][] = [];
  const deadline = Date.now() + 7 * 60_000;
  for (;;) {
    const st = await page.evaluate(() => {
      const g = window.__DEFENSEGAME_E2E__;
      const api = g?.api;
      return {
        scene: g?.scene,
        wall: api?.getDefenseWallHp() ?? 0,
        hp: api?.getPlayerHp() ?? 0,
        enemies: api?.getEnemyCount() ?? 0,
      };
    });
    if (st.scene === "Town") break;
    last.wall = st.wall;
    last.hp = st.hp;
    last.enemies = st.enemies;
    trace.push([st.enemies, st.wall, st.hp]);
    expect(Date.now()).toBeLessThan(deadline);
    await page.waitForTimeout(1000);
  }
  return { last, trace, gameSeconds: 0, timedOut: false, endHp: null };
}

/** Post-fight save, combat tally, spell tally and rendered frames. */
async function readFightTallies(page: Page) {
  const after = await page.evaluate(
    () => window.__DEFENSEGAME_E2E__?.api?.getSave() ?? null,
  );
  const tally = await page.evaluate(
    () => window.__DEFENSEGAME_E2E__?.api?.getCombatTally() ?? {},
  );
  const cast = await page.evaluate(
    () =>
      window.__DEFENSEGAME_E2E__?.api?.getCastTally() ?? {
        casts: {},
        healed: 0,
        bySource: {},
        taken: { damage: 0, hits: 0, blocked: 0 },
      },
  );
  const enemies = await page.evaluate(
    () => window.__DEFENSEGAME_E2E__?.api?.getEnemyTally() ?? {},
  );
  const frames = await page.evaluate(
    () =>
      (window as unknown as { __winModelFrames?: number }).__winModelFrames ??
      0,
  );
  return { after, tally, cast, enemies, frames };
}

/** One fight: boot, run the night, read the tallies, build the result row. */
async function runFight(page: Page, snap: Snapshot, rep: number) {
  const start = Date.now();
  const seed = fixedStep ? fightSeed(snap, rep) : null;
  await bootCampaignNight(page, snap.save, seed, snap.dataDir);
  await startBot(page, snap.mode, !fixedStep);
  const outcome = fixedStep
    ? await runFixedStepNight(page)
    : await runRealtimeNight(page);
  const { after, tally, cast, enemies, frames } = await readFightTallies(page);
  const seconds = (Date.now() - start) / 1000;
  const won = (after?.night ?? 0) > snap.night;
  return {
    id: snap.id,
    night: snap.night,
    tier: snap.tier,
    mode: snap.mode,
    rep,
    won,
    lastWallHp: outcome.last.wall,
    lastPlayerHp: outcome.last.hp,
    lastEnemies: outcome.last.enemies,
    // Fixed steps: the night was still running after MAX_GAME_MS (e.g.
    // an enemy the bot cannot reach); counted as not won.
    timedOut: outcome.timedOut,
    // Fixed steps: wall / player HP on the night's last frame.
    endWallHp: outcome.endHp ? Math.round(outcome.endHp.wall) : null,
    endPlayerHp: outcome.endHp ? Math.round(outcome.endHp.hp) : null,
    tally,
    casts: cast.casts,
    healed: Math.round(cast.healed),
    bySource: cast.bySource,
    taken: cast.taken,
    enemies,
    bar: snap.save.spellBar.slots.filter(Boolean),
    strategy: snap.strategy ?? "balanced",
    bot: fullCast ? "full-cast" : "default",
    autoAttack,
    seconds: Math.round(seconds),
    stepping: fixedStep ? "fixed" : "realtime",
    seed,
    gameSeconds: fixedStep ? Math.round(outcome.gameSeconds * 10) / 10 : null,
    fps: fixedStep ? null : Math.round(frames / Math.max(1, seconds)),
    load1: Math.round((os.loadavg()[0] ?? 0) * 10) / 10,
    trace: outcome.trace,
  };
}

test.describe("win model validation @manual", () => {
  test.describe.configure({ mode: "parallel" });
  test.skip(snapshots.length === 0, `no snapshots at ${snapshotFile}`);

  for (const snap of snapshots) {
    for (let rep = 1; rep <= repeats; rep++) {
      test(`${snap.id} #${rep}`, async ({ page }) => {
        const row = await runFight(page, snap, rep);
        fs.appendFileSync(resultsFile, `${JSON.stringify(row)}\n`);
      });
    }
  }
});
