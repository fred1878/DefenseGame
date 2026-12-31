import { expect, type Page, test } from "@playwright/test";
import { gotoE2E, startDefense } from "./helpers/game";
import {
  holdCanvas,
  releasePointer,
  resolveSettledTapTarget,
  tapGameButton,
  waitForTapTargets,
} from "./helpers/touch";

const TRADER = "town-building-town_market_stall";
const BLACKSMITH = "town-building-town_special_moon_brazier";

function saveField<T>(page: Page, pick: string): Promise<T> {
  return page.evaluate((p) => {
    const save = window.__DEFENSEGAME_E2E__?.api?.getSave() as
      | Record<string, unknown>
      | undefined;
    return p
      .split(".")
      .reduce<unknown>(
        (o, k) => (o as Record<string, unknown> | undefined)?.[k],
        save,
      );
  }, pick) as Promise<T>;
}

async function openShopAndBuyFirst(page: Page, building: string) {
  await page.evaluate(() => {
    window.__DEFENSEGAME_E2E__?.api?.setSave({ gold: 5000, night: 3 });
  });
  await waitForTapTargets(page, [building]);
  await tapGameButton(page, building);
  await waitForTapTargets(page, ["shop-close", "shop-tab-sell", "shop-card-0"]);
  await tapGameButton(page, "shop-card-0");
  await waitForTapTargets(page, ["shop-buy", "shop-buyEquip"]);
  await tapGameButton(page, "shop-buy");
  await expect.poll(() => saveField<number>(page, "gold")).toBeLessThan(5000);
}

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
  const lockedUids = () =>
    saveField<number[] | undefined>(page, "gear.lockedUids").then(
      (u) => u ?? [],
    );
  const holdCard0 = async () => {
    const at = await resolveSettledTapTarget(page, "shop-card-0", {
      timeout: 60_000,
      tapLastIfUnsettled: true,
    });
    await holdCanvas(page, at.x, at.y);
    // Longer than the 450ms lock hold, so the game sees one hold, not a tap.
    await page.waitForTimeout(900);
    await releasePointer(page);
  };
  await waitForTapTargets(page, [BLACKSMITH]);
  await tapGameButton(page, BLACKSMITH);
  await waitForTapTargets(page, ["shop-tab-sell"]);
  await tapGameButton(page, "shop-tab-sell");
  await waitForTapTargets(page, ["shop-card-0"]);
  await holdCard0();
  await expect.poll(lockedUids, { timeout: 15_000 }).toContain(1);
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
  await holdCard0();
  await expect.poll(lockedUids).toEqual([]);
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
