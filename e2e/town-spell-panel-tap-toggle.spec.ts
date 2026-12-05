import { test, expect, type Page } from "@playwright/test";
import {
  closeBootHandle,
  closePanelIfOpen,
  newTownBootedPage,
  type BootHandle,
} from "./helpers/hooks";
import { tapCanvas, waitForTapTargets } from "./helpers/touch";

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

  // The first test leaves the sheet open with empty slots.
  test.beforeEach(async () => {
    await closePanelIfOpen(page, "spellSort");
  });

  test("pool tap adds to first empty slot and tap again removes", async () => {
    await page.evaluate(() => {
      const api = window.__DEFENSEGAME_E2E__?.api;
      api?.setSave({
        spellBar: {
          slots: ["", "", "", "", "", "", "", ""],
          autoCastSpellIds: [],
        },
      });
      api?.openSpellSortPanel();
    });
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

    const healPool = await page.evaluate(() => {
      const t = window.__DEFENSEGAME_E2E__?.api?.getUiTapTargets() ?? {};
      return t["spell-sort-pool-heal"]!;
    });

    await tapCanvas(page, healPool.x, healPool.y);

    await expect
      .poll(
        () =>
          page.evaluate(() =>
            window.__DEFENSEGAME_E2E__?.api?.getSpellSortBarSlots(),
          ),
        { timeout: 5_000 },
      )
      .toEqual(expect.arrayContaining(["heal", "", "", "", "", "", "", ""]));

    const slotsAfterAdd = await page.evaluate(() =>
      window.__DEFENSEGAME_E2E__?.api?.getSpellSortBarSlots(),
    );
    expect(slotsAfterAdd?.[0]).toBe("heal");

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
      .toEqual(["", "", "", "", "", "", "", ""]);
  });

  test("second tap adds spell to next free slot", async () => {
    await page.evaluate(() => {
      const api = window.__DEFENSEGAME_E2E__?.api;
      api?.setSave({
        spellBar: {
          slots: ["fire_nova", "", "", "", "", "", "", ""],
          autoCastSpellIds: [],
        },
      });
      api?.openSpellSortPanel();
    });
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
    const healPool = await page.evaluate(() => {
      const t = window.__DEFENSEGAME_E2E__?.api?.getUiTapTargets() ?? {};
      return t["spell-sort-pool-heal"]!;
    });

    await tapCanvas(page, healPool.x, healPool.y);

    await expect
      .poll(
        () =>
          page.evaluate(() =>
            window.__DEFENSEGAME_E2E__?.api?.getSpellSortBarSlots(),
          ),
        { timeout: 5_000 },
      )
      .toEqual(
        expect.arrayContaining(["fire_nova", "heal", "", "", "", "", "", ""]),
      );
  });
});
