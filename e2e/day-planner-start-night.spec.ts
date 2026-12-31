import { expect, test } from "@playwright/test";
import { gotoE2E, startDefense } from "./helpers/game";
import { tapGameButton, waitForTapTargets } from "./helpers/touch";

/**
 * P1 planner night start: night 1 starts directly from Gallows Square; once a
 * calendar day exists (after the first won night), Gallows opens the day
 * planner and Start night lives on the planner's pinned button.
 */
test("Gallows opens the day planner after a won night and starts night from it", async ({
  page,
}) => {
  await gotoE2E(page);

  // Night 1 has no calendar day yet: Gallows starts the watch directly.
  await startDefense(page);

  // Win the night and land back in Town: the first calendar day now exists.
  await page.evaluate(() => window.__DEFENSEGAME_E2E__?.api?.forceWinNight());
  await expect
    .poll(
      () => page.evaluate(() => window.__DEFENSEGAME_E2E__?.scene === "Town"),
      { timeout: 15_000 },
    )
    .toBe(true);

  // Gallows now opens the day planner instead of starting the night.
  await tapGameButton(page, "town-building-town_special_gallows_square");
  await waitForTapTargets(page, [
    "day-planner-overlay",
    "day-planner-close",
    "day-segment-morning",
    "day-tab-activities",
    "day-tab-quests",
    "day-start-night",
  ]);

  // Close returns to Town; reopen and start the night from the planner.
  await tapGameButton(page, "day-planner-close");
  await waitForTapTargets(page, ["town-building-town_special_gallows_square"]);
  await tapGameButton(page, "town-building-town_special_gallows_square");
  await waitForTapTargets(page, ["day-start-night"]);
  await tapGameButton(page, "day-start-night");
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
});
