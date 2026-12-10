import { test, expect } from "@playwright/test";
import {
  getTapTarget,
  tapCanvas,
  tapUntil,
  waitForTapTargets,
} from "./helpers/touch";

async function gotoNightEnd(page: import("@playwright/test").Page) {
  await page.addInitScript(() => {
    localStorage.removeItem("defensegame-e2e-save");
  });
  await page.goto("/?e2e=1&manualReturn=1", { waitUntil: "networkidle" });
  await expect
    .poll(
      async () =>
        page.evaluate(
          () =>
            window.__DEFENSEGAME_E2E__?.ready === true &&
            window.__DEFENSEGAME_E2E__?.scene === "Town",
        ),
      { timeout: 45_000 },
    )
    .toBe(true);
  await page.evaluate(() => {
    const api = window.__DEFENSEGAME_E2E__?.api;
    const save = api?.getSave();
    if (!api || !save) return;
    api.setSave({
      night: 6,
      gold: 500,
      buildings: { ...save.buildings, yard: 3 },
      defense: {
        ...save.defense,
        structures: [
          {
            uid: "s1",
            typeId: "palisade",
            tileX: 2,
            tileY: 4,
            level: 1,
            hp: 40,
          },
          {
            uid: "s2",
            typeId: "palisade",
            tileX: 4,
            tileY: 6,
            level: 1,
            hp: 0,
            ruined: true,
          },
        ],
      },
    });
    api.startNight();
  });
  await expect
    .poll(
      async () =>
        page.evaluate(
          () =>
            window.__DEFENSEGAME_E2E__?.scene === "Defense" &&
            window.__DEFENSEGAME_E2E__?.ready === true,
        ),
      { timeout: 30_000 },
    )
    .toBe(true);
  await page.evaluate(() => {
    const api = window.__DEFENSEGAME_E2E__?.api;
    api?.setManualReturnToTown(true);
    api?.setSpawnPlanComplete();
    api?.forceWinNight();
  });
  await expect
    .poll(
      async () =>
        page.evaluate(
          () =>
            window.__DEFENSEGAME_E2E__?.api?.nightEnded() === true &&
            window.__DEFENSEGAME_E2E__?.api?.hasReturnButton() === true,
        ),
      { timeout: 20_000 },
    )
    .toBe(true);
}

test.describe("night end repair", () => {
  test("Repair all pays once and rebuilds a ruin", async ({ page }) => {
    await gotoNightEnd(page);
    await waitForTapTargets(page, ["defense-repair-all"]);

    const before = await page.evaluate(() => {
      const api = window.__DEFENSEGAME_E2E__?.api;
      return { gold: api?.getSave()?.gold ?? 0 };
    });
    expect(before.gold).toBeGreaterThan(0);

    const paid = await getTapTarget(page, "defense-repair-all");
    const done = () =>
      page.evaluate(
        () =>
          !(
            "defense-repair-all" in
            (window.__DEFENSEGAME_E2E__?.api?.getUiTapTargets() ?? {})
          ),
      );
    expect(await tapUntil(page, paid, done)).toBe(true);

    const after = await page.evaluate(() => {
      const api = window.__DEFENSEGAME_E2E__?.api;
      const save = api?.getSave();
      return {
        gold: save?.gold ?? 0,
        structures: save?.defense.structures.map((s) => ({
          uid: s.uid,
          hp: s.hp,
          ruined: s.ruined ?? false,
        })),
      };
    });
    // One payment, and the ruin is standing again at full HP.
    expect(after.gold).toBeLessThan(before.gold);
    expect(after.structures).toEqual([
      { uid: "s1", hp: 120, ruined: false },
      { uid: "s2", hp: 120, ruined: false },
    ]);

    // The offer is gone, so a tap on the old spot cannot charge again.
    const gold = after.gold;
    await tapCanvas(page, paid.x, paid.y);
    await page.waitForTimeout(300);
    expect(
      await page.evaluate(
        () => window.__DEFENSEGAME_E2E__?.api?.getSave()?.gold ?? 0,
      ),
    ).toBe(gold);
  });
});
