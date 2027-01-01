import { expect, test } from "@playwright/test";
import { gotoE2E } from "./helpers/game";
import {
  BLACKSMITH,
  openShopAndBuyFirst,
  saveField,
  TRADER,
} from "./helpers/shops";
import { tapGameButton, waitForTapTargets } from "./helpers/touch";

test("shops: buy from the trader in the night Market Stall", async ({
  page,
}) => {
  await gotoE2E(page);
  await openShopAndBuyFirst(page, TRADER);
  await expect
    .poll(() => saveField<unknown[]>(page, "gear.items").then((i) => i.length))
    .toBe(1);
  // Stock is saved for the day, minus the item just bought.
  const left = await saveField<unknown[]>(page, "shops.trader");
  expect(left.length).toBeGreaterThan(0);
  await tapGameButton(page, "shop-tab-sell");
  await waitForTapTargets(page, ["shop-card-0"]);
  await tapGameButton(page, "shop-card-0");
  await waitForTapTargets(page, ["shop-sell", "shop-equip"]);
  await tapGameButton(page, "shop-close");
});

test("shops: buy from the blacksmith at the Moon Brazier", async ({ page }) => {
  await gotoE2E(page);
  await openShopAndBuyFirst(page, BLACKSMITH);
  await expect
    .poll(() => saveField<unknown[]>(page, "gear.items").then((i) => i.length))
    .toBe(1);
  // Forge stock is unlimited, so the card stays selected after a buy;
  // Buy & Equip puts the next copy straight into its slot.
  await waitForTapTargets(page, ["shop-buyEquip"]);
  await tapGameButton(page, "shop-buyEquip");
  await expect
    .poll(() =>
      saveField<Record<string, number>>(page, "gear.equipped").then(
        (e) => Object.keys(e ?? {}).length,
      ),
    )
    .toBe(1);
  await tapGameButton(page, "shop-close");
});

test("shops: upgrade the trader, then pay to reroll its stock", async ({
  page,
}) => {
  await gotoE2E(page);
  await page.evaluate(() => {
    window.__DEFENSEGAME_E2E__?.api?.setSave({ gold: 500, night: 3 });
  });
  await waitForTapTargets(page, [TRADER]);
  await tapGameButton(page, TRADER);
  // Upgrade / Reroll sit in the header's level belt, with no card selected.
  await waitForTapTargets(page, ["shop-level-upgrade", "shop-card-0"]);
  // The belt opens the upgrade sheet; its confirm pays for the level.
  await tapGameButton(page, "shop-level-upgrade");
  await waitForTapTargets(page, ["shop-upgrade-confirm"]);
  await tapGameButton(page, "shop-upgrade-confirm");
  await expect.poll(() => saveField<number>(page, "buildings.trader")).toBe(1);
  await expect.poll(() => saveField<number>(page, "gold")).toBeLessThan(500);
  const afterUpgrade = await saveField<number>(page, "gold");
  // The sheet keeps the level it bought on screen, so it is closed before the
  // belt is reachable again.
  await waitForTapTargets(page, ["shop-upgrade-done"]);
  await tapGameButton(page, "shop-upgrade-done");
  await waitForTapTargets(page, ["shop-level-reroll"]);
  await tapGameButton(page, "shop-level-reroll");
  await expect
    .poll(() => saveField<number>(page, "gold"))
    .toBeLessThan(afterUpgrade);
  await tapGameButton(page, "shop-close");
});
