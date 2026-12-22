import { expect, test, type Page } from "@playwright/test";
import {
  attackUntilTown,
  tapAdventureIfPresent,
  waitForAdventureActive,
} from "./helpers/adventure";
import { gotoE2E } from "./helpers/game";
import { tapGameButton, waitForTapTargets } from "./helpers/touch";

async function stageMistHuntMorning(page: Page) {
  await gotoE2E(page);
  await page.evaluate(() => {
    const api = window.__DEFENSEGAME_E2E__?.api;
    api?.setSave({
      night: 6,
      gold: 50,
      day: { segment: "morning", spent: [] },
      player: { hp: 1000, hpMax: 1000 },
    });
    api?.setGodMode(true);
  });
}

async function commitMistHuntFromPlanner(page: Page): Promise<void> {
  await tapGameButton(page, "town-building-town_special_gallows_square");
  await waitForTapTargets(page, ["day-activity-commit-mist_hunt"]);
  await tapGameButton(page, "day-activity-commit-mist_hunt");
  await waitForAdventureActive(page);
}

/**
 * G2 proof: commit `mist_hunt`, win with rewards, and Flee spends time only.
 */
test("mist_hunt win grants activity rewards; Flee spends the segment only", async ({
  page,
}) => {
  await stageMistHuntMorning(page);
  await commitMistHuntFromPlanner(page);

  await tapAdventureIfPresent(page, "adventure-use-chest-grove_cache");
  await tapAdventureIfPresent(page, "adventure-use-trigger-lanternPostsLit");
  await attackUntilTown(page);

  let save = await page.evaluate(() =>
    window.__DEFENSEGAME_E2E__?.api?.getSave(),
  );
  expect(save?.day?.spent).toEqual(["morning"]);
  expect(save?.day?.activeRun).toBeUndefined();
  expect(save?.gold).toBeGreaterThan(50);

  await page.evaluate(() => {
    const api = window.__DEFENSEGAME_E2E__?.api;
    api?.setSave({
      night: 6,
      gold: 80,
      day: { segment: "morning", spent: [] },
      player: { hp: 1000, hpMax: 1000 },
    });
    api?.setGodMode(true);
  });

  await commitMistHuntFromPlanner(page);
  await tapGameButton(page, "adventure-flee");
  await expect
    .poll(
      () => page.evaluate(() => window.__DEFENSEGAME_E2E__?.scene === "Town"),
      { timeout: 30_000 },
    )
    .toBe(true);

  save = await page.evaluate(() => window.__DEFENSEGAME_E2E__?.api?.getSave());
  expect(save?.day?.spent).toEqual(["morning"]);
  expect(save?.day?.activeRun).toBeUndefined();
  expect(save?.gold).toBe(80);
});
