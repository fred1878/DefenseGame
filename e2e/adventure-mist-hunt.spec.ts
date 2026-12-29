import { expect, test, type Page } from "@playwright/test";
import {
  attackUntilTown,
  commitMistHuntFromPlanner,
  waitForActiveRunCleared,
} from "./helpers/adventure";
import { gotoE2E } from "./helpers/game";
import { tapGameButton } from "./helpers/touch";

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
 * G2 proof: commit `mist_hunt`, win with rewards, and Flee spends time only.
 */
test("mist_hunt win grants activity rewards; Flee spends the segment only", async ({
  page,
}) => {
  // Two outings and combat can exceed the 90s default on slow CI runners.
  test.setTimeout(240_000);
  await stageMistHuntMorning(page);
  await commitMistHuntFromPlanner(page);

  await attackUntilTown(page, 180_000, [
    "adventure-use-chest-grove_cache",
    "adventure-use-trigger-lanternPostsLit",
  ]);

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
  await tapGameButton(page, "adventure-flee", {
    timeout: 60_000,
    tapLastIfUnsettled: true,
  });
  await waitForActiveRunCleared(page);

  save = await page.evaluate(() => window.__DEFENSEGAME_E2E__?.api?.getSave());
  expect(save?.day?.spent).toEqual(["morning"]);
  expect(save?.day?.activeRun).toBeUndefined();
  expect(save?.gold).toBe(80);
});
