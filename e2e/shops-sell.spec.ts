import { expect, test } from "@playwright/test";
import { gotoE2E } from "./helpers/game";
import {
  BLACKSMITH,
  holdShopCardUntilLocked,
  saveField,
  TRADER,
} from "./helpers/shops";
import { tapGameButton, waitForTapTargets } from "./helpers/touch";

test("shops: Sell all only sells on the second press", async ({ page }) => {
  await gotoE2E(page);
  await page.evaluate(() => {
    window.__DEFENSEGAME_E2E__?.api?.setSave({
      gold: 10,
      night: 3,
      gear: {
        items: [
          {
            uid: 1,
            baseId: "rusty_sword",
            rarity: "common",
            itemLevel: 2,
            affixes: [],
          },
          {
            uid: 2,
            baseId: "rusty_sword",
            rarity: "common",
            itemLevel: 2,
            affixes: [],
          },
        ],
        equipped: {},
        nextUid: 3,
      },
      shops: { trader: null, blacksmith: null, requests: [] },
    });
  });
  const items = () =>
    saveField<unknown[]>(page, "gear.items").then((i) => i.length);
  await waitForTapTargets(page, [BLACKSMITH]);
  await tapGameButton(page, BLACKSMITH);
  await waitForTapTargets(page, ["shop-tab-sell"]);
  await tapGameButton(page, "shop-tab-sell");
  await waitForTapTargets(page, ["shop-sellAll", "shop-card-0", "shop-card-1"]);
  // The first press only arms the button: no item and no gold moves. The wait
  // is a settle, so a sale that should not happen has had time to show.
  await tapGameButton(page, "shop-sellAll");
  await page.waitForTimeout(500);
  expect(await items()).toBe(2);
  expect(await saveField<number>(page, "gold")).toBe(10);
  // The second press is the confirm: both pieces go and the purse fills.
  await tapGameButton(page, "shop-sellAll");
  await expect.poll(() => items()).toBe(0);
  await expect.poll(() => saveField<number>(page, "gold")).toBeGreaterThan(10);
  await tapGameButton(page, "shop-close");
});

test("shops: hold a bag card to lock it, hold again to unlock", async ({
  page,
}) => {
  await gotoE2E(page);
  await page.evaluate(() => {
    window.__DEFENSEGAME_E2E__?.api?.setSave({
      gold: 10,
      night: 3,
      gear: {
        items: [
          {
            uid: 1,
            baseId: "rusty_sword",
            rarity: "common",
            itemLevel: 2,
            affixes: [],
          },
        ],
        equipped: {},
        nextUid: 2,
      },
      shops: { trader: null, blacksmith: null, requests: [] },
    });
  });
  await waitForTapTargets(page, [BLACKSMITH]);
  await tapGameButton(page, BLACKSMITH);
  await waitForTapTargets(page, ["shop-tab-sell"]);
  await tapGameButton(page, "shop-tab-sell");
  await waitForTapTargets(page, ["shop-card-0"]);
  await holdShopCardUntilLocked(page, true);
  // A locked piece greys Sell, so the action leaves the tap targets.
  await tapGameButton(page, "shop-card-0");
  await expect
    .poll(() =>
      page.evaluate(() =>
        Object.keys(window.__DEFENSEGAME_E2E__?.api?.getUiTapTargets() ?? {}),
      ),
    )
    .not.toContain("shop-sell");
  // The second hold unlocks it. The card is still selected, so Sell returns.
  await holdShopCardUntilLocked(page, false);
  await waitForTapTargets(page, ["shop-sell"]);
  await tapGameButton(page, "shop-sell");
  await expect.poll(() => saveField<number>(page, "gold")).toBeGreaterThan(10);
  await tapGameButton(page, "shop-close");
});

test("shops: sell a bag item to a trader buy request on the Wants tab", async ({
  page,
}) => {
  await gotoE2E(page);
  await page.evaluate(() => {
    window.__DEFENSEGAME_E2E__?.api?.setSave({
      gold: 0,
      night: 3,
      gear: {
        items: [
          {
            uid: 1,
            baseId: "rusty_sword",
            rarity: "common",
            itemLevel: 2,
            affixes: [],
          },
        ],
        equipped: {},
        nextUid: 2,
      },
      shops: {
        trader: null,
        blacksmith: null,
        requests: [
          { kind: "base", baseId: "rusty_sword" },
          { kind: "unique", uniqueId: "worldsplitter" },
        ],
      },
    });
  });
  await waitForTapTargets(page, [TRADER]);
  await tapGameButton(page, TRADER);
  await waitForTapTargets(page, ["shop-tab-wants"]);
  await tapGameButton(page, "shop-tab-wants");
  await waitForTapTargets(page, ["shop-card-0", "shop-card-1"]);
  await tapGameButton(page, "shop-card-0");
  await waitForTapTargets(page, ["shop-fill"]);
  await tapGameButton(page, "shop-fill");
  await expect.poll(() => saveField<number>(page, "gold")).toBeGreaterThan(0);
  await expect
    .poll(() =>
      saveField<unknown[]>(page, "shops.requests").then((r) => r.length),
    )
    .toBe(1);
  await expect
    .poll(() => saveField<unknown[]>(page, "gear.items").then((i) => i.length))
    .toBe(0);
  await tapGameButton(page, "shop-close");
});
