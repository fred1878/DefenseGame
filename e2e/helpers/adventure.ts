import { expect, type Page } from "@playwright/test";
import {
  resolveSettledTapTarget,
  tapCanvas,
  tapGameButton,
  waitForTapTargets,
} from "./touch";

/** Adventure lazy-load can exceed 20s on CI; wait for the HUD or an ended run. */
export async function waitForAdventureActive(
  page: Page,
  timeoutMs = 90_000,
): Promise<"active" | "ended"> {
  return page.evaluate(async (timeout) => {
    const api = window.__DEFENSEGAME_E2E__?.api;
    const start = performance.now();
    let seenActive = false;
    while (performance.now() - start < timeout) {
      const targets = api?.getUiTapTargets() ?? {};
      const hasHud =
        targets["adventure-flee"] != null &&
        targets["adventure-attack"] != null;
      const runActive = api?.getSave()?.day?.activeRun != null;
      if (hasHud && runActive) return "active";
      if (hasHud || runActive) seenActive = true;
      // A short outing can win or lose while the HUD is still loading.
      if (seenActive && !runActive) return "ended";
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw new Error("Timed out waiting for the adventure run to become active");
  }, timeoutMs);
}

export type AdventureTapOutcome = "tapped" | "run-ended";

/**
 * Tap an Adventure HUD control, but stop if the run ends first. Targets settle
 * on two stable reads (same as `tapGameButton`); `tapLastIfUnsettled` taps the
 * last on-screen spot when CI WebGL jitter never fully settles.
 */
export async function tapAdventureButton(
  page: Page,
  testId: string,
  {
    timeoutMs = 60_000,
    tapLastIfUnsettled = false,
  }: { timeoutMs?: number; tapLastIfUnsettled?: boolean } = {},
): Promise<AdventureTapOutcome> {
  const runActive = await page.evaluate(
    () => window.__DEFENSEGAME_E2E__?.api?.getSave()?.day?.activeRun != null,
  );
  if (!runActive) return "run-ended";

  let live: { x: number; y: number };
  try {
    live = await resolveSettledTapTarget(page, testId, {
      timeout: timeoutMs,
      tapLastIfUnsettled,
    });
  } catch (err) {
    const ended = await page.evaluate(
      () => window.__DEFENSEGAME_E2E__?.api?.getSave()?.day?.activeRun == null,
    );
    if (ended) return "run-ended";
    throw err;
  }

  const stillActive = await page.evaluate(
    () => window.__DEFENSEGAME_E2E__?.api?.getSave()?.day?.activeRun != null,
  );
  if (!stillActive) return "run-ended";
  await tapCanvas(page, live.x, live.y);
  return "tapped";
}

/** Tap Flee at first sight; the run may end on its own first. */
export async function fleeAdventure(page: Page): Promise<AdventureTapOutcome> {
  return tapAdventureButton(page, "adventure-flee", {
    tapLastIfUnsettled: true,
  });
}

async function waitForTownReady(page: Page, timeoutMs = 60_000): Promise<void> {
  await expect
    .poll(
      async () =>
        page.evaluate(() => {
          const s = window.__DEFENSEGAME_E2E__;
          return s?.scene === "Town" && s.ready === true;
        }),
      { timeout: timeoutMs },
    )
    .toBe(true);
}

/** A late Adventure Attack tap can land on Town Gear; close that panel if it opened. */
export async function closeGearIfOpen(page: Page): Promise<void> {
  const open = await page.evaluate(() => {
    const targets = window.__DEFENSEGAME_E2E__?.api?.getUiTapTargets() ?? {};
    return targets["inv-close"] != null;
  });
  if (open) await tapGameButton(page, "inv-close");
}

/** Open the planner from the gallows square and commit mist_hunt into Adventure. */
export async function commitMistHuntFromPlanner(page: Page): Promise<void> {
  await waitForTownReady(page);
  await closeGearIfOpen(page);
  await tapGameButton(page, "town-building-town_special_gallows_square", {
    timeout: 60_000,
    tapLastIfUnsettled: true,
  });
  await waitForTapTargets(
    page,
    ["day-planner-overlay", "day-tab-activities"],
    90_000,
  );
  await tapGameButton(page, "day-tab-activities", {
    timeout: 60_000,
    tapLastIfUnsettled: true,
  });
  await waitForTapTargets(page, ["day-activity-commit-mist_hunt"], 90_000);
  await tapGameButton(page, "day-activity-commit-mist_hunt", {
    timeout: 60_000,
    tapLastIfUnsettled: true,
  });
  await waitForAdventureActive(page);
}

export async function tapAdventureIfPresent(
  page: Page,
  testId: string,
): Promise<AdventureTapOutcome | "absent"> {
  const has = await page.evaluate((id) => {
    const targets = window.__DEFENSEGAME_E2E__?.api?.getUiTapTargets() ?? {};
    return targets[id] !== undefined;
  }, testId);
  if (!has) {
    // Objective buttons only show while the hero stands near their spot, so
    // walk (teleport) the hero onto the spot and look again.
    if (!(await standOnInteractionSpot(page, testId))) return "absent";
    const shown = await page
      .waitForFunction(
        (id) =>
          window.__DEFENSEGAME_E2E__?.api?.getUiTapTargets()?.[id] !==
          undefined,
        testId,
        { timeout: 3_000 },
      )
      .then(
        () => true,
        () => false,
      );
    if (!shown) return "absent";
  }
  return tapAdventureButton(page, testId, { tapLastIfUnsettled: true });
}

/**
 * Move the hero onto the map marker of an objective interaction named by its
 * button id (`adventure-use-<kind>-<id>`). Returns false when the spot is not
 * on the current map.
 */
async function standOnInteractionSpot(
  page: Page,
  testId: string,
): Promise<boolean> {
  if (!testId.startsWith("adventure-use-")) return false;
  const spotId = testId.replace(
    "adventure-use-",
    "adventure-interaction-spot-",
  );
  const spot = await page.evaluate((id) => {
    type Obj = {
      active?: boolean;
      x: number;
      y: number;
      getData?: (key: string) => unknown;
      list?: Obj[];
    };
    const scene = (
      window as unknown as {
        __DEFENSEGAME_GAME__?: {
          scene?: { getScene: (key: string) => unknown };
        };
      }
    ).__DEFENSEGAME_GAME__?.scene?.getScene("Adventure") as {
      sys?: { isActive: () => boolean };
      children?: { list: Obj[] };
    } | null;
    if (!scene?.sys?.isActive() || !scene.children) return null;
    const find = (objects: Obj[]): Obj | undefined => {
      for (const obj of objects) {
        if (obj.active !== false && obj.getData?.("testid") === id) return obj;
        const nested = obj.list ? find(obj.list) : undefined;
        if (nested) return nested;
      }
      return undefined;
    };
    const found = find(scene.children.list);
    if (!found) return null;
    return { x: found.x, y: found.y };
  }, spotId);
  if (!spot) return false;
  await page.evaluate(({ x, y }) => {
    window.__DEFENSEGAME_E2E__?.api?.setPlayerPosition(x, y);
  }, spot);
  return true;
}

/** Melee reach on adventure maps is short; stand this close before swinging. */
const ADVENTURE_ENGAGE_PX = 72;

/**
 * Put the hero next to the nearest living adventure enemy. Large maps use
 * actorScale 0.5, so a bruiser can take a minute to walk in; CI frame time
 * stretches that further and the outing then hits the 180s attack loop.
 * The fight itself still has to kill every group.
 */
async function closeOnNearestAdventureEnemy(page: Page): Promise<void> {
  await page.evaluate((engagePx) => {
    const api = window.__DEFENSEGAME_E2E__?.api;
    if (!api) return;
    const enemies = api.getLivingEnemyPositions();
    if (enemies.length === 0) return;
    const player = api.getPlayerPosition();
    let nearest = enemies[0]!;
    let best = Math.hypot(nearest.x - player.x, nearest.y - player.y);
    for (const enemy of enemies) {
      const d = Math.hypot(enemy.x - player.x, enemy.y - player.y);
      if (d < best) {
        best = d;
        nearest = enemy;
      }
    }
    if (best <= engagePx) return;
    const dx = player.x - nearest.x;
    const dy = player.y - nearest.y;
    const len = Math.hypot(dx, dy) || 1;
    api.setPlayerPosition(
      nearest.x + (dx / len) * (engagePx * 0.45),
      nearest.y + (dy / len) * (engagePx * 0.45),
    );
  }, ADVENTURE_ENGAGE_PX);
}

/** Tap objective controls, returning true if the run finished mid-tap. */
async function tapObjectivesOrEnded(
  page: Page,
  ids: string[],
): Promise<boolean> {
  for (const id of ids) {
    if ((await tapAdventureIfPresent(page, id)) === "run-ended") return true;
  }
  return false;
}

/** A stray tap can open Pause and hide the combat HUD until Resume. */
async function resumeAdventureIfPaused(page: Page): Promise<boolean> {
  const paused = await page.evaluate(() => {
    const targets = window.__DEFENSEGAME_E2E__?.api?.getUiTapTargets() ?? {};
    return targets["adventure-resume"] != null;
  });
  if (!paused) return false;
  await tapAdventureButton(page, "adventure-resume", {
    tapLastIfUnsettled: true,
    timeoutMs: 4_000,
  });
  return true;
}

/**
 * Attack taps sit next to the Auto plate. A missed tap can turn auto-attack
 * off, and the outing then stalls with living enemies. The win path wants
 * auto-attack on; specs that need it off do that themselves.
 */
async function ensureAdventureAutoAttack(page: Page): Promise<void> {
  await page.evaluate(() => {
    const api = window.__DEFENSEGAME_E2E__?.api;
    if (api?.getSave()?.day?.activeRun == null) return;
    if (api.getAutoAttackEnabled() === false) api.setAutoAttackEnabled(true);
  });
}

async function readAdventureStallState(page: Page): Promise<string> {
  return page.evaluate(() => {
    const api = window.__DEFENSEGAME_E2E__?.api;
    const targets = api?.getUiTapTargets() ?? {};
    return JSON.stringify({
      scene: window.__DEFENSEGAME_E2E__?.scene ?? null,
      run: api?.getSave()?.day?.activeRun != null,
      auto: api?.getAutoAttackEnabled() ?? null,
      hps: api?.getLivingEnemyHps() ?? [],
      targets: Object.keys(targets).sort(),
    });
  });
}

/** Tap the attack button, returning "ended" if the run finished mid-tap. */
async function tapAttackOrEnded(page: Page): Promise<"ended" | "ok"> {
  try {
    if (
      (await tapAdventureButton(page, "adventure-attack", {
        tapLastIfUnsettled: true,
        timeoutMs: 4_000,
      })) === "run-ended"
    ) {
      return "ended";
    }
    return "ok";
  } catch (err) {
    const ended = await page.evaluate(
      () => window.__DEFENSEGAME_E2E__?.api?.getSave()?.day?.activeRun == null,
    );
    if (ended) return "ended";
    // The Attack control can vanish for a swing. The outer loop retries.
    if (
      err instanceof Error &&
      /never appeared|did not settle|vanished/.test(err.message)
    ) {
      return "ok";
    }
    throw err;
  }
}

/** Snapshot of combat/UI that an Attack tap is expected to change. */
async function readAdventureCombatSignature(
  page: Page,
  objectiveTapIds: string[],
): Promise<string> {
  return page.evaluate((objIds) => {
    const api = window.__DEFENSEGAME_E2E__?.api;
    const targets = api?.getUiTapTargets() ?? {};
    const hps = api?.getLivingEnemyHps?.() ?? [];
    return JSON.stringify({
      ended: api?.getSave()?.day?.activeRun == null,
      continue: targets["adventure-travel-continue"] != null,
      attack: targets["adventure-attack"] != null,
      objs: objIds.some((id) => targets[id] != null),
      enemies: hps.length,
      hps,
    });
  }, objectiveTapIds);
}

const ATTACK_RETRY_MS = 1_500;

/**
 * After an Attack tap, wait until combat or the HUD moves. The baseline is
 * captured *before* the tap so an immediate hit is not missed, and enemy HP
 * counts even when the swing did not kill. A tap during a swing is rejected,
 * so Attack is retried about every 1.5s while the button is still up.
 */
async function waitForAdventureAttackProgress(
  page: Page,
  objectiveTapIds: string[],
  before: string,
  timeoutMs = 45_000,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let nextRetryAt = Date.now() + ATTACK_RETRY_MS;
  while (Date.now() < deadline) {
    const now = await readAdventureCombatSignature(page, objectiveTapIds);
    if (now !== before) return;
    const ended = await page.evaluate(
      () => window.__DEFENSEGAME_E2E__?.api?.getSave()?.day?.activeRun == null,
    );
    if (ended) return;
    const paused = await page.evaluate(() => {
      const targets = window.__DEFENSEGAME_E2E__?.api?.getUiTapTargets() ?? {};
      return targets["adventure-resume"] != null;
    });
    if (paused) return;
    if (Date.now() >= nextRetryAt) {
      await ensureAdventureAutoAttack(page);
      const attackUp = await page.evaluate(() => {
        const targets =
          window.__DEFENSEGAME_E2E__?.api?.getUiTapTargets() ?? {};
        return targets["adventure-attack"] != null;
      });
      if (attackUp) {
        if ((await tapAttackOrEnded(page)) === "ended") return;
      }
      nextRetryAt = Date.now() + ATTACK_RETRY_MS;
    }
    await page.waitForTimeout(50);
  }
}

type AdventureHudState = {
  adventure: boolean;
  continue: boolean;
  attack: boolean;
};

async function readAdventureHudState(page: Page): Promise<AdventureHudState> {
  return page.evaluate(() => {
    const s = window.__DEFENSEGAME_E2E__;
    const api = s?.api;
    const targets = api?.getUiTapTargets() ?? {};
    const runActive = api?.getSave()?.day?.activeRun != null;
    return {
      // Town can stay published under an outing, so the run and HUD decide.
      adventure:
        s?.scene === "Adventure" ||
        runActive ||
        targets["adventure-attack"] != null ||
        targets["adventure-travel-continue"] != null ||
        targets["adventure-flee"] != null,
      continue: targets["adventure-travel-continue"] != null,
      attack: targets["adventure-attack"] != null,
    };
  });
}

/** One loop of `attackUntilTown`: tap objectives/travel/attack when visible. */
async function advanceAdventureRun(
  page: Page,
  objectiveTapIds: string[],
  deadline: number,
): Promise<"run-ended" | "loop"> {
  if (await resumeAdventureIfPaused(page)) return "loop";
  await ensureAdventureAutoAttack(page);
  if (await tapObjectivesOrEnded(page, objectiveTapIds)) return "run-ended";

  const state = await readAdventureHudState(page);
  if (!state.adventure) {
    await page.waitForTimeout(100);
    return "loop";
  }
  if (state.continue) {
    if (
      (await tapAdventureButton(page, "adventure-travel-continue", {
        tapLastIfUnsettled: true,
        timeoutMs: 8_000,
      })) === "run-ended"
    ) {
      return "run-ended";
    }
    const stillTraveling = await page.evaluate(() => {
      const targets = window.__DEFENSEGAME_E2E__?.api?.getUiTapTargets() ?? {};
      return targets["adventure-travel-continue"] != null;
    });
    // A missed Continue tap leaves the card up. Retry instead of waiting
    // out the next leg's boot timeout.
    if (stillTraveling) return "loop";
    await waitForAdventureActive(page);
    return "loop";
  }
  if (state.attack) {
    await closeOnNearestAdventureEnemy(page);
    const living = await page.evaluate(
      () => window.__DEFENSEGAME_E2E__?.api?.getLivingEnemyHps() ?? [],
    );
    // Delayed groups (mist_hunt's 20s lantern wave) leave Attack up with no
    // targets. Poll instead of waiting out the 45s swing-progress timeout.
    if (living.length === 0) {
      await page.waitForTimeout(100);
      return "loop";
    }
    const before = await readAdventureCombatSignature(page, objectiveTapIds);
    if ((await tapAttackOrEnded(page)) === "ended") return "run-ended";
    await waitForAdventureAttackProgress(
      page,
      objectiveTapIds,
      before,
      Math.min(45_000, Math.max(0, deadline - Date.now())),
    );
    return "loop";
  }
  await page.waitForTimeout(100);
  return "loop";
}

/**
 * Fight, travel, and tap objectives until the committed day outing ends.
 * E2E may report `scene === "Town"` while Adventure is active (Town stays
 * running underneath), so completion is `day.activeRun` cleared, not scene key.
 */
export async function attackUntilTown(
  page: Page,
  timeoutMs = 180_000,
  objectiveTapIds: string[] = [],
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const activeRun = await page.evaluate(
      () => window.__DEFENSEGAME_E2E__?.api?.getSave()?.day?.activeRun,
    );
    if (activeRun == null) {
      await waitForTownReady(page);
      await closeGearIfOpen(page);
      return;
    }
    if (
      (await advanceAdventureRun(page, objectiveTapIds, deadline)) ===
      "run-ended"
    ) {
      return;
    }
  }
  const stall = await readAdventureStallState(page);
  throw new Error(`Timed out waiting for adventure run to finish: ${stall}`);
}

export async function waitForActiveRunCleared(
  page: Page,
  timeoutMs = 60_000,
): Promise<void> {
  await expect
    .poll(
      async () =>
        page.evaluate(
          () =>
            window.__DEFENSEGAME_E2E__?.api?.getSave()?.day?.activeRun == null,
        ),
      { timeout: timeoutMs },
    )
    .toBe(true);
}
