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
  const settleField = () =>
    page.evaluate(() => {
      const api = window.__DEFENSEGAME_E2E__?.api;
      api?.killAllEnemies();
      api?.setSpawnPlanComplete(true);
      api?.spawnTestEnemy(640, 640);
    });
  const tankOf = (
    state: Awaited<ReturnType<typeof read>>,
  ): { x: number; y: number } | undefined =>
    state.allies.find((ally) => ally.role === "tank");
  const healerOf = (
    state: Awaited<ReturnType<typeof read>>,
  ): { x: number; y: number } | undefined =>
    state.allies.find((ally) => ally.role === "healer");
  const dist = (
    a: { x: number; y: number },
    b: { x: number; y: number },
  ): number => Math.hypot(a.x - b.x, a.y - b.y);
  const poll = { timeout: 20_000 };

  await expect.poll(async () => (await read()).allies.length).toBe(2);
  const start = await read();
  expect(start.order).toBe("follow");
  expect(start.saveOrder).toBe("follow");
  await settleField();
  await expect
    .poll(async () => {
      const state = await read();
      const tank = tankOf(state);
      const healer = healerOf(state);
      if (!tank || !healer) return false;
      const tankDist = dist(tank, state.hero);
      return tankDist > 36 && tankDist < 120 && dist(healer, tank) > 24;
    }, poll)
    .toBe(true);
  const followed = await read();
  const followTank = tankOf(followed)!;
  const followDist = dist(followTank, followed.hero);

  await tapGameButton(page, "defense-squad-order");
  await expect.poll(async () => (await read()).order).toBe("hold");
  expect((await read()).saveOrder).toBe("hold");

  await page.evaluate(() => {
    const api = window.__DEFENSEGAME_E2E__?.api;
    const hero = api?.getPlayerPosition();
    if (hero) api?.setPlayerPosition(hero.x, hero.y - 180);
  });
  await settleField();
  const holdStarted = Date.now();
  await expect
    .poll(async () => {
      if (Date.now() - holdStarted < 1_200) return false;
      const held = await read();
      const tank = tankOf(held);
      if (!tank) return false;
      const toPost = dist(tank, followed.hero);
      const toHero = dist(tank, held.hero);
      return toPost < 120 && toPost + 24 < toHero;
    }, poll)
    .toBe(true);

  await page.evaluate(({ x, y }) => {
    window.__DEFENSEGAME_E2E__?.api?.setPlayerPosition(x, y);
  }, followed.hero);
  await tapGameButton(page, "defense-squad-order");
  await expect.poll(async () => (await read()).order).toBe("charge");
  await settleField();
  await expect
    .poll(async () => {
      const charged = await read();
      const tank = tankOf(charged);
      const healer = healerOf(charged);
      if (!tank || !healer) return false;
      const chargeDist = dist(tank, charged.hero);
      return (
        chargeDist > followDist + 24 &&
        chargeDist < 180 &&
        dist(healer, charged.hero) < 200
      );
    }, poll)
    .toBe(true);
  const charged = await read();
  const chargeTank = tankOf(charged)!;
  const chargeDist = dist(chargeTank, charged.hero);

  await tapGameButton(page, "defense-squad-order");
  await expect.poll(async () => (await read()).order).toBe("regroup");
  await settleField();
  await expect
    .poll(async () => {
      const regrouped = await read();
      const tank = tankOf(regrouped);
      if (!tank) return false;
      const regroupDist = dist(tank, regrouped.hero);
      return regroupDist < 70 && regroupDist + 16 < chargeDist;
    }, poll)
    .toBe(true);

  await tapGameButton(page, "defense-squad-order");
  await expect.poll(async () => (await read()).order).toBe("follow");
  expect((await read()).saveOrder).toBe("follow");
});
