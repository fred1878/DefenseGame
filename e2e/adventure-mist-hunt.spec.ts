import { expect, test, type Page } from "@playwright/test";
import {
  attackUntilTown,
  commitMistHuntFromPlanner,
} from "./helpers/adventure";
import { gotoE2E } from "./helpers/game";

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

/**
 * G2 proof: commit `mist_hunt` and win with rewards. Flee is a separate spec
 * so the two outings can run on different workers and shards.
 */
test("mist_hunt win grants activity rewards", async ({ page }) => {
  // Combat can exceed the 90s default on slow CI runners.
  test.setTimeout(240_000);
  await stageMistHuntMorning(page);
  await commitMistHuntFromPlanner(page);

  await attackUntilTown(page, 180_000, [
    "adventure-use-chest-grove_cache",
    "adventure-use-trigger-lanternPostsLit",
  ]);

  const save = await page.evaluate(() =>
    window.__DEFENSEGAME_E2E__?.api?.getSave(),
  );
  expect(save?.day?.spent).toEqual(["morning"]);
  expect(save?.day?.activeRun).toBeUndefined();
  expect(save?.gold).toBeGreaterThan(50);
});
