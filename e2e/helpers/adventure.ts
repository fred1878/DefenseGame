import { expect, type Page } from "@playwright/test";
import { tapGameButton, waitForTapTargets } from "./touch";

/** Adventure HUD targets can jitter sub-pixel on CI WebGL; allow longer settle. */
const adventureTap = { timeout: 60_000, tapLastIfUnsettled: true } as const;

/** Adventure lazy-load can exceed 20s on CI; wait for scene or attack targets. */
export async function waitForAdventureActive(
  page: Page,
  timeoutMs = 90_000,
): Promise<void> {
  await expect
    .poll(
      async () =>
        page.evaluate(() => {
          const s = window.__DEFENSEGAME_E2E__;
          if (s?.scene === "Adventure" && s.ready === true) return true;
          const targets = s?.api?.getUiTapTargets() ?? {};
          return targets["adventure-attack"] != null;
        }),
      { timeout: timeoutMs },
    )
    .toBe(true);
  await waitForTapTargets(page, ["adventure-flee", "adventure-attack"], 60_000);
}

/** Open the planner from the gallows square and commit mist_hunt into Adventure. */
export async function commitMistHuntFromPlanner(page: Page): Promise<void> {
  await tapGameButton(
    page,
    "town-building-town_special_gallows_square",
    adventureTap,
  );
  await waitForTapTargets(
    page,
    ["day-planner-overlay", "day-tab-activities"],
    90_000,
  );
  await tapGameButton(page, "day-tab-activities", adventureTap);
  await waitForTapTargets(page, ["day-activity-commit-mist_hunt"], 90_000);
  await tapGameButton(page, "day-activity-commit-mist_hunt", adventureTap);
  await waitForAdventureActive(page);
}

export async function tapAdventureIfPresent(
  page: Page,
  testId: string,
): Promise<void> {
  const has = await page.evaluate((id) => {
    const targets = window.__DEFENSEGAME_E2E__?.api?.getUiTapTargets() ?? {};
    return targets[id] !== undefined;
  }, testId);
  if (has) await tapGameButton(page, testId, adventureTap);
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
    if (activeRun == null) return;

    for (const id of objectiveTapIds) {
      await tapAdventureIfPresent(page, id);
    }

    const state = await page.evaluate(() => {
      const targets = window.__DEFENSEGAME_E2E__?.api?.getUiTapTargets() ?? {};
      return {
        continue: targets["adventure-travel-continue"] != null,
        attack: targets["adventure-attack"] != null,
      };
    });

    if (state.continue) {
      await tapGameButton(page, "adventure-travel-continue", adventureTap);
      await waitForAdventureActive(page);
      continue;
    }
    if (state.attack) {
      await tapGameButton(page, "adventure-attack", adventureTap);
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
