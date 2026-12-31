import { expect, test } from "@playwright/test";
import { gotoE2E, startDefense } from "./helpers/game";
import { tapGameButton, waitForTapTargets } from "./helpers/touch";

const POLL_MS = 20_000;
/**
 * Charge intercept is 476 wu and the threat scan is 420 wu. The default field
 * half-height is 704, so park 600 wu south of the hero: inside the field,
 * outside intercept, and off the north wall.
 */
const PARK_OFF_Y = 600;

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
    api?.setAutoAttackEnabled(false);
  });
  await startDefense(page);
  await waitForTapTargets(page, ["defense-squad-order"]);

  const read = () =>
    page.evaluate(() => {
      const api = window.__DEFENSEGAME_E2E__?.api;
      return {
        scene: window.__DEFENSEGAME_E2E__?.scene ?? null,
        order: api?.getAllySquadOrder() ?? null,
        saveOrder: api?.getSave()?.allySquadOrder ?? "follow",
        allies: api?.getContractAllyPositions() ?? [],
        hero: api?.getPlayerPosition() ?? { x: 0, y: 0 },
      };
    });
  // Waves stay off. One living grunt keeps an empty field from ending the
  // night, and parking it each poll stops the chaser from walking into
  // intercept range and collapsing Follow/Charge onto the same fight.
  const parkField = () =>
    page.evaluate((parkOffY) => {
      const api = window.__DEFENSEGAME_E2E__?.api;
      if (!api) return;
      api.setSpawnPlanComplete(true);
      const hero = api.getPlayerPosition();
      const halfH = api.getDefenseHalfHeight();
      const margin = 40;
      let parkY = hero.y + parkOffY;
      if (parkY > halfH - margin) parkY = hero.y - parkOffY;
      parkY = Math.max(-halfH + margin, Math.min(halfH - margin, parkY));
      let enemies = api.getLivingEnemies();
      if (enemies.length === 0) {
        api.spawnTestEnemy(0, parkY - hero.y);
        enemies = api.getLivingEnemies();
      }
      for (const enemy of enemies) {
        api.offsetEnemyById(enemy.id, hero.x - enemy.x, parkY - enemy.y);
      }
    }, PARK_OFF_Y);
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
  const poll = { timeout: POLL_MS };

  await expect.poll(async () => (await read()).allies.length, poll).toBe(2);
  const start = await read();
  expect(start.scene).toBe("Defense");
  expect(start.order).toBe("follow");
  expect(start.saveOrder).toBe("follow");
  await parkField();
  await expect
    .poll(async () => {
      await parkField();
      const state = await read();
      const tank = tankOf(state);
      const healer = healerOf(state);
      if (!tank || !healer) return false;
      const tankDist = dist(tank, state.hero);
      return tankDist > 40 && tankDist < 80 && dist(healer, tank) > 24;
    }, poll)
    .toBe(true);
  const followed = await read();
  const followTank = tankOf(followed)!;
  const followDist = dist(followTank, followed.hero);

  await tapGameButton(page, "defense-squad-order");
  await expect.poll(async () => (await read()).order, poll).toBe("hold");
  expect((await read()).saveOrder).toBe("hold");

  await page.evaluate(() => {
    const api = window.__DEFENSEGAME_E2E__?.api;
    const hero = api?.getPlayerPosition();
    if (hero) api?.setPlayerPosition(hero.x, hero.y - 180);
  });
  await parkField();
  const holdStarted = Date.now();
  await expect
    .poll(async () => {
      await parkField();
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
  await expect.poll(async () => (await read()).order, poll).toBe("charge");
  await parkField();
  await expect
    .poll(async () => {
      await parkField();
      const charged = await read();
      const tank = tankOf(charged);
      const healer = healerOf(charged);
      if (!tank || !healer) return false;
      const chargeDist = dist(tank, charged.hero);
      // Live posts settle near Follow 74 and Charge 98. The unit-test gap of
      // 24 wu assumes an exact 56/112 lead; pathing leaves about 23 wu here.
      return (
        chargeDist > followDist + 16 &&
        chargeDist > 90 &&
        chargeDist < 150 &&
        dist(healer, charged.hero) < 200
      );
    }, poll)
    .toBe(true);
  const charged = await read();
  const chargeTank = tankOf(charged)!;
  const chargeDist = dist(chargeTank, charged.hero);

  await tapGameButton(page, "defense-squad-order");
  await expect.poll(async () => (await read()).order, poll).toBe("regroup");
  await parkField();
  await expect
    .poll(async () => {
      await parkField();
      const regrouped = await read();
      const tank = tankOf(regrouped);
      if (!tank) return false;
      const regroupDist = dist(tank, regrouped.hero);
      return regroupDist < 70 && regroupDist + 16 < chargeDist;
    }, poll)
    .toBe(true);

  await tapGameButton(page, "defense-squad-order");
  await expect.poll(async () => (await read()).order, poll).toBe("follow");
  expect((await read()).saveOrder).toBe("follow");
});
