import { test, expect } from "@playwright/test";
import { gotoE2E, startDefense } from "./helpers/game";
import { tapGameButton, waitForTapTargets } from "./helpers/touch";

const BEACON = "town-building-town_special_witchlight_beacon";

test.describe("Wall defenses", () => {
  test("a maxed wall opens the upgrade sheet with every tiered defense", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await gotoE2E(page);
    await page.evaluate(() =>
      window.__DEFENSEGAME_E2E__?.api?.setSave({
        night: 10,
        gold: 2000,
        buildings: { wall: 10 },
      }),
    );
    await waitForTapTargets(page, [BEACON]);
    await tapGameButton(page, BEACON);
    await waitForTapTargets(page, ["wall-upgrade-close"]);
    // At the cap the sheet shows the owned rows, not a confirm button.
    const targets = await page.evaluate(
      () => window.__DEFENSEGAME_E2E__?.api?.getUiTapTargets() ?? {},
    );
    expect(targets["wall-upgrade-confirm"]).toBeUndefined();
    expect(targets["wall-upgrade-close"]).toBeDefined();
    // Pick the first sentry tier: the pick saves in wallDefenseChoices.
    expect(targets["wall-upgrade-tier-wall_sentry-1"]).toBeDefined();
    await tapGameButton(page, "wall-upgrade-tier-wall_sentry-1");
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            window.__DEFENSEGAME_E2E__?.api?.getSave()?.wallDefenseChoices
              ?.wall_sentry ?? null,
        ),
      )
      .toBe(1);
    await tapGameButton(page, "wall-upgrade-close");
    await expect
      .poll(() =>
        page.evaluate(() => {
          const targets = window.__DEFENSEGAME_E2E__?.api?.getUiTapTargets();
          return targets ? "wall-upgrade-close" in targets : true;
        }),
      )
      .toBe(false);
  });

  test("a night at wall level 10 starts and shows the wall defenses", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await gotoE2E(page);
    await page.evaluate(() =>
      window.__DEFENSEGAME_E2E__?.api?.setSave({
        night: 10,
        gold: 500,
        buildings: { wall: 10 },
      }),
    );
    await startDefense(page, { via: "api" });
    await expect
      .poll(() =>
        page.evaluate(
          () => window.__DEFENSEGAME_E2E__?.api?.getDefenseWallHp() ?? 0,
        ),
      )
      .toBeGreaterThan(0);
    // The defense layer runs on its own for a moment without an error.
    await page.waitForTimeout(1_500);
    const state = await page.evaluate(() => ({
      scene: window.__DEFENSEGAME_E2E__?.scene,
      ready: window.__DEFENSEGAME_E2E__?.ready,
      wall: window.__DEFENSEGAME_E2E__?.api?.getDefenseWallHp() ?? 0,
    }));
    expect(state.scene).toBe("Defense");
    expect(state.ready).toBe(true);
    expect(state.wall).toBeGreaterThan(0);
  });
});
