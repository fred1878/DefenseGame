import { expect, test, type Page } from "@playwright/test";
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
  await tapGameButton(page, "town-building-town_special_gallows_square");
  await waitForTapTargets(page, [
    "day-planner-overlay",
    "day-tab-quests",
    "day-tab-activities",
  ]);
}

async function tapAdventureIfPresent(
  page: Page,
  testId: string,
): Promise<void> {
  const has = await page.evaluate((id) => {
    const targets = window.__DEFENSEGAME_E2E__?.api?.getUiTapTargets() ?? {};
    return targets[id] !== undefined;
  }, testId);
  if (has) await tapGameButton(page, testId);
}

async function attackUntilTown(page: Page, timeoutMs = 90_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const scene = await page.evaluate(() => window.__DEFENSEGAME_E2E__?.scene);
    if (scene === "Town") return;
    await tapGameButton(page, "adventure-attack");
    await page.waitForTimeout(150);
  }
  throw new Error("Timed out waiting for Town after mist_hunt combat");
}

/**
 * G4 proof: accept `quest_courier_lost`, complete `mist_hunt`, evening turn-in
 * sets the quest flag and unlocks the itinerant shop.
 */
test("quest_courier_lost accept, mist hunt, evening turn-in unlocks shop", async ({
  page,
}) => {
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
  await expect
    .poll(
      () =>
        page.evaluate(() => window.__DEFENSEGAME_E2E__?.scene === "Adventure"),
      { timeout: 20_000 },
    )
    .toBe(true);
  await waitForTapTargets(page, ["adventure-flee", "adventure-attack"]);

  await tapAdventureIfPresent(page, "adventure-use-chest-grove_cache");
  await tapAdventureIfPresent(page, "adventure-use-trigger-lanternPostsLit");
  await attackUntilTown(page);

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
