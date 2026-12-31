import { expect, test, type Page } from "@playwright/test";
import { closeGearIfOpen } from "./helpers/adventure";
import { gotoE2E } from "./helpers/game";
import { tapGameButton, waitForTapTargets } from "./helpers/touch";

async function openPlanner(page: Page): Promise<void> {
  await closeGearIfOpen(page);
  await tapGameButton(page, "town-building-town_special_gallows_square");
  await waitForTapTargets(
    page,
    ["day-planner-overlay", "day-tab-activities", "day-segment-morning"],
    45_000,
  );
}

/**
 * FU7: exclusive morning rows hide once the morning is spent, and an evening
 * exclusive row is absent in the morning.
 */
test("exclusive day activities hide outside their segment", async ({
  page,
}) => {
  await gotoE2E(page);
  await page.evaluate(() => {
    window.__DEFENSEGAME_E2E__?.api?.setSave({
      night: 6,
      gold: 40,
      day: { segment: "morning", spent: [] },
    });
  });

  await openPlanner(page);
  await waitForTapTargets(page, ["day-activity-commit-well_blessing"], 45_000);
  const morning = await page.evaluate(() => {
    const targets = window.__DEFENSEGAME_E2E__?.api?.getUiTapTargets() ?? {};
    return {
      well: targets["day-activity-commit-well_blessing"] != null,
      memorial: targets["day-activity-commit-memorial_rite"] != null,
    };
  });
  expect(morning.well).toBe(true);
  expect(morning.memorial).toBe(false);

  await tapGameButton(page, "day-activity-commit-well_blessing");
  await expect
    .poll(
      async () =>
        page.evaluate(() => {
          const targets =
            window.__DEFENSEGAME_E2E__?.api?.getUiTapTargets() ?? {};
          return targets["day-activity-commit-well_blessing"] == null;
        }),
      { timeout: 15_000 },
    )
    .toBe(true);
});
