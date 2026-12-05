import { expect, test } from "@playwright/test";
import { gotoE2E, startDefense } from "./helpers/game";

/**
 * A night taken while the Town prefetch is still fetching its deferred batches.
 *
 * Town's loader stops with Town, so the night has to take those batches over
 * (Defense re-queues what is missing). Before that hand-off an interrupted
 * prefetch rejected: the effect sheets were never fetched, the E2E
 * `assetsLoaded` flag stayed false for the session, and the rejection surfaced
 * as an uncaught error.
 */

/**
 * The deferred batches: the effect-sheet folders plus the SFX clips. The gate's
 * own FX art sits directly in `assets/combat/fx`, so these globs leave it alone.
 */
const DEFERRED_URLS = [
  "**/assets/combat/fx/holy/**",
  "**/assets/combat/fx/ice/**",
  "**/assets/combat/fx/pvfx/**",
  "**/assets/combat/fx/melee/**",
  "**/assets/combat/fx/smoke/**",
  "**/assets/audio/sfx/**",
];

/** One deferred melee sheet: enough to show the night fetched the batch. */
const DEFERRED_TEXTURE = "fx_melee_grunt";

/** Long enough that a parked batch cannot finish between the check and the tap. */
const HOLD_MS = 4_000;

test("a night taken mid-prefetch fetches the deferred art itself", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const crashes: string[] = [];
  page.on("pageerror", (error) => crashes.push(error.message));

  // Park every deferred request, so the prefetch reaches the batches but cannot
  // finish them: the night below always interrupts loads that are in flight.
  let parked = 0;
  await page.route(DEFERRED_URLS, async (route) => {
    parked += 1;
    await new Promise((resolve) => setTimeout(resolve, HOLD_MS));
    // A loader that stopped with its scene drops its requests; that is the
    // hand-off this test is about, not a failure.
    await route.continue().catch(() => undefined);
  });

  await gotoE2E(page, { waitForAssets: false, waitUntil: "domcontentloaded" });
  await expect.poll(() => parked, { timeout: 45_000 }).toBeGreaterThan(0);

  const assetsLoaded = () =>
    page.evaluate(() => window.__DEFENSEGAME_E2E__?.assetsLoaded === true);
  expect(await assetsLoaded(), "the prefetch finished before the tap").toBe(
    false,
  );

  await startDefense(page);

  await expect.poll(assetsLoaded, { timeout: 60_000 }).toBe(true);
  // The flag follows the textures: assert the night actually fetched the sheet.
  const sheetLoaded = await page.evaluate(
    (key) => window.__DEFENSEGAME_E2E__?.api?.textureLoaded(key) === true,
    DEFERRED_TEXTURE,
  );
  expect(sheetLoaded).toBe(true);
  expect(crashes).toEqual([]);
});
