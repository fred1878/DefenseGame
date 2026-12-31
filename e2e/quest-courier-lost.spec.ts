import { expect, test, type Page } from "@playwright/test";
import {
  attackUntilTown,
  closeGearIfOpen,
  waitForAdventureActive,
} from "./helpers/adventure";
import { gotoE2E } from "./helpers/game";
import { tapGameButton, waitForTapTargets } from "./helpers/touch";

async function stageCourierDay(page: Page) {
  await gotoE2E(page);
  await page.evaluate(() => {
    const api = window.__DEFENSEGAME_E2E__?.api;
    api?.setSave({
      night: 6,
      gold: 40,
      day: { segment: "morning", spent: [] },
      player: { hp: 1000, hpMax: 1000 },
    });
    api?.setGodMode(true);
  });
}

async function openPlanner(page: Page): Promise<void> {
  await closeGearIfOpen(page);
  await tapGameButton(page, "town-building-town_special_gallows_square");
  await waitForTapTargets(
    page,
    ["day-planner-overlay", "day-tab-quests", "day-tab-activities"],
    45_000,
  );
}

/**
 * G4 proof: accept `quest_courier_lost`, complete `mist_hunt`, evening turn-in
 * sets the quest flag and unlocks the itinerant shop.
 */
test("quest_courier_lost accept, mist hunt, evening turn-in unlocks shop", async ({
  page,
}) => {
  // Mist hunt combat and several overlays can exceed the 90s default on slow CI runners.
  test.setTimeout(240_000);
  await stageCourierDay(page);
  await openPlanner(page);

  await tapGameButton(page, "day-tab-quests");
  await waitForTapTargets(page, ["day-quest-accept-quest_courier_lost"]);
  await tapGameButton(page, "day-quest-accept-quest_courier_lost");

  let save = await page.evaluate(() =>
    window.__DEFENSEGAME_E2E__?.api?.getSave(),
  );
  expect(save?.quests?.progress?.quest_courier_lost).toMatchObject({
    status: "active",
    stepIndex: 0,
  });

  await tapGameButton(page, "day-tab-activities");
  await waitForTapTargets(page, ["day-activity-commit-mist_hunt"]);
  await tapGameButton(page, "day-activity-commit-mist_hunt");
  await waitForAdventureActive(page);

  await attackUntilTown(page, 180_000, [
    "adventure-use-chest-grove_cache",
    "adventure-use-trigger-lanternPostsLit",
  ]);

  save = await page.evaluate(() => window.__DEFENSEGAME_E2E__?.api?.getSave());
  expect(save?.quests?.progress?.quest_courier_lost).toMatchObject({
    status: "active",
    stepIndex: 1,
  });
  expect(save?.day?.segment).toBe("afternoon");
  expect(save?.day?.spent).toContain("morning");

  await openPlanner(page);
  await tapGameButton(page, "day-tab-activities");
  await waitForTapTargets(page, ["day-activity-commit-talent_lecture"]);
  await tapGameButton(page, "day-activity-commit-talent_lecture");
  await waitForTapTargets(page, ["talents-close"]);
  await tapGameButton(page, "talents-close");

  save = await page.evaluate(() => window.__DEFENSEGAME_E2E__?.api?.getSave());
  expect(save?.day?.segment).toBe("evening");

  const goldBeforeTurnIn = save?.gold ?? 0;
  await openPlanner(page);
  await tapGameButton(page, "day-tab-quests");
  await waitForTapTargets(page, ["evening-board-turn-in"]);
  await tapGameButton(page, "evening-board-turn-in");

  save = await page.evaluate(() => window.__DEFENSEGAME_E2E__?.api?.getSave());
  expect(save?.flags).toContain("quest_courier_rescued");
  expect(save?.shops?.unlockedShopIds).toContain("shop-itinerant");
  expect(save?.quests?.progress?.quest_courier_lost?.status).toBe("completed");
  expect(save?.gold).toBe(goldBeforeTurnIn + 90);
});
