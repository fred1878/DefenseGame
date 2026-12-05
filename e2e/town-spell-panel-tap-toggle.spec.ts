import { test, expect, type Page } from "@playwright/test";
import {
  closeBootHandle,
  closePanelIfOpen,
  newTownBootedPage,
  type BootHandle,
} from "./helpers/hooks";
import { getTapTarget, tapCanvas, waitForTapTargets } from "./helpers/touch";

const EMPTY_SLOTS = ["", "", "", "", "", "", "", ""];

/**
 * Hand the sheet a slot layout and open it, then return the pool cell to tap.
 * The sheet must be closed first: `setSave` only rewrites the save, and
 * `openSpellSortPanel` leaves an open sheet showing the layout it was built with.
 */
async function openSheetWith(page: Page, slots: string[]) {
  await page.evaluate((bar) => {
    const api = window.__DEFENSEGAME_E2E__?.api;
    api?.setSave({ spellBar: { slots: bar, autoCastSpellIds: [] } });
    api?.openSpellSortPanel();
  }, slots);
  await expect
    .poll(
      () =>
        page.evaluate(() =>
          Boolean(window.__DEFENSEGAME_E2E__?.api?.isSpellSortPanelOpen()),
        ),
      { timeout: 15_000 },
    )
    .toBe(true);
  await waitForTapTargets(page, ["spell-sort-pool-heal"]);
  return getTapTarget(page, "spell-sort-pool-heal");
}

test.describe("town spell panel tap toggle", () => {
  // Boot once: both tests tap the same sheet in the same Town.
  test.describe.configure({ mode: "serial" });

  let boot: BootHandle;
  let page: Page;

  test.beforeAll(async ({ browser }) => {
    boot = await newTownBootedPage(browser);
    page = boot.page;
  });

  test.afterAll(async () => {
    await closeBootHandle(boot);
  });

  // The first test leaves the sheet open, and reopening only rebuilds a closed
  // sheet, so close it before the next test hands over its own slot layout.
  test.beforeEach(async () => {
    await closePanelIfOpen(page, "spellSort");
  });

  test("pool tap adds to first empty slot and tap again removes", async () => {
    const healPool = await openSheetWith(page, EMPTY_SLOTS);

    await tapCanvas(page, healPool.x, healPool.y);

    await expect
      .poll(
        () =>
          page.evaluate(() =>
            window.__DEFENSEGAME_E2E__?.api?.getSpellSortBarSlots(),
          ),
        { timeout: 5_000 },
      )
      .toEqual(["heal", ...EMPTY_SLOTS.slice(1)]);

    // The card above the pool gets its own band, so the cell is still here.
    await tapCanvas(page, healPool.x, healPool.y);

    await expect
      .poll(
        () =>
          page.evaluate(() =>
            window.__DEFENSEGAME_E2E__?.api?.getSpellSortBarSlots(),
          ),
        { timeout: 5_000 },
      )
      .toEqual(EMPTY_SLOTS);
  });

  test("second tap adds spell to next free slot", async () => {
    const slots = ["fire_nova", ...EMPTY_SLOTS.slice(1)];
    const healPool = await openSheetWith(page, slots);

    await tapCanvas(page, healPool.x, healPool.y);

    await expect
      .poll(
        () =>
          page.evaluate(() =>
            window.__DEFENSEGAME_E2E__?.api?.getSpellSortBarSlots(),
          ),
        { timeout: 5_000 },
      )
      .toEqual(["fire_nova", "heal", ...EMPTY_SLOTS.slice(2)]);
  });
});
