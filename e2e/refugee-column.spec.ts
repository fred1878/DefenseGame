import { expect, test, type Page } from "@playwright/test";
import { attackUntilTown, waitForAdventureActive } from "./helpers/adventure";
import { gotoE2E } from "./helpers/game";
import { tapGameButton, waitForTapTargets } from "./helpers/touch";

async function stageRefugeeMorning(page: Page) {
  await gotoE2E(page);
  await page.evaluate(() => {
    const api = window.__DEFENSEGAME_E2E__?.api;
    api?.setSave({
      night: 6,
      gold: 100,
      day: { segment: "morning", spent: [] },
      player: { hp: 1000, hpMax: 1000 },
    });
    api?.setGodMode(true);
  });
}

/**
 * G3 proof: two-leg `refugee_column` route unlocks west debt road and grants
 * escort rewards; afternoon patrol appears after `unlockArea`.
 */
test("refugee_column route completes and unlocks debt road patrol", async ({
  page,
}) => {
  // Two-leg route combat and overlays can exceed the 90s default on slow CI runners.
  test.setTimeout(240_000);
  await stageRefugeeMorning(page);

  const itemsBefore = await page.evaluate(
    () => window.__DEFENSEGAME_E2E__?.api?.getSave()?.gear.items.length ?? 0,
  );

  await tapGameButton(page, "town-building-town_special_gallows_square");
  await waitForTapTargets(page, ["day-activity-commit-refugee_column"]);
  expect(
    await page.evaluate(
      () =>
        window.__DEFENSEGAME_E2E__?.api?.getUiTapTargets()[
          "day-activity-commit-debt_road_patrol"
        ] == null,
    ),
  ).toBe(true);
  await tapGameButton(page, "day-activity-commit-refugee_column");
  await waitForAdventureActive(page);
  await attackUntilTown(page);

  const save = await page.evaluate(() =>
    window.__DEFENSEGAME_E2E__?.api?.getSave(),
  );
  expect(save?.day?.activeRun).toBeUndefined();
  expect(save?.day?.spent).toEqual(["morning"]);
  expect(save?.flags).toContain("activity_refugees_admitted");
  expect(save?.adventure?.unlockedAreaIds).toEqual(["west_debt_road"]);
  expect(save?.allies).toEqual([{ allyId: "militia-captain", nightsLeft: 1 }]);
  expect(save?.gear.items.length).toBeGreaterThan(itemsBefore);

  await tapGameButton(page, "town-building-town_special_gallows_square");
  await waitForTapTargets(page, ["day-activity-commit-debt_road_patrol"]);
});
