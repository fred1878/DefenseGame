import { expect, test } from "@playwright/test";
import { gotoE2E, startDefense } from "./helpers/game";
import { tapGameButton, waitForTapTargets } from "./helpers/touch";

test("squad order button cycles orders and moves contract allies", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await gotoE2E(page);
  await page.evaluate(() => {
    const api = window.__DEFENSEGAME_E2E__?.api;
    api?.setSave({
      night: 1,
      allies: [
        { allyId: "militia-captain", nightsLeft: 2 },
        { allyId: "chapel-medic", nightsLeft: 2 },
      ],
    });
    api?.setGodMode(true);
  });
  await startDefense(page);
  await waitForTapTargets(page, ["defense-squad-order"]);

  const read = () =>
    page.evaluate(() => {
      const api = window.__DEFENSEGAME_E2E__?.api;
      return {
        order: api?.getAllySquadOrder() ?? null,
        saveOrder: api?.getSave()?.allySquadOrder ?? "follow",
        allies: api?.getContractAllyPositions() ?? [],
        hero: api?.getPlayerPosition() ?? { x: 0, y: 0 },
      };
    });

  await expect.poll(async () => (await read()).allies.length).toBe(2);
  const start = await read();
  expect(start.order).toBe("follow");
  expect(start.saveOrder).toBe("follow");

  await tapGameButton(page, "defense-squad-order");
  await expect.poll(async () => (await read()).order).toBe("hold");
  expect((await read()).saveOrder).toBe("hold");

  const followTank = start.allies.find((ally) => ally.role === "tank")!;

  await page.evaluate(() => {
    const api = window.__DEFENSEGAME_E2E__?.api;
    const hero = api?.getPlayerPosition();
    if (hero) api?.setPlayerPosition(hero.x, hero.y - 180);
  });
  await page.waitForTimeout(900);
  const held = await read();
  const holdTank = held.allies.find((ally) => ally.role === "tank")!;
  const holdToPost = Math.hypot(
    holdTank.x - start.hero.x,
    holdTank.y - start.hero.y,
  );
  const holdToHero = Math.hypot(
    holdTank.x - held.hero.x,
    holdTank.y - held.hero.y,
  );
  expect(holdToPost).toBeLessThan(holdToHero);

  await page.evaluate(() => {
    const api = window.__DEFENSEGAME_E2E__?.api;
    api?.setPlayerPosition(start.hero.x, start.hero.y);
  });
  await tapGameButton(page, "defense-squad-order");
  await expect.poll(async () => (await read()).order).toBe("charge");
  await page.evaluate(() => {
    window.__DEFENSEGAME_E2E__?.api?.spawnTestEnemy(0, 220);
  });
  await page.waitForTimeout(900);
  const charged = await read();
  const chargeTank = charged.allies.find((ally) => ally.role === "tank")!;
  const chargeHealer = charged.allies.find((ally) => ally.role === "healer")!;
  expect(chargeTank.y).toBeGreaterThan(chargeHealer.y);
  expect(chargeTank.y).toBeGreaterThan(followTank.y - 12);

  await tapGameButton(page, "defense-squad-order");
  await expect.poll(async () => (await read()).order).toBe("regroup");
  await tapGameButton(page, "defense-squad-order");
  await expect.poll(async () => (await read()).order).toBe("follow");
  expect((await read()).saveOrder).toBe("follow");
});
