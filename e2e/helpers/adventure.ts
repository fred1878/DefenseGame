import { expect, type Page } from "@playwright/test";
import { tapCanvas, tapGameButton, waitForTapTargets } from "./touch";

/** Adventure HUD targets can jitter sub-pixel on CI WebGL; tap the last spot if it never settles. */
const ADVENTURE_SETTLE_MS = 1_500;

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

type AdventureTapPoint = { x: number; y: number };

type AdventureTapPollResult = {
  pt: AdventureTapPoint | null;
  ended: boolean;
};

/** Runs inside the browser: poll for a tap target, honoring run-end. */
async function pollAdventureTap(args: {
  id: string;
  timeout: number;
  settle: number;
}): Promise<AdventureTapPollResult> {
  const { id, timeout, settle } = args;
  type Point = { x: number; y: number };
  const snap = (p: Point) => ({ x: Math.round(p.x), y: Math.round(p.y) });
  const read = (): Point | null =>
    window.__DEFENSEGAME_E2E__?.api?.getUiTapTargets()?.[id] ?? null;
  const runActive = () =>
    window.__DEFENSEGAME_E2E__?.api?.getSave()?.day?.activeRun != null;
  const start = performance.now();
  let lastSnap: Point | null = null;
  let lastSeen: Point | null = null;
  while (performance.now() - start < timeout) {
    if (!runActive()) return { pt: null, ended: true };
    const pt = read();
    if (pt) {
      lastSeen = pt;
      const sn = snap(pt);
      if (lastSnap && sn.x === lastSnap.x && sn.y === lastSnap.y) {
        return { pt, ended: false };
      }
      lastSnap = sn;
      if (performance.now() - start >= settle) {
        return { pt, ended: false };
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  if (!runActive()) return { pt: null, ended: true };
  if (lastSeen) return { pt: lastSeen, ended: false };
  throw new Error(
    `adventure tap target "${id}" never appeared within ${timeout} ms`,
  );
}

/**
 * Tap an Adventure HUD control, but stop if the run ends first. The HUD can
 * jitter on CI WebGL; after `settleMs` without a steady spot, tap the last
 * seen spot. If the outing ends while we wait (auto-attack win or hero death),
 * return "run-ended" and do not tap a stale position on the Town screen.
 */
export async function tapAdventureButton(
  page: Page,
  testId: string,
  { timeoutMs = 60_000, settleMs = ADVENTURE_SETTLE_MS } = {},
): Promise<AdventureTapOutcome> {
  const res = await page.evaluate(pollAdventureTap, {
    id: testId,
    timeout: timeoutMs,
    settle: settleMs,
  });
  if (!res.pt) return "run-ended";
  // Recheck right before the tap: the run may end during the round trip.
  const stillActive = await page.evaluate(
    () => window.__DEFENSEGAME_E2E__?.api?.getSave()?.day?.activeRun != null,
  );
  if (!stillActive) return "run-ended";
  await tapCanvas(page, res.pt.x, res.pt.y);
  return "tapped";
}

/** Tap Flee at first sight; the run may end on its own first. */
export async function fleeAdventure(page: Page): Promise<AdventureTapOutcome> {
  return tapAdventureButton(page, "adventure-flee", { settleMs: 0 });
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
  if (!has) return "absent";
  return tapAdventureButton(page, testId);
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

/** Tap the attack button, returning "ended" if the run finished mid-tap. */
async function tapAttackOrEnded(page: Page): Promise<"ended" | "ok"> {
  try {
    if ((await tapAdventureButton(page, "adventure-attack")) === "run-ended") {
      return "ended";
    }
    return "ok";
  } catch (err) {
    const ended = await page.evaluate(
      () => window.__DEFENSEGAME_E2E__?.api?.getSave()?.day?.activeRun == null,
    );
    if (ended) return "ended";
    throw err;
  }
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

    if (await tapObjectivesOrEnded(page, objectiveTapIds)) return;

    const state = await page.evaluate(() => {
      const s = window.__DEFENSEGAME_E2E__;
      const targets = s?.api?.getUiTapTargets() ?? {};
      return {
        adventure: s?.scene === "Adventure",
        continue: targets["adventure-travel-continue"] != null,
        attack: targets["adventure-attack"] != null,
      };
    });

    if (!state.adventure) {
      await page.waitForTimeout(100);
      continue;
    }
    if (state.continue) {
      if (
        (await tapAdventureButton(page, "adventure-travel-continue")) ===
        "run-ended"
      ) {
        return;
      }
      await waitForAdventureActive(page);
      continue;
    }
    if (state.attack) {
      // The fight can end on its own while the attack tap waits to settle.
      if ((await tapAttackOrEnded(page)) === "ended") return;
      await page.waitForTimeout(150);
      continue;
    }
    await page.waitForTimeout(100);
  }
  throw new Error("Timed out waiting for adventure run to finish");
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
