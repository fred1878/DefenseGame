import { expect, test } from "@playwright/test";
import {
  commitMistHuntFromPlanner,
  fleeAdventure,
  waitForActiveRunCleared,
} from "./helpers/adventure";
import { gotoE2E } from "./helpers/game";

/**
 * G2 proof: Flee from `mist_hunt` spends the morning segment and grants no
 * activity gold. Kept apart from the win outing so the long fight is not a
 * single serial test.
 */
test("mist_hunt Flee spends the segment only", async ({ page }) => {
  test.setTimeout(180_000);
  await gotoE2E(page);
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
  await fleeAdventure(page);
  await waitForActiveRunCleared(page);

  const save = await page.evaluate(() =>
    window.__DEFENSEGAME_E2E__?.api?.getSave(),
  );
  expect(save?.day?.spent).toEqual(["morning"]);
  expect(save?.day?.activeRun).toBeUndefined();
  expect(save?.gold).toBe(80);
});
