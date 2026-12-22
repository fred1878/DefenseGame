import { expect, type Page, test } from "@playwright/test";
import { gotoE2E, startDefense } from "./helpers/game";
import { tapGameButton, waitForTapTargets } from "./helpers/touch";

function tapTargetIds(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    Object.keys(window.__DEFENSEGAME_E2E__?.api?.getUiTapTargets() ?? {}),
  );
}

test("gear: open from town, equip a bag item, sell one and close", async ({
  page,
}) => {
  // Many panel taps at software-GL frame rates (~6 fps on CI runners) overrun 90s.
  test.setTimeout(180_000);
  await gotoE2E(page);
  await page.evaluate(() => {
    window.__DEFENSEGAME_E2E__?.api?.setSave({
      gold: 0,
      gear: {
        items: [
          {
            uid: 1,
            baseId: "iron_sword",
            rarity: "magic",
            itemLevel: 2,
            affixes: [],
          },
          {
            uid: 2,
            baseId: "leather_cap",
            rarity: "common",
            itemLevel: 1,
            affixes: [],
          },
        ],
        equipped: {},
        nextUid: 3,
      },
    });
  });
  await waitForTapTargets(page, ["town-gear"]);
  await tapGameButton(page, "town-gear");
  await waitForTapTargets(page, [
    "inv-close",
    "inv-slot-meleeWeapon",
    "inv-bag-0",
    "inv-bag-1",
  ]);

  await tapGameButton(page, "inv-bag-0");
  await waitForTapTargets(page, ["inv-equip", "inv-sell"]);
  await tapGameButton(page, "inv-equip");
  await expect
    .poll(() =>
      page.evaluate(() =>
        Object.keys(
          window.__DEFENSEGAME_E2E__?.api?.getSave()?.gear.equipped ?? {},
        ),
      ),
    )
    .toHaveLength(1);

  // The equipped item is now in its slot; one item is left in the bag.
  await waitForTapTargets(page, ["inv-unequip"]);
  await expect.poll(() => tapTargetIds(page)).not.toContain("inv-bag-1");
  await tapGameButton(page, "inv-bag-0");
  await waitForTapTargets(page, ["inv-sell"]);
  await tapGameButton(page, "inv-sell");
  await expect
    .poll(() =>
      page.evaluate(() => window.__DEFENSEGAME_E2E__?.api?.getSave()?.gold),
    )
    .toBeGreaterThan(0);

  await expect
    .poll(() =>
      page.evaluate(
        () =>
          window.__DEFENSEGAME_E2E__?.api?.getSave()?.gear.items.length ?? 0,
      ),
    )
    .toBe(1);

  await tapGameButton(page, "inv-tab-consumables");
  await expect.poll(() => tapTargetIds(page)).not.toContain("inv-sell");
  await tapGameButton(page, "inv-close");
  await expect.poll(() => tapTargetIds(page)).not.toContain("inv-close");
  await expect.poll(() => tapTargetIds(page)).toContain("town-gear");
});

test("gear: cursed equipment cannot unequip or be swapped out", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await gotoE2E(page);
  await page.evaluate(() => {
    window.__DEFENSEGAME_E2E__?.api?.setSave({
      gold: 0,
      gear: {
        items: [
          {
            uid: 1,
            baseId: "leather_cap",
            rarity: "rare",
            itemLevel: 3,
            affixes: [],
            traits: ["cursed"],
          },
          {
            uid: 2,
            baseId: "iron_helm",
            rarity: "common",
            itemLevel: 2,
            affixes: [],
          },
        ],
        equipped: { helm: 1 },
        nextUid: 3,
      },
    });
  });
  await waitForTapTargets(page, ["town-gear"]);
  await tapGameButton(page, "town-gear");
  await waitForTapTargets(page, ["inv-slot-helm"]);
  await tapGameButton(page, "inv-slot-helm");
  await expect.poll(() => tapTargetIds(page)).not.toContain("inv-unequip");

  await waitForTapTargets(page, ["inv-bag-0"]);
  await tapGameButton(page, "inv-bag-0");
  await waitForTapTargets(page, ["inv-equip"]);
  await tapGameButton(page, "inv-equip");
  await expect
    .poll(() =>
      page.evaluate(
        () => window.__DEFENSEGAME_E2E__?.api?.getSave()?.gear.equipped.helm,
      ),
    )
    .toBe(1);
});

