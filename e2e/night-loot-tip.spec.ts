import { test, expect } from "@playwright/test";
import { tapGameButton, waitForTapTargets } from "./helpers/touch";

/**
 * The night-end card's compare tooltip is pinned over the drop rows. With the
 * game's input running with `topOnly` off, the tooltip has to take the tap
 * itself: otherwise a tap meant to close it also presses the row's "i" or
 * Equip button underneath.
 *
 * The e2e drop roll is seeded per night, so a won night always keeps at least
 * one drop (night 21 rolls two), and the card always has a row to compare.
 */
const NIGHT = 21;

async function gotoNightEnd(page: import("@playwright/test").Page) {
  await page.addInitScript(() => {
    localStorage.removeItem("defensegame-e2e-save");
  });
  await page.goto("/?e2e=1&manualReturn=1", { waitUntil: "networkidle" });
  await expect
    .poll(
      async () =>
        page.evaluate(
          () =>
            window.__DEFENSEGAME_E2E__?.ready === true &&
            window.__DEFENSEGAME_E2E__?.scene === "Town",
        ),
      { timeout: 45_000 },
    )
    .toBe(true);
  await page.evaluate((night) => {
    const api = window.__DEFENSEGAME_E2E__?.api;
    api?.setSave({ night });
    // Keep the card up: the compare tooltip is only reachable from it.
    api?.setManualReturnToTown(true);
    api?.startNight();
  }, NIGHT);
  await expect
    .poll(
      async () =>
        page.evaluate(
          () =>
            window.__DEFENSEGAME_E2E__?.scene === "Defense" &&
            window.__DEFENSEGAME_E2E__?.ready === true,
        ),
      { timeout: 30_000 },
    )
    .toBe(true);
  await page.evaluate(() => {
    const api = window.__DEFENSEGAME_E2E__?.api;
    api?.setGodMode(true);
    api?.setSpawnPlanComplete();
    api?.forceWinNight();
  });
  await expect
    .poll(
      async () =>
        page.evaluate(() => {
          const api = window.__DEFENSEGAME_E2E__?.api;
          return api?.nightEnded() === true && api?.hasReturnButton() === true;
        }),
      { timeout: 15_000 },
    )
    .toBe(true);
}

test.describe("night loot compare tooltip", () => {
  test("a tap on the pinned tooltip never equips the row under it", async ({
    page,
  }) => {
    await gotoNightEnd(page);

    // The card reports a tap target per kept drop.
    let infoId = "";
    await expect
      .poll(
        async () => {
          const ids = await page.evaluate(() =>
            Object.keys(
              window.__DEFENSEGAME_E2E__?.api?.getUiTapTargets() ?? {},
            ),
          );
          infoId = ids.find((id) => id.startsWith("defense-drop-info-")) ?? "";
          return infoId;
        },
        { timeout: 15_000, message: "no kept drop on the night-end card" },
      )
      .not.toBe("");
    const uid = infoId.slice("defense-drop-info-".length);
    const gearBefore = await page.evaluate(() =>
      JSON.stringify(window.__DEFENSEGAME_E2E__?.api?.getSave()?.gear ?? null),
    );

    // Pin the compare tooltip from the row's "i"; its own buttons only exist
    // while it is open.
    await tapGameButton(page, infoId);
    await waitForTapTargets(page, [
      "defense-drop-tip-keep",
      "defense-drop-tip-equip",
    ]);

    // Tap where the row's own Equip button sits: the tooltip's backdrop takes
    // the tap and closes it, and the drop must not be equipped.
    await tapGameButton(page, `defense-drop-equip-${uid}`);
    await expect
      .poll(
        async () => {
          const ids = await page.evaluate(() =>
            Object.keys(
              window.__DEFENSEGAME_E2E__?.api?.getUiTapTargets() ?? {},
            ),
          );
          return ids.filter((id) => id.startsWith("defense-drop-tip-")).length;
        },
        { timeout: 10_000, message: "the compare tooltip never closed" },
      )
      .toBe(0);
    const gearAfter = await page.evaluate(() =>
      JSON.stringify(window.__DEFENSEGAME_E2E__?.api?.getSave()?.gear ?? null),
    );
    expect(gearAfter).toBe(gearBefore);
  });
});
