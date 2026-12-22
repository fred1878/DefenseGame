import { expect, test, type Page } from "@playwright/test";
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
  await expect
    .poll(
      () =>
        page.evaluate(() => window.__DEFENSEGAME_E2E__?.scene === "Adventure"),
      { timeout: 20_000 },
    )
    .toBe(true);
  await waitForTapTargets(page, ["adventure-flee", "adventure-attack"]);
}

async function tapAdventureIfPresent(page: Page, testId: string): Promise<void> {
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
      () =>
        page.evaluate(() => window.__DEFENSEGAME_E2E__?.scene === "Town"),
      { timeout: 20_000 },
    )
    .toBe(true);

  save = await page.evaluate(() => window.__DEFENSEGAME_E2E__?.api?.getSave());
  expect(save?.day?.spent).toEqual(["morning"]);
  expect(save?.day?.activeRun).toBeUndefined();
  expect(save?.gold).toBe(80);
});