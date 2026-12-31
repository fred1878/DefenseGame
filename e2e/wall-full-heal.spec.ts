import { test, expect } from "@playwright/test";
import { gotoE2E, startDefense } from "./helpers/game";

test.describe("wall full heal between nights", () => {
  test("town save shows full wall HP after a won night with a chipped wall", async ({
    page,
  }) => {
    await gotoE2E(page, { waitForAssets: false });
    await startDefense(page, { via: "api" });

    const wallMax = await page.evaluate(
      () => window.__DEFENSEGAME_E2E__?.api?.getSave()?.townWallHpMax ?? 0,
    );
    expect(wallMax).toBeGreaterThan(40);

    await page.evaluate(() => {
      const api = window.__DEFENSEGAME_E2E__?.api;
      api?.setDefenseWallHp(37);
      api?.setSpawnPlanComplete();
      api?.forceWinNight();
    });

    await expect
      .poll(
        async () =>
          page.evaluate(() => window.__DEFENSEGAME_E2E__?.scene === "Town"),
        { timeout: 20_000 },
      )
      .toBe(true);

    const save = await page.evaluate(() =>
      window.__DEFENSEGAME_E2E__?.api?.getSave(),
    );
    expect(save?.townWallHp).toBe(wallMax);
    expect(save?.townWallHp).toBe(save?.townWallHpMax);
  });
});
