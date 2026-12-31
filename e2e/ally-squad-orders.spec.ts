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
  const clearField = () =>
    page.evaluate(() => {
      window.__DEFENSEGAME_E2E__?.api?.killAllEnemies();
    });
  const tankOf = (
    state: Awaited<ReturnType<typeof read>>,
  ): { x: number; y: number } | undefined =>
    state.allies.find((ally) => ally.role === "tank");
  const healerOf = (
    state: Awaited<ReturnType<typeof read>>,
  ): { x: number; y: number } | undefined =>
    state.allies.find((ally) => ally.role === "healer");

  await expect.poll(async () => (await read()).allies.length).toBe(2);
  const start = await read();
  expect(start.order).toBe("follow");
  expect(start.saveOrder).toBe("follow");
  await clearField();
  await expect
    .poll(async () => {
      const state = await read();
      const tank = tankOf(state);
      const healer = healerOf(state);
      return Boolean(tank && healer && tank.y < 78 && tank.y > healer.y);
    })
    .toBe(true);
  const followed = await read();
  const followTank = tankOf(followed)!;

  await tapGameButton(page, "defense-squad-order");
  await expect.poll(async () => (await read()).order).toBe("hold");
  expect((await read()).saveOrder).toBe("hold");

  await page.evaluate(() => {
    const api = window.__DEFENSEGAME_E2E__?.api;
    const hero = api?.getPlayerPosition();
    if (hero) api?.setPlayerPosition(hero.x, hero.y - 180);
  });
  await expect
    .poll(async () => {
      const held = await read();
      const tank = tankOf(held);
      if (!tank) return false;
      const toPost = Math.hypot(
        tank.x - followed.hero.x,
        tank.y - followed.hero.y,
      );
      const toHero = Math.hypot(tank.x - held.hero.x, tank.y - held.hero.y);
      return toPost < toHero;
    })
    .toBe(true);

  await page.evaluate(({ x, y }) => {
    window.__DEFENSEGAME_E2E__?.api?.setPlayerPosition(x, y);
  }, followed.hero);
  await tapGameButton(page, "defense-squad-order");
  await expect.poll(async () => (await read()).order).toBe("charge");
  await clearField();
  await expect
    .poll(async () => {
      const charged = await read();
      const tank = tankOf(charged);
      const healer = healerOf(charged);
      return Boolean(
        tank && healer && tank.y > followTank.y + 16 && tank.y > healer.y,
      );
    })
    .toBe(true);
  const charged = await read();
  const chargeTank = tankOf(charged)!;

  await tapGameButton(page, "defense-squad-order");
  await expect.poll(async () => (await read()).order).toBe("regroup");
  await clearField();
  await expect
    .poll(async () => {
      const regrouped = await read();
      const tank = tankOf(regrouped);
      if (!tank) return false;
      const chargeDist = Math.hypot(
        chargeTank.x - charged.hero.x,
        chargeTank.y - charged.hero.y,
      );
      const regroupDist = Math.hypot(
        tank.x - regrouped.hero.x,
        tank.y - regrouped.hero.y,
      );
      return regroupDist + 16 < chargeDist;
    })
    .toBe(true);

  await tapGameButton(page, "defense-squad-order");
  await expect.poll(async () => (await read()).order).toBe("follow");
  expect((await read()).saveOrder).toBe("follow");
});
