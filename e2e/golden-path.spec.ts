import { type Page, test, expect } from "@playwright/test";
import {
  closeBootHandle,
  newDefenseBootedPage,
  waitCombatAttackIdle,
  type BootHandle,
} from "./helpers/hooks";
import { gotoE2E, startDefense } from "./helpers/game";
import { tapCanvas, tapGameButton } from "./helpers/touch";

async function apiEval(page: Page, body: string) {
  return page.evaluate((code) => {
    const api = window.__DEFENSEGAME_E2E__?.api;
    if (!api) throw new Error("E2E api missing");
    // eslint-disable-next-line no-new-func
    return new Function("api", `return (${code})`)(api);
  }, body);
}

test.describe("golden paths — combat", () => {
  test.describe.configure({ mode: "serial" });

  let boot: BootHandle;

  test.beforeAll(async ({ browser }) => {
    boot = await newDefenseBootedPage(browser);
  });

  test.afterAll(async () => {
    await closeBootHandle(boot);
  });

  test("defense-movement", async () => {
    const page = boot.page;
    const before = await page.evaluate(
      () => window.__DEFENSEGAME_E2E__?.player,
    );
    expect(before).toBeTruthy();
    const beforeX = before!.x;
    await apiEval(page, "api.setStick(1, 0)");
    await expect
      .poll(
        async () =>
          page.evaluate(() => window.__DEFENSEGAME_E2E__?.player?.x ?? beforeX),
        { timeout: 15_000 },
      )
      .toBeGreaterThan(beforeX + 4);
    await apiEval(page, "api.clearStick()");
  });

  test("defense-melee-fx", async () => {
    const page = boot.page;
    await waitCombatAttackIdle(page);
    // The flag is per page: a swing from an earlier test must not pass this one.
    await apiEval(page, "api.clearPlayerMeleeFxFlag()");
    // Real canvas tap on the ATK button (default mode is melee). The flag only
    // latches on a real arc, so a tap the game never turned into a swing leaves
    // it unset and the test cannot recover. A failed run showed three taps in
    // 15 s: retapping only while the phase read "idle" starved the retry when the
    // phase stayed busy, so tap on a timer instead. A tap during a swing is
    // harmless (it is rejected or queued).
    const atk = await tapGameButton(page, "combat-atk");
    let lastTap = Date.now();
    try {
      await expect
        .poll(
          async () => {
            const seen = await page.evaluate(
              () => window.__DEFENSEGAME_E2E__?.flags.meleeFxSpawned ?? 0,
            );
            if (seen !== 0) return seen;
            if (Date.now() - lastTap > 1_500) {
              lastTap = Date.now();
              await tapCanvas(page, atk.x, atk.y);
            }
            return 0;
          },
          { timeout: 20_000, intervals: [250] },
        )
        .toBe(1);
    } catch {
      // Name the broken link in plain text: the interplay of these values says
      // whether the swing, the mode or the button was the problem.
      const state = await page.evaluate(() => ({
        meleeFxSpawned: window.__DEFENSEGAME_E2E__?.flags.meleeFxSpawned,
        attackPhase: window.__DEFENSEGAME_E2E__?.flags.attackPhase,
        attackMode: window.__DEFENSEGAME_E2E__?.api?.getAttackMode(),
        atkPressed:
          window.__DEFENSEGAME_E2E__?.api?.isUiButtonPressed("combat-atk"),
      }));
      expect(
        false,
        `no melee arc after 20 s of timed re-taps: ${JSON.stringify(state)}`,
      ).toBe(true);
    }
  });

  test("defense-ranged-projectile", async () => {
    const page = boot.page;
    await waitCombatAttackIdle(page);
    // A thrown stone can spawn and hit the nearby grunt between two Node-side
    // polls on a loaded runner, so watch every frame in the page and re-issue
    // the throw while the player is idle (the first one may have been rejected
    // if the previous swing was still finishing).
    const sawProjectile = await page.evaluate(
      () =>
        new Promise<boolean>((resolve) => {
          const e2e = window.__DEFENSEGAME_E2E__;
          const api = e2e?.api;
          const deadline = performance.now() + 15_000;
          const tick = (): void => {
            if (!e2e || !api) {
              resolve(false);
              return;
            }
            if (api.getProjectileCount() > 0) {
              resolve(true);
              return;
            }
            if (performance.now() > deadline) {
              resolve(false);
              return;
            }
            if ((e2e.flags.attackPhase ?? "idle") === "idle") api.tapRanged();
            requestAnimationFrame(tick);
          };
          tick();
        }),
    );
    expect(sawProjectile).toBe(true);
    const stoneOk = await apiEval(page, "api.textureLoaded('fx_stone_throw')");
    expect(stoneOk).toBe(true);
  });
});

test.describe("golden paths — night result", () => {
  test.beforeEach(async ({ page }) => {
    await gotoE2E(page);
    await startDefense(page);
  });

  test("night-win", async ({ page }) => {
    const goldBefore = await apiEval(page, "api.getSave()?.gold ?? 0");
    const nightBefore = await apiEval(page, "api.getSave()?.night ?? 1");
    await apiEval(page, "api.setGodMode(true)");
    await apiEval(page, "api.forceWinNight()");
    await expect
      .poll(async () => apiEval(page, "api.getSave()?.night ?? 1"), {
        timeout: 15_000,
      })
      .toBe(nightBefore + 1);
    const goldAfter = await apiEval(page, "api.getSave()?.gold ?? 0");
    expect(goldAfter).toBeGreaterThan(goldBefore);
  });

  test("night-lose", async ({ page }) => {
    const goldBefore = await apiEval(page, "api.getSave()?.gold ?? 0");
    await apiEval(page, "api.damagePlayer(9999)");
    await expect
      .poll(async () => apiEval(page, "api.getSave()?.gold ?? 0"), {
        timeout: 15_000,
      })
      .toBeGreaterThan(goldBefore);
  });

  test("night-lose-retry-win", async ({ page }) => {
    const nightBefore = await apiEval(page, "api.getSave()?.night ?? 1");
    await apiEval(page, "api.damagePlayer(9999)");
    await expect
      .poll(
        async () =>
          page.evaluate(() => window.__DEFENSEGAME_E2E__?.scene === "Town"),
        { timeout: 15_000 },
      )
      .toBe(true);
    await startDefense(page);
    await apiEval(page, "api.setGodMode(true)");
    await apiEval(page, "api.forceWinNight()");
    await expect
      .poll(async () => apiEval(page, "api.getSave()?.night ?? 1"), {
        timeout: 15_000,
      })
      .toBe(nightBefore + 1);
  });
});
