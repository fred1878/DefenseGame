import { test, expect, type Page } from "@playwright/test";
import { startDefense } from "./helpers/game";
import {
  closeBootHandle,
  closePanelIfOpen,
  newTownBootedPage,
  returnToTownIfNeeded,
  type BootHandle,
} from "./helpers/hooks";
import {
  dragCanvas,
  getTapTarget,
  tapCanvas,
  tapGameButton,
  tapUntil,
  waitForTapTargets,
} from "./helpers/touch";

// Boot once for the file: the Town and its buildings are the same every test.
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

// Two tests end a night (one leaves the endless panel open); reset to Town.
test.beforeEach(async () => {
  await returnToTownIfNeeded(page);
  await closePanelIfOpen(page, "endless");
});

/** Play the night out and land back in Town (the shared page never reloads). */
async function winNightAndReturnToTown(
  page: Page,
  options?: { via: "api" },
): Promise<void> {
  await startDefense(page, options);
  await page.evaluate(() => window.__DEFENSEGAME_E2E__?.api?.forceWinNight());
  await expect
    .poll(
      () => page.evaluate(() => window.__DEFENSEGAME_E2E__?.scene === "Town"),
      { timeout: 15_000 },
    )
    .toBe(true);
}

/** Tap the Haunted Well and expect the endless panel up, still in Town. */
async function tapWellForEndlessPanel(page: Page): Promise<void> {
  const target = await getTapTarget(
    page,
    "town-building-town_special_haunted_well",
  );
  await tapCanvas(page, target.x, target.y);
  await expect
    .poll(
      () =>
        page.evaluate(
          () =>
            window.__DEFENSEGAME_E2E__?.scene === "Town" &&
            (window.__DEFENSEGAME_E2E__?.api?.isEndlessPanelOpen() ?? false),
        ),
      { timeout: 5_000 },
    )
    .toBe(true);
}

test("drag-off Start night clears pressed visual and stays in Town", async () => {
  await waitForTapTargets(page, ["start-night"]);
  const start = await getTapTarget(page, "start-night");
  await dragCanvas(page, start.x, start.y, start.x, start.y - 200);
  await expect
    .poll(
      async () =>
        page.evaluate(() =>
          window.__DEFENSEGAME_E2E__?.api?.isUiButtonPressed("start-night"),
        ),
      { timeout: 5_000 },
    )
    .toBe(false);
  await expect
    .poll(
      async () =>
        page.evaluate(() => window.__DEFENSEGAME_E2E__?.scene === "Town"),
      { timeout: 3_000 },
    )
    .toBe(true);
});

test("Haunted Well opens endless after campaign night when panel was left open", async () => {
  await page.evaluate(() =>
    window.__DEFENSEGAME_E2E__?.api?.openEndlessPanel(),
  );
  await expect
    .poll(
      async () =>
        page.evaluate(
          () => window.__DEFENSEGAME_E2E__?.api?.isEndlessPanelOpen() ?? false,
        ),
      { timeout: 15_000 },
    )
    .toBe(true);
  // The endless panel is deliberately left open here, and it (correctly) covers the
  // start-night building, so this one setup step uses the API.
  await winNightAndReturnToTown(page, { via: "api" });
  await tapWellForEndlessPanel(page);
});

test("Haunted Well reopens endless panel after close and campaign night", async () => {
  await page.evaluate(() =>
    window.__DEFENSEGAME_E2E__?.api?.openEndlessPanel(),
  );
  await waitForTapTargets(page, ["endless-close"]);
  const close = await getTapTarget(page, "endless-close");
  await tapCanvas(page, close.x, close.y);
  await expect
    .poll(
      async () =>
        page.evaluate(
          () =>
            !(window.__DEFENSEGAME_E2E__?.api?.isEndlessPanelOpen() ?? true),
        ),
      { timeout: 5_000 },
    )
    .toBe(true);
  await winNightAndReturnToTown(page);
  await tapWellForEndlessPanel(page);
});

test("Haunted Well opens endless panel without leaving Town", async () => {
  await tapWellForEndlessPanel(page);
});

test("@manual touch debug overlays town interactive hit rects", async () => {
  await page.evaluate(() => {
    window.__DEFENSEGAME_E2E__?.api?.setShowTouchInput(true);
  });
  await expect
    .poll(
      async () =>
        page.evaluate(
          () =>
            window.__DEFENSEGAME_E2E__?.api?.getTownTouchDebugRectCount() ?? 0,
        ),
      { timeout: 5_000 },
    )
    .toBeGreaterThanOrEqual(8);
});

test("start night via a real canvas tap on Gallows Square", async () => {
  const start = await tapGameButton(page, "start-night");
  // Night 1 starts straight from Gallows; once a calendar day exists the same
  // tap opens the day planner, whose pinned button starts the night.
  const opened = await tapUntil(
    page,
    start,
    () =>
      page.evaluate(() => {
        const s = window.__DEFENSEGAME_E2E__;
        if (s?.scene === "Defense" && s.ready === true) return true;
        return Boolean(s?.api?.getUiTapTargets()["day-planner-overlay"]);
      }),
    { attempts: 3, timeoutMs: 10_000 },
  );
  expect(opened, "Gallows tap never left Town").toBe(true);
  const inPlanner = await page.evaluate(
    () =>
      window.__DEFENSEGAME_E2E__?.scene === "Town" &&
      Boolean(
        window.__DEFENSEGAME_E2E__?.api?.getUiTapTargets()[
          "day-planner-overlay"
        ],
      ),
  );
  if (inPlanner) {
    await tapGameButton(page, "day-start-night");
  }
  await expect
    .poll(
      () =>
        page.evaluate(
          () =>
            window.__DEFENSEGAME_E2E__?.scene === "Defense" &&
            window.__DEFENSEGAME_E2E__?.ready === true,
        ),
      { timeout: 20_000 },
    )
    .toBe(true);
});
