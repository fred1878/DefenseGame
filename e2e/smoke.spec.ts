import { test, expect, type Page } from "@playwright/test";
import { COMBAT_FX_TEXTURE } from "../src/content/assets";
import { e2eApi, startDefense } from "./helpers/game";
import {
  closeBootHandle,
  newTownBootedPage,
  type BootHandle,
} from "./helpers/hooks";

test.describe("smoke", () => {
  // The three checks share one boot; only the last one changes scene.
  test.describe.configure({ mode: "serial" });

  let boot: BootHandle;
  let page: Page;

  test.beforeAll(async ({ browser }) => {
    boot = await newTownBootedPage(browser);
    page = boot.page;
  });

  test.afterAll(async () => {
    await closeBootHandle(boot);
  });

  test("smoke-boot-town", async () => {
    const scene = await page.evaluate(() => window.__DEFENSEGAME_E2E__?.scene);
    expect(scene).toBe("Town");
    await expect(page.locator("#game")).toBeVisible();
  });

  test("smoke-assets", async () => {
    // `gotoE2E` already waited for `assetsLoaded`, so only the textures a night
    // needs are asserted here.
    const keys = [
      COMBAT_FX_TEXTURE.fireBolt,
      COMBAT_FX_TEXTURE.stoneThrow,
      COMBAT_FX_TEXTURE.playerMelee,
    ];
    for (const key of keys) {
      const ok = await e2eApi(page).eval<boolean>(
        `api.textureLoaded(${JSON.stringify(key)})`,
      );
      expect(ok).toBe(true);
    }
  });

  test("smoke-enter-defense", async () => {
    await startDefense(page);
    const player = await page.evaluate(
      () => window.__DEFENSEGAME_E2E__?.player,
    );
    expect(player).not.toBeNull();
  });

  // Temporary: proves the failure-only Playwright report upload (PR proof run).
  test("fails on purpose: artifact upload proof", () => {
    expect(1).toBe(2);
  });
});
