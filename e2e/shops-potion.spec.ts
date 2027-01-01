import { expect, test } from "@playwright/test";
import { gotoE2E, startDefense } from "./helpers/game";
import { tapGameButton, waitForTapTargets } from "./helpers/touch";

test("consumables: drink a potion in combat", async ({ page }) => {
  await gotoE2E(page);
  await page.evaluate(() => {
    window.__DEFENSEGAME_E2E__?.api?.setSave({
      consumables: { minor_healing_potion: 2 },
    });
  });
  // Town keeps its own copy of the save; opening Gear re-reads the registry.
  await waitForTapTargets(page, ["town-gear"]);
  await tapGameButton(page, "town-gear");
  await waitForTapTargets(page, ["inv-close"]);
  await tapGameButton(page, "inv-close");
  await startDefense(page);
  await waitForTapTargets(page, ["defense-potion"]);
  const hp0 = await page.evaluate(
    () => window.__DEFENSEGAME_E2E__?.api?.getPlayerHp() ?? 0,
  );
  await page.evaluate(() => {
    const api = window.__DEFENSEGAME_E2E__?.api;
    api?.setGodMode(false);
    api?.damagePlayer(30);
  });
  await tapGameButton(page, "defense-potion");
  await expect
    .poll(() =>
      page.evaluate(() => window.__DEFENSEGAME_E2E__?.api?.getPlayerHp() ?? 0),
    )
    .toBe(hp0);
  // Second (last) potion after the cooldown; the button hides at 0 charges.
  await page.evaluate(() => window.__DEFENSEGAME_E2E__?.api?.damagePlayer(30));
  await expect
    .poll(
      async () => {
        await tapGameButton(page, "defense-potion");
        return page.evaluate(
          () => window.__DEFENSEGAME_E2E__?.api?.getPlayerHp() ?? 0,
        );
      },
      { intervals: [500], timeout: 10_000 },
    )
    .toBe(hp0);
  await expect
    .poll(() =>
      page.evaluate(() =>
        Object.keys(window.__DEFENSEGAME_E2E__?.api?.getUiTapTargets() ?? {}),
      ),
    )
    .not.toContain("defense-potion");
});