test("gear: bound equipment cannot unequip or be swapped out", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await gotoE2E(page);
  await page.evaluate(() => {
    window.__DEFENSEGAME_E2E__?.api?.setSave({
      gold: 0,
      gear: {
        items: [
          {
            uid: 1,
            baseId: "leather_cap",
            rarity: "magic",
            itemLevel: 3,
            affixes: [],
            traits: ["bound"],
          },
          {
            uid: 2,
            baseId: "iron_helm",
            rarity: "common",
            itemLevel: 2,
            affixes: [],
          },
        ],
        equipped: { helm: 1 },
        nextUid: 3,
      },
    });
  });
  await waitForTapTargets(page, ["town-gear"]);
  await tapGameButton(page, "town-gear");
  await waitForTapTargets(page, ["inv-slot-helm"]);
  await tapGameButton(page, "inv-slot-helm");
  await expect.poll(() => tapTargetIds(page)).not.toContain("inv-unequip");

  await waitForTapTargets(page, ["inv-bag-0"]);
  await tapGameButton(page, "inv-bag-0");
  await waitForTapTargets(page, ["inv-equip"]);
  await tapGameButton(page, "inv-equip");
  await expect
    .poll(() =>
      page.evaluate(
        () => window.__DEFENSEGAME_E2E__?.api?.getSave()?.gear.equipped.helm,
      ),
    )
    .toBe(1);
});

test("gear: the uniques codex narrows by chip and gives the bag back", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await gotoE2E(page);
  await page.evaluate(() => {
    window.__DEFENSEGAME_E2E__?.api?.setSave({
      discoveredUniques: { emberbrand: 2 },
      gear: {
        items: [
          {
            uid: 1,
            baseId: "iron_sword",
            rarity: "magic",
            itemLevel: 2,
            affixes: [],
          },
        ],
        equipped: {},
        nextUid: 2,
      },
    });
  });
  await waitForTapTargets(page, ["town-gear"]);
  await tapGameButton(page, "town-gear");
  await waitForTapTargets(page, ["inv-bag-0"]);
  await tapGameButton(page, "inv-tab-uniques");
  await waitForTapTargets(page, ["inv-codex-group-all", "inv-codex-0"]);

  // The codex holds the bag and the slots under it.
  await expect.poll(() => tapTargetIds(page)).not.toContain("inv-bag-0");
  await expect
    .poll(() => tapTargetIds(page))
    .not.toContain("inv-slot-meleeWeapon");

  // Missing drops the found card; All brings it back.
  await tapGameButton(page, "inv-codex-group-missing");
  await expect.poll(() => tapTargetIds(page)).not.toContain("inv-codex-0");
  await tapGameButton(page, "inv-codex-group-all");
  await waitForTapTargets(page, ["inv-codex-0"]);

  // Back on the Gear tab the bag answers again.
  await tapGameButton(page, "inv-tab-gear");
  await waitForTapTargets(page, ["inv-bag-0"]);
});

test("gear: a won night drops loot into the bag", async ({ page }) => {
  await gotoE2E(page);
  await startDefense(page);
  await page.evaluate(() => {
    const api = window.__DEFENSEGAME_E2E__?.api;
    api?.setGodMode(true);
    api?.setSpawnPlanComplete(true);
    api?.killAllEnemies();
  });
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const s = window.__DEFENSEGAME_E2E__;
          return s?.scene === "Town"
            ? (s.api?.getSave()?.gear.items.length ?? 0)
            : 0;
        }),
      { timeout: 30_000 },
    )
    .toBeGreaterThan(0);
});
