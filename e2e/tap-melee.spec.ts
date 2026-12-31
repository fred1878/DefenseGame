/**
 * tapMelee harness E2E: the debug melee tap keeps the facing that movement
 * left on the hero, spawns one grunt 48 world units ahead along that facing
 * when the field is empty, and starts a melee swing.
 */
import { test, expect, type Page } from "@playwright/test";
import {
  closeBootHandle,
  newDefenseBootedPage,
  waitCombatAttackIdle,
  type BootHandle,
} from "./helpers/hooks";

function meleeSwings(page: Page): Promise<number> {
  return page.evaluate(
    () => window.__DEFENSEGAME_E2E__?.api?.getMeleeSwingCount() ?? 0,
  );
}

test.describe("tapMelee", () => {
  test.describe.configure({ mode: "serial" });

  let boot: BootHandle;
  let page: Page;

  test.beforeAll(async ({ browser }) => {
    boot = await newDefenseBootedPage(browser);
    page = boot.page;
  });

  test.afterAll(async () => {
    await closeBootHandle(boot);
  });

  test.beforeEach(async () => {
    await page.evaluate(() => {
      const api = window.__DEFENSEGAME_E2E__?.api;
      api?.killAllEnemies();
      api?.setAutoAttackEnabled(false);
      api?.setGodMode(true);
      api?.setSpawnPlanComplete(false);
    });
    await waitCombatAttackIdle(page);
  });

  test("spawns a grunt ahead along the east facing movement left", async () => {
    await page.evaluate(() => {
      const api = window.__DEFENSEGAME_E2E__?.api;
      api?.setPlayerPosition(0, 0);
    });
    await page.evaluate(() =>
      window.__DEFENSEGAME_E2E__?.api?.setStick(1, 0, 250),
    );
    await waitCombatAttackIdle(page);

    const swingsBefore = await meleeSwings(page);
    const tapped = await page.evaluate(() => {
      const api = window.__DEFENSEGAME_E2E__?.api;
      if (!api) throw new Error("E2E api missing");
      api.tapMelee();
      return {
        mode: api.getAttackMode(),
        player: api.getPlayerPosition(),
        enemies: api.getLivingEnemies(),
      };
    });

    expect(tapped.mode).toBe("melee");
    expect(tapped.enemies).toHaveLength(1);
    const foe = tapped.enemies[0]!;
    const ahead = foe.x - tapped.player.x;
    expect(ahead).toBeGreaterThan(30);
    // Spawn is exactly 48 units along the facing; trig can land a hair over.
    expect(ahead).toBeLessThanOrEqual(48 + 1e-6);
    expect(Math.abs(foe.y - tapped.player.y)).toBeLessThan(12);
    await expect
      .poll(() => meleeSwings(page), { timeout: 5_000 })
      .toBeGreaterThan(swingsBefore);
  });

  test("spawns a grunt ahead along a south facing movement left", async () => {
    await page.evaluate(() => {
      const api = window.__DEFENSEGAME_E2E__?.api;
      api?.setPlayerPosition(0, 0);
    });
    await page.evaluate(() =>
      window.__DEFENSEGAME_E2E__?.api?.setStick(0, 1, 250),
    );
    await waitCombatAttackIdle(page);

    const tapped = await page.evaluate(() => {
      const api = window.__DEFENSEGAME_E2E__?.api;
      if (!api) throw new Error("E2E api missing");
      api.tapMelee();
      return {
        player: api.getPlayerPosition(),
        enemies: api.getLivingEnemies(),
      };
    });

    expect(tapped.enemies).toHaveLength(1);
    const foe = tapped.enemies[0]!;
    const ahead = foe.y - tapped.player.y;
    expect(ahead).toBeGreaterThan(30);
    // Spawn is exactly 48 units along the facing; trig can land a hair over.
    expect(ahead).toBeLessThanOrEqual(48 + 1e-6);
    expect(Math.abs(foe.x - tapped.player.x)).toBeLessThan(12);
  });

  test("still swings without spawning when an enemy is already alive", async () => {
    await page.evaluate(() =>
      window.__DEFENSEGAME_E2E__?.api?.spawnTestEnemyByDef("grunt", 60, 0),
    );
    await expect
      .poll(
        () =>
          page.evaluate(
            () => window.__DEFENSEGAME_E2E__?.api?.getLivingEnemies().length,
          ),
        { timeout: 5_000 },
      )
      .toBe(1);

    const swingsBefore = await meleeSwings(page);
    const after = await page.evaluate(() => {
      const api = window.__DEFENSEGAME_E2E__?.api;
      if (!api) throw new Error("E2E api missing");
      api.tapMelee();
      return api.getLivingEnemies().length;
    });

    expect(after).toBe(1);
    await expect
      .poll(() => meleeSwings(page), { timeout: 5_000 })
      .toBeGreaterThan(swingsBefore);
  });
});
