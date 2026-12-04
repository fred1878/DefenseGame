import { test, expect } from "@playwright/test";
import { gotoE2E } from "./helpers/game";
import { getTapTarget, tapCanvas, waitForTapTargets } from "./helpers/touch";

test.describe("town spell panel tap toggle", () => {
  test("pool tap adds to first empty slot and tap again removes", async ({
    page,
  }) => {
    await gotoE2E(page);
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

    // Filling the slot shows its card above the pool, which re-lays the grid
    // (a taller card takes a pool row away), so the cell is not where it was:
    // read it again before the tap that empties the slot.
    const healPoolAfterAdd = await getTapTarget(page, "spell-sort-pool-heal");
    await tapCanvas(page, healPoolAfterAdd.x, healPoolAfterAdd.y);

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

  test("second tap adds spell to next free slot", async ({ page }) => {
    await gotoE2E(page);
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
