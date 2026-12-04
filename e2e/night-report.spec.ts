import { test, expect } from "@playwright/test";
import { gotoE2E } from "./helpers/game";
import { tapGameButton, waitForTapTargets } from "./helpers/touch";

/**
 * The night report is reached from the night-end card's "NIGHT REPORT" row;
 * these tests tap that row and both boards through the real Phaser input path,
 * so the card link and the tab bar cannot regress unnoticed.
 */

async function beginNight(
  page: import("@playwright/test").Page,
  night: number,
) {
  await page.evaluate((n) => {
    const api = window.__DEFENSEGAME_E2E__?.api;
    api?.setSave({ night: n });
    // Keep the card up: the report is only reachable from the summary.
    api?.setManualReturnToTown(true);
    api?.startNight();
  }, night);
  await expect
    .poll(
      async () =>
        page.evaluate(() => {
          const s = window.__DEFENSEGAME_E2E__;
          return s?.scene === "Defense" && s?.ready === true;
        }),
      { timeout: 30_000 },
    )
    .toBe(true);
}

async function waitForNightEnd(page: import("@playwright/test").Page) {
  await expect
    .poll(
      async () =>
        page.evaluate(() => {
          const api = window.__DEFENSEGAME_E2E__?.api;
          return api?.nightEnded() === true && api?.hasReturnButton() === true;
        }),
      { timeout: 15_000 },
    )
    .toBe(true);
}

async function openReport(page: import("@playwright/test").Page) {
  await waitForTapTargets(page, ["defense-night-report-link"]);
  await tapGameButton(page, "defense-night-report-link");
  await expect
    .poll(
      async () =>
        page.evaluate(
          () => window.__DEFENSEGAME_E2E__?.api?.nightReportBoard() ?? null,
        ),
      { timeout: 10_000 },
    )
    .toBe("overview");
  await waitForTapTargets(page, [
    "defense-report-tab-overview",
    "defense-report-tab-damage",
    "defense-report-close",
  ]);
}

test.describe("night report", () => {
  test("the won card opens the report and switches boards", async ({
    page,
  }, testInfo) => {
    await gotoE2E(page);
    await beginNight(page, 18);
    await page.evaluate(() => {
      const api = window.__DEFENSEGAME_E2E__?.api;
      api?.setGodMode(true);
      api?.spawnTestEnemy(80, 0);
      api?.damageFirstLivingEnemy(120);
      api?.damagePlayer(20);
      api?.forceWinNight();
    });
    await waitForNightEnd(page);
    await openReport(page);

    await testInfo.attach("report-overview", {
      body: await page.screenshot(),
      contentType: "image/png",
    });

    await tapGameButton(page, "defense-report-tab-damage");
    await expect
      .poll(
        async () =>
          page.evaluate(
            () => window.__DEFENSEGAME_E2E__?.api?.nightReportBoard() ?? null,
          ),
        { timeout: 10_000 },
      )
      .toBe("damage");
    await testInfo.attach("report-damage", {
      body: await page.screenshot(),
      contentType: "image/png",
    });

    await tapGameButton(page, "defense-report-tab-overview");
    await expect
      .poll(
        async () =>
          page.evaluate(
            () => window.__DEFENSEGAME_E2E__?.api?.nightReportBoard() ?? null,
          ),
        { timeout: 10_000 },
      )
      .toBe("overview");

    await tapGameButton(page, "defense-report-close");
    await expect
      .poll(
        async () =>
          page.evaluate(
            () => window.__DEFENSEGAME_E2E__?.api?.nightReportBoard() ?? null,
          ),
        { timeout: 10_000 },
      )
      .toBeNull();
    await waitForTapTargets(page, ["defense-night-report-link"]);
  });

  test("a lost night opens the same report", async ({ page }, testInfo) => {
    await gotoE2E(page);
    await beginNight(page, 19);
    await page.evaluate(() => {
      const api = window.__DEFENSEGAME_E2E__?.api;
      api?.spawnTestEnemy(60, 0);
      api?.spawnTestEnemy(-60, 0);
      api?.damagePlayer(1_000_000);
    });
    await waitForNightEnd(page);
    await openReport(page);

    await testInfo.attach("report-lost-overview", {
      body: await page.screenshot(),
      contentType: "image/png",
    });
  });
});
