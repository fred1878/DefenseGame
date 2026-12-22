import { expect, type Page } from "@playwright/test";
import { tapGameButton, waitForTapTargets } from "./touch";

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
  await waitForTapTargets(page, ["adventure-flee", "adventure-attack"]);
}

export async function tapAdventureIfPresent(
  page: Page,
  testId: string,
): Promise<void> {
  const has = await page.evaluate((id) => {
    const targets = window.__DEFENSEGAME_E2E__?.api?.getUiTapTargets() ?? {};
    return targets[id] !== undefined;
  }, testId);
  if (has) await tapGameButton(page, testId);
}

export async function attackUntilTown(
  page: Page,
  timeoutMs = 120_000,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const scene = await page.evaluate(() => window.__DEFENSEGAME_E2E__?.scene);
    if (scene === "Town") return;
    const hasAttack = await page.evaluate(
      () =>
        window.__DEFENSEGAME_E2E__?.api?.getUiTapTargets()[
          "adventure-attack"
        ] != null,
    );
    if (hasAttack) await tapGameButton(page, "adventure-attack");
    await page.waitForTimeout(150);
  }
  throw new Error("Timed out waiting for Town after adventure combat");
}

/** Tap Continue on the route travel card when it appears. */
export async function continueRouteWhenReady(
  page: Page,
  timeoutMs = 120_000,
): Promise<void> {
  await expect
    .poll(
      async () =>
        page.evaluate(
          () =>
            window.__DEFENSEGAME_E2E__?.api?.getUiTapTargets()[
              "adventure-travel-continue"
            ] != null,
        ),
      { timeout: timeoutMs },
    )
    .toBe(true);
  await tapGameButton(page, "adventure-travel-continue");
}
