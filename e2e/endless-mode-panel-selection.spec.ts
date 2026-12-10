import { test, expect, type Page } from "@playwright/test";
import {
  firstUnselectedEndlessRow,
  openFreshEndlessPanel,
} from "./helpers/endless";
import {
  closeBootHandle,
  newTownBootedPage,
  type BootHandle,
} from "./helpers/hooks";
import { tapCanvas } from "./helpers/touch";

// Roster half of the Endless panel: choosing enemies, their caps, and what the
// footer taps leave alone. The geometry and scrolling tests are the sibling
// file, so a second worker can run them.
test.describe("endless mode panel selection", () => {
  // One boot for the whole spec: the tests differ only in what they tap in the
  // same panel, and `gotoE2E` is seconds of page load on CI's software GL.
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

  test.beforeEach(async () => {
    await openFreshEndlessPanel(page);
  });

  test("start is blocked when no enemies are selected", async () => {
    const firstId = await page.evaluate(
      () =>
        window.__DEFENSEGAME_E2E__?.api?.getEndlessSelectedEnemyIds()[0] ?? "",
    );
    expect(firstId).toBeTruthy();
    await page.evaluate((enemyId) => {
      window.__DEFENSEGAME_E2E__?.api?.toggleEndlessEnemy(enemyId);
    }, firstId);

    const noneSelected = await page.evaluate(
      () => window.__DEFENSEGAME_E2E__?.api?.getEndlessSelectedEnemyIds() ?? [],
    );
    expect(noneSelected).toEqual([]);

    const start = await page.evaluate(
      () => window.__DEFENSEGAME_E2E__?.api?.getUiTapTargets()["endless-start"],
    );
    expect(start).toBeTruthy();
    await tapCanvas(page, start!.x, start!.y);

    await expect
      .poll(
        () =>
          page.evaluate(() =>
            Boolean(window.__DEFENSEGAME_E2E__?.api?.isEndlessPanelOpen()),
          ),
        { timeout: 3_000 },
      )
      .toBe(true);
  });

  test("enemy name row tap toggles selection", async () => {
    const target = await firstUnselectedEndlessRow(page);
    expect(target).toBeTruthy();

    await tapCanvas(page, target!.point.x, target!.point.y);

    // The game applies a tap on a later frame, so poll the roster instead of
    // reading it once: a loaded runner reads before the tap lands.
    await expect
      .poll(
        () =>
          page.evaluate(
            () =>
              window.__DEFENSEGAME_E2E__?.api?.getEndlessSelectedEnemyIds() ??
              [],
          ),
        { timeout: 5_000, message: "the row tap never selected the enemy" },
      )
      .toContain(target!.enemyId);
  });

  test("cap plus/minus adjusts count without toggling selection", async () => {
    const enemyId = await page.evaluate(
      () => window.__DEFENSEGAME_E2E__?.api?.getEndlessSelectedEnemyId() ?? "",
    );
    expect(enemyId).toBeTruthy();
    const capBefore = await page.evaluate(
      (id) =>
        window.__DEFENSEGAME_E2E__?.api?.getEndlessEnemyConcurrentCap(id) ?? 0,
      enemyId,
    );

    const plus = await page.evaluate(
      (id) =>
        window.__DEFENSEGAME_E2E__?.api?.getUiTapTargets()[
          `endless-cap-plus-${id}`
        ],
      enemyId,
    );
    expect(plus).toBeTruthy();
    await tapCanvas(page, plus!.x, plus!.y);

    // The cap is what the plus changes, so wait for it to move before reading
    // anything else on the row.
    await expect
      .poll(
        () =>
          page.evaluate(
            (id) =>
              window.__DEFENSEGAME_E2E__?.api?.getEndlessEnemyConcurrentCap(
                id,
              ) ?? 0,
            enemyId,
          ),
        { timeout: 5_000, message: "the plus tap never raised the cap" },
      )
      .toBeGreaterThan(capBefore);

    const selected = await page.evaluate(
      () => window.__DEFENSEGAME_E2E__?.api?.getEndlessSelectedEnemyIds() ?? [],
    );
    expect(selected).toContain(enemyId);
  });

  test("footer taps do not change hidden roster selection", async () => {
    const initial = await page.evaluate(
      () => window.__DEFENSEGAME_E2E__?.api?.getEndlessSelectedEnemyId() ?? "",
    );
    expect(initial).toBeTruthy();

    const infiniteHp = await page.evaluate(
      () =>
        window.__DEFENSEGAME_E2E__?.api?.getUiTapTargets()[
          "endless-infinite-hp"
        ],
    );
    expect(infiniteHp).toBeTruthy();
    const toggleBefore = await page.evaluate(
      () => window.__DEFENSEGAME_E2E__?.api?.getEndlessInfiniteHp() ?? false,
    );
    await tapCanvas(page, infiniteHp!.x, infiniteHp!.y);

    // Wait for the footer toggle to flip: that proves the tap was applied, so
    // the roster read below cannot happen before the game sees it.
    await expect
      .poll(
        () =>
          page.evaluate(
            () =>
              window.__DEFENSEGAME_E2E__?.api?.getEndlessInfiniteHp() ?? false,
          ),
        { timeout: 5_000, message: "the infinite HP tap never landed" },
      )
      .toBe(!toggleBefore);

    const after = await page.evaluate(
      () => window.__DEFENSEGAME_E2E__?.api?.getEndlessSelectedEnemyId() ?? "",
    );
    expect(after).toBe(initial);
    await expect
      .poll(
        () =>
          page.evaluate(() =>
            Boolean(window.__DEFENSEGAME_E2E__?.api?.isEndlessPanelOpen()),
          ),
        { timeout: 3_000 },
      )
      .toBe(true);
  });

  test("multi-select and per-type caps reach defense spawn", async () => {
    const pair = await page.evaluate(() => {
      const api = window.__DEFENSEGAME_E2E__?.api;
      const roster = api?.getEndlessRosterEnemyIds() ?? [];
      const primary =
        api?.getEndlessSelectedEnemyIds()[0] ?? roster[0] ?? "grunt";
      const secondary =
        roster.find((id) => id !== primary && id === "javelineer") ??
        roster.find((id) => id !== primary) ??
        primary;
      return { primary, secondary };
    });

    await page.evaluate((secondary) => {
      window.__DEFENSEGAME_E2E__?.api?.toggleEndlessEnemy(secondary);
    }, pair.secondary);

    await page.evaluate(
      ({ primary, secondary, primaryCap, secondaryCap }) => {
        window.__DEFENSEGAME_E2E__?.api?.setEndlessEnemyCap(
          primary,
          primaryCap,
        );
        window.__DEFENSEGAME_E2E__?.api?.setEndlessEnemyCap(
          secondary,
          secondaryCap,
        );
      },
      {
        primary: pair.primary,
        secondary: pair.secondary,
        primaryCap: 5,
        secondaryCap: 3,
      },
    );

    const selected = await page.evaluate(() =>
      window.__DEFENSEGAME_E2E__?.api?.getEndlessSelectedEnemyIds().sort(),
    );
    expect(selected).toContain(pair.primary);
    expect(selected).toContain(pair.secondary);

    const start = await page.evaluate(
      () => window.__DEFENSEGAME_E2E__?.api?.getUiTapTargets()["endless-start"],
    );
    expect(start).toBeTruthy();
    await tapCanvas(page, start!.x, start!.y);

    await expect
      .poll(
        () =>
          page.evaluate(() => ({
            scene: window.__DEFENSEGAME_E2E__?.scene,
            ready: window.__DEFENSEGAME_E2E__?.ready,
            ids: window.__DEFENSEGAME_E2E__?.api?.getEndlessEnemyIds().sort(),
            count: window.__DEFENSEGAME_E2E__?.flags?.enemyCount,
          })),
        { timeout: 30_000 },
      )
      .toMatchObject({
        scene: "Defense",
        ready: true,
        ids: expect.arrayContaining([pair.primary, pair.secondary]),
        count: 8,
      });
  });
});
