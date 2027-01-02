import { expect, type Page, test } from "@playwright/test";
import { gotoE2E } from "./helpers/game";
import { getTapTarget, tapCanvas, waitForTapTargets } from "./helpers/touch";

const STALL = "town-building-town_market_stall_daylit";

function tapTargetIds(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    Object.keys(window.__DEFENSEGAME_E2E__?.api?.getUiTapTargets() ?? {}),
  );
}

async function tapTarget(page: Page, id: string): Promise<void> {
  const pt = await getTapTarget(page, id);
  await tapCanvas(page, pt.x, pt.y);
}

test("save menu: open from the daylit stall, close, and reopen", async ({
  page,
}) => {
  await gotoE2E(page);
  await waitForTapTargets(page, [STALL]);
  await tapTarget(page, STALL);
  await waitForTapTargets(page, ["save-menu-close", "save-menu-save"]);

  await tapTarget(page, "save-menu-close");
  await expect.poll(() => tapTargetIds(page)).not.toContain("save-menu-close");
  expect(await page.evaluate(() => window.__DEFENSEGAME_E2E__?.scene)).toBe(
    "Town",
  );

  await tapTarget(page, STALL);
  await waitForTapTargets(page, ["save-menu-close", "save-menu-slot-0"]);
  const ids = await tapTargetIds(page);
  expect(ids).toContain("save-menu-slot-4");
  expect(ids).not.toContain("save-menu-confirm");

  // Slot 1 mirrors the autosaved run; a blank slot offers Save and Start New Save.
  await tapTarget(page, "save-menu-slot-1");
  await waitForTapTargets(page, ["save-menu-save", "save-menu-start-new"]);
});

test("save menu: save the current run into a blank slot, which becomes live", async ({
  page,
}) => {
  await gotoE2E(page);
  await waitForTapTargets(page, [STALL]);
  await page.evaluate(() =>
    window.__DEFENSEGAME_E2E__?.api?.setSave({ night: 6, gold: 842 }),
  );
  const stored = () =>
    page.evaluate(() => {
      const slot = (i: number) => {
        const raw = localStorage.getItem(`defensegame-e2e-save-slot-${i}`);
        return raw
          ? (JSON.parse(raw) as { save: { night: number; gold: number } }).save
          : null;
      };
      const summary = (i: number) => {
        const save = slot(i);
        return save ? { night: save.night, gold: save.gold } : null;
      };
      return {
        active: localStorage.getItem("defensegame-e2e-active-slot"),
        first: summary(0),
        second: summary(1),
      };
    });
  expect((await stored()).second).toBeNull();

  await tapTarget(page, STALL);
  await waitForTapTargets(page, ["save-menu-close", "save-menu-slot-1"]);
  await tapTarget(page, "save-menu-slot-1");
  await waitForTapTargets(page, ["save-menu-save", "save-menu-start-new"]);
  const saveAt = await getTapTarget(page, "save-menu-save");
  const newAt = await getTapTarget(page, "save-menu-start-new");
  expect(saveAt.x).toBeLessThan(newAt.x);

  await tapTarget(page, "save-menu-save");
  await expect.poll(stored).toEqual({
    active: "1",
    first: { night: 6, gold: 842 },
    second: { night: 6, gold: 842 },
  });
  await waitForTapTargets(page, ["save-menu-load"]);
  expect(await tapTargetIds(page)).not.toContain("save-menu-start-new");

  await page.evaluate(() =>
    window.__DEFENSEGAME_E2E__?.api?.setSave({ gold: 900 }),
  );
  await expect.poll(stored).toEqual({
    active: "1",
    first: { night: 6, gold: 842 },
    second: { night: 6, gold: 900 },
  });
});
