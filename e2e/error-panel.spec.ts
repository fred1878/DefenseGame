import { test, expect } from "@playwright/test";
import { gotoE2E } from "./helpers/game";

test.describe("error panel", () => {
  test("records, clears, drags, closes and reloads", async ({ page }) => {
    await gotoE2E(page, { waitForAssets: false });
    const root = page.locator("#error-panel-overlay");
    const reopen = page.locator("#error-panel-overlay-reopen");
    const title = page.locator("#error-panel-overlay .ep-title");
    const list = page.locator("#error-panel-overlay .ep-list");
    await expect(root).toBeVisible();
    await page.locator("#error-panel-overlay .ep-clear").tap();
    await expect(title).toHaveText("Errors · 0");
    await expect(list).toContainText("No errors yet");

    await page.evaluate(() => {
      console.error("e2e-panel-boom");
      console.error("e2e-panel-boom");
    });
    await expect(title).toHaveText("Errors · 2");
    await expect(list).toContainText("e2e-panel-boom (x2)");

    await page.locator("#error-panel-overlay .ep-clear").tap();
    await expect(title).toHaveText("Errors · 0");
    await expect(list).toContainText("No errors yet");

    const handle = page.locator("#error-panel-overlay .ep-drag");
    const before = await root.boundingBox();
    const handleBox = await handle.boundingBox();
    if (!before || !handleBox) throw new Error("error panel box missing");
    const startX = handleBox.x + handleBox.width / 2;
    const startY = handleBox.y + handleBox.height / 2;
    await page.mouse.move(startX, startY);
    await page.mouse.down();
    await page.mouse.move(startX + 60, startY + 80, { steps: 4 });
    await page.mouse.up();
    const after = await root.boundingBox();
    if (!after) throw new Error("error panel box missing after drag");
    expect(after.x).toBeGreaterThan(before.x + 40);
    expect(after.y).toBeGreaterThan(before.y + 60);

    await page.locator("#error-panel-overlay .ep-close").tap();
    await expect(root).toBeHidden();
    await expect(reopen).toBeVisible();
    await page.evaluate(() => console.error("e2e-while-closed"));
    await expect(reopen).toHaveText("Errors · 1");
    await reopen.tap();
    await expect(root).toBeVisible();
    await expect(reopen).toBeHidden();
    await expect(list).toContainText("e2e-while-closed");

    await page.reload({ waitUntil: "networkidle" });
    await expect
      .poll(
        () => page.evaluate(() => window.__DEFENSEGAME_E2E__?.ready === true),
        { timeout: 45_000 },
      )
      .toBe(true);
    await expect(root).toBeVisible();
    await expect(list).toContainText("e2e-while-closed");
    const reloaded = await root.boundingBox();
    if (!reloaded) throw new Error("error panel box missing after reload");
    expect(Math.abs(reloaded.x - after.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(reloaded.y - after.y)).toBeLessThanOrEqual(1);
  });
});
