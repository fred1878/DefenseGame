import { test, expect, type Page } from "@playwright/test";
import {
  bottomEndlessRow,
  endlessLineVariants,
  firstUnselectedEndlessRow,
  visibleEndlessFolds,
  visibleEndlessRows,
} from "./helpers/endless";
import {
  closeBootHandle,
  closePanelIfOpen,
  newTownBootedPage,
  type BootHandle,
} from "./helpers/hooks";
import { type CanvasBox, dragCanvas, tapCanvas } from "./helpers/touch";

const GAME_WIDTH = 540;
const GAME_HEIGHT = 1200;
const VIEWPORT_MARGIN = 8;

test.describe("endless mode panel layout", () => {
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

  // Each test opens the panel itself; the one before may have left it open.
  test.beforeEach(async () => {
    await closePanelIfOpen(page, "endless");
  });

  test("infinite HP defaults on when panel opens", async () => {
    await page.evaluate(() =>
      window.__DEFENSEGAME_E2E__?.api?.openEndlessPanel(),
    );
    await expect
      .poll(
        () =>
          page.evaluate(() =>
            Boolean(window.__DEFENSEGAME_E2E__?.api?.isEndlessPanelOpen()),
          ),
        { timeout: 15_000 },
      )
      .toBe(true);

    expect(
      await page.evaluate(
        () => window.__DEFENSEGAME_E2E__?.api?.getEndlessInfiniteHp() ?? false,
      ),
    ).toBe(true);
  });

  test("challenge rating sits between infinite HP and start", async () => {
    await page.evaluate(() =>
      window.__DEFENSEGAME_E2E__?.api?.openEndlessPanel(),
    );
    await expect
      .poll(
        () =>
          page.evaluate(() =>
            Boolean(window.__DEFENSEGAME_E2E__?.api?.isEndlessPanelOpen()),
          ),
        { timeout: 15_000 },
      )
      .toBe(true);

    const layout = await page.evaluate(() => {
      const targets = window.__DEFENSEGAME_E2E__?.api?.getUiTapTargets() ?? {};
      return {
        infiniteHp: targets["endless-infinite-hp"],
        challengeRating: targets["endless-challenge-rating"],
        start: targets["endless-start"],
      };
    });
    expect(layout.infiniteHp).toBeTruthy();
    expect(layout.challengeRating).toBeTruthy();
    expect(layout.start).toBeTruthy();
    expect(layout.challengeRating!.y).toBeGreaterThan(
      layout.infiniteHp!.y + 20,
    );
    expect(layout.start!.y).toBeGreaterThan(layout.challengeRating!.y + 12);
  });

  test("footer actions stay in viewport and roster scrolls", async () => {
    await page.evaluate(() =>
      window.__DEFENSEGAME_E2E__?.api?.openEndlessPanel(),
    );
    await expect
      .poll(
        () =>
          page.evaluate(() =>
            Boolean(window.__DEFENSEGAME_E2E__?.api?.isEndlessPanelOpen()),
          ),
        { timeout: 15_000 },
      )
      .toBe(true);

    const targets = await page.evaluate(
      () => window.__DEFENSEGAME_E2E__?.api?.getUiTapTargets() ?? {},
    );
    for (const key of [
      "endless-infinite-hp",
      "endless-start",
      "endless-close",
    ]) {
      const pt = targets[key];
      expect(pt, `missing ${key}`).toBeTruthy();
      expect(pt!.x).toBeGreaterThanOrEqual(VIEWPORT_MARGIN);
      expect(pt!.x).toBeLessThanOrEqual(GAME_WIDTH - VIEWPORT_MARGIN);
      expect(pt!.y).toBeGreaterThanOrEqual(VIEWPORT_MARGIN);
      expect(pt!.y).toBeLessThanOrEqual(GAME_HEIGHT - VIEWPORT_MARGIN);
    }

    const scrollState = await page.evaluate(() => {
      const api = window.__DEFENSEGAME_E2E__?.api;
      return {
        state: api?.getEndlessEnemyListScrollState(),
        rosterLen: (api?.getEndlessRosterEnemyIds() ?? []).length,
      };
    });
    const visibleBefore = await visibleEndlessRows(page);

    expect(scrollState.rosterLen).toBeGreaterThan(0);
    expect(visibleBefore.length).toBeGreaterThan(0);
    expect(visibleBefore.length).toBeLessThanOrEqual(
      scrollState.state!.maxVisibleRows,
    );
    expect(scrollState.state).toBeTruthy();
    // The list fills the card, so at least six rows are on screen; collapsed
    // enemy lines keep the roster scrollable at this size.
    expect(scrollState.state!.maxVisibleRows).toBeGreaterThanOrEqual(6);
    if (scrollState.state!.maxScroll > 0) {
      expect(scrollState.state!.scrollbarVisible).toBe(true);
    }
    if (scrollState.state && scrollState.state.maxScroll > 0) {
      await page.evaluate(() => {
        const api = window.__DEFENSEGAME_E2E__?.api;
        const max = api?.getEndlessEnemyListScrollState()?.maxScroll ?? 0;
        api?.scrollEndlessEnemyList(max + 50);
      });

      // Only a line's base row is shown until it is expanded, so the row max
      // scroll has to bring into view is the bottom-most visible one.
      const lastInView = await bottomEndlessRow(page);
      expect(lastInView).toBeTruthy();
      expect(lastInView!.minus).toBeTruthy();
      expect(lastInView!.plus).toBeTruthy();
      for (const pt of [
        lastInView!.point,
        lastInView!.minus!,
        lastInView!.plus!,
      ]) {
        expect(pt!.y).toBeGreaterThanOrEqual(
          scrollState.state.listTop + VIEWPORT_MARGIN,
        );
        expect(pt!.y).toBeLessThanOrEqual(
          scrollState.state.listTop +
            scrollState.state.listViewportH -
            VIEWPORT_MARGIN,
        );
        expect(pt!.x).toBeGreaterThanOrEqual(VIEWPORT_MARGIN);
        expect(pt!.x).toBeLessThanOrEqual(GAME_WIDTH - VIEWPORT_MARGIN);
      }
    }

    await page.evaluate(() => {
      const api = window.__DEFENSEGAME_E2E__?.api;
      const max = api?.getEndlessEnemyListScrollState()?.maxScroll ?? 0;
      api?.scrollEndlessEnemyList(-max - 50);
    });

    const firstEnemy = (await visibleEndlessRows(page))[0];
    expect(firstEnemy).toBeTruthy();
    expect(firstEnemy!.point.y).toBeGreaterThanOrEqual(
      scrollState.state!.listTop + VIEWPORT_MARGIN,
    );
    expect(firstEnemy!.point.y).toBeLessThanOrEqual(
      GAME_HEIGHT - VIEWPORT_MARGIN,
    );
  });

  test("roster drag scroll shifts list offset", async () => {
    await page.evaluate(() =>
      window.__DEFENSEGAME_E2E__?.api?.openEndlessPanel(),
    );

    // One poll for "panel open + roster laid out": while the modal is up every
    // page round trip waits on a (software-rendered) frame on CI, so keep them few.
    type DragPlan =
      | { scrollable: false }
      | { scrollable: true; scrollBefore: number; canvasBox: CanvasBox };
    let plan: DragPlan | null = null;
    await expect
      .poll(
        async () => {
          plan = await page.evaluate((): DragPlan | null => {
            const api = window.__DEFENSEGAME_E2E__?.api;
            if (!api?.isEndlessPanelOpen()) return null;
            const state = api.getEndlessEnemyListScrollState();
            if (!state) return null;
            if (state.maxScroll <= 0) return { scrollable: false };
            const canvas = document.querySelector("#game canvas");
            if (!canvas) return null;
            const rect = canvas.getBoundingClientRect();
            return {
              scrollable: true,
              scrollBefore: state.scrollY,
              canvasBox: {
                x: rect.x,
                y: rect.y,
                width: rect.width,
                height: rect.height,
              },
            };
          });
          return plan !== null;
        },
        { timeout: 15_000 },
      )
      .toBe(true);
    const drag = plan as DragPlan | null;
    test.skip(!drag?.scrollable, "Roster fits without scrolling");
    if (!drag?.scrollable) return;
    const startRow = (await visibleEndlessRows(page))[0];
    if (!startRow) throw new Error("No visible roster row to drag");

    // Drag distance (90px) is far above the 10px tap threshold, so two
    // moves are enough; each one is a renderer round trip.
    await dragCanvas(
      page,
      startRow.point.x,
      startRow.point.y,
      startRow.point.x,
      startRow.point.y - 90,
      { steps: 2, canvasBox: drag.canvasBox },
    );

    await expect
      .poll(
        () =>
          page.evaluate(
            () =>
              window.__DEFENSEGAME_E2E__?.api?.getEndlessEnemyListScrollState()
                ?.scrollY ?? 0,
          ),
        { timeout: 5_000 },
      )
      .toBeGreaterThan(drag.scrollBefore + 8);
  });

  test("start is blocked when no enemies are selected", async () => {
    await page.evaluate(() =>
      window.__DEFENSEGAME_E2E__?.api?.openEndlessPanel(),
    );
    await expect
      .poll(
        () =>
          page.evaluate(() =>
            Boolean(window.__DEFENSEGAME_E2E__?.api?.isEndlessPanelOpen()),
          ),
        { timeout: 15_000 },
      )
      .toBe(true);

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
    await page.evaluate(() =>
      window.__DEFENSEGAME_E2E__?.api?.openEndlessPanel(),
    );
    await expect
      .poll(
        () =>
          page.evaluate(() =>
            Boolean(window.__DEFENSEGAME_E2E__?.api?.isEndlessPanelOpen()),
          ),
        { timeout: 15_000 },
      )
      .toBe(true);

    const target = await firstUnselectedEndlessRow(page);
    expect(target).toBeTruthy();

    await tapCanvas(page, target!.point.x, target!.point.y);

    const selected = await page.evaluate(
      () => window.__DEFENSEGAME_E2E__?.api?.getEndlessSelectedEnemyIds() ?? [],
    );
    expect(selected).toContain(target!.enemyId);
  });

  test("chevron expands a roster line, scrolls its variants, then collapses", async () => {
    await page.evaluate(() =>
      window.__DEFENSEGAME_E2E__?.api?.openEndlessPanel(),
    );
    await expect
      .poll(
        () =>
          page.evaluate(() =>
            Boolean(window.__DEFENSEGAME_E2E__?.api?.isEndlessPanelOpen()),
          ),
        { timeout: 15_000 },
      )
      .toBe(true);

    const fold = (await visibleEndlessFolds(page))[0];
    expect(fold, "no collapsible roster line on screen").toBeTruthy();
    const baseId = fold!.baseId;
    const variants = await endlessLineVariants(page, baseId);
    expect(variants.length).toBeGreaterThan(0);
    const variantId = variants[0]!;

    const before = await page.evaluate(
      () =>
        window.__DEFENSEGAME_E2E__?.api?.getEndlessEnemyListScrollState() ??
        null,
    );
    expect(before).toBeTruthy();
    expect(
      (await visibleEndlessRows(page)).map((row) => row.enemyId),
    ).not.toContain(variantId);

    await tapCanvas(page, fold!.point.x, fold!.point.y);

    // A collapsed line only draws its base row, so the chevron has to add the
    // variant rows to the list and grow its scrollable content.
    await expect
      .poll(
        async () => {
          const rows = await visibleEndlessRows(page);
          return rows.some((row) => row.enemyId === variantId);
        },
        { timeout: 5_000 },
      )
      .toBe(true);
    const expandedHeight = await page.evaluate(
      () =>
        window.__DEFENSEGAME_E2E__?.api?.getEndlessEnemyListScrollState()
          ?.contentHeight ?? 0,
    );
    expect(expandedHeight).toBeGreaterThan(before!.contentHeight);

    const variantY = (await visibleEndlessRows(page)).find(
      (row) => row.enemyId === variantId,
    )!.point.y;
    const scrollBefore = before!.scrollY;
    await page.evaluate((scrollY) => {
      window.__DEFENSEGAME_E2E__?.api?.scrollEndlessEnemyList(scrollY + 40);
    }, scrollBefore);

    // The variants are part of the list: scrolling moves them with it.
    await expect
      .poll(
        async () => {
          const row = (await visibleEndlessRows(page)).find(
            (r) => r.enemyId === variantId,
          );
          const scrollY = await page.evaluate(
            () =>
              window.__DEFENSEGAME_E2E__?.api?.getEndlessEnemyListScrollState()
                ?.scrollY ?? 0,
          );
          return (
            scrollY > scrollBefore && row != null && row.point.y < variantY - 10
          );
        },
        { timeout: 5_000 },
      )
      .toBe(true);

    await page.evaluate(() => {
      const api = window.__DEFENSEGAME_E2E__?.api;
      const state = api?.getEndlessEnemyListScrollState();
      api?.scrollEndlessEnemyList(-(state?.scrollY ?? 0) - 50);
    });
    const foldAgain = (await visibleEndlessFolds(page)).find(
      (target) => target.baseId === baseId,
    );
    expect(foldAgain).toBeTruthy();
    await tapCanvas(page, foldAgain!.point.x, foldAgain!.point.y);

    await expect
      .poll(
        async () => {
          const rows = await visibleEndlessRows(page);
          const state = await page.evaluate(
            () =>
              window.__DEFENSEGAME_E2E__?.api?.getEndlessEnemyListScrollState() ??
              null,
          );
          return {
            hidesVariant: !rows.some((row) => row.enemyId === variantId),
            contentHeight: state?.contentHeight ?? 0,
          };
        },
        { timeout: 5_000 },
      )
      .toEqual({ hidesVariant: true, contentHeight: before!.contentHeight });

    // The base row keeps its chevron, so the line can be expanded again.
    expect(
      (await visibleEndlessFolds(page)).some(
        (target) => target.baseId === baseId,
      ),
    ).toBe(true);
  });

  test("cap plus/minus adjusts count without toggling selection", async () => {
    await page.evaluate(() =>
      window.__DEFENSEGAME_E2E__?.api?.openEndlessPanel(),
    );
    await expect
      .poll(
        () =>
          page.evaluate(() =>
            Boolean(window.__DEFENSEGAME_E2E__?.api?.isEndlessPanelOpen()),
          ),
        { timeout: 15_000 },
      )
      .toBe(true);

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

    const capAfter = await page.evaluate(
      (id) =>
        window.__DEFENSEGAME_E2E__?.api?.getEndlessEnemyConcurrentCap(id) ?? 0,
      enemyId,
    );
    expect(capAfter).toBeGreaterThan(capBefore);

    const selected = await page.evaluate(
      () => window.__DEFENSEGAME_E2E__?.api?.getEndlessSelectedEnemyIds() ?? [],
    );
    expect(selected).toContain(enemyId);
  });

  test("footer taps do not change hidden roster selection", async () => {
    await page.evaluate(() =>
      window.__DEFENSEGAME_E2E__?.api?.openEndlessPanel(),
    );
    await expect
      .poll(
        () =>
          page.evaluate(() =>
            Boolean(window.__DEFENSEGAME_E2E__?.api?.isEndlessPanelOpen()),
          ),
        { timeout: 15_000 },
      )
      .toBe(true);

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
    await tapCanvas(page, infiniteHp!.x, infiniteHp!.y);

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
    await page.evaluate(() =>
      window.__DEFENSEGAME_E2E__?.api?.openEndlessPanel(),
    );
    await expect
      .poll(
        () =>
          page.evaluate(() =>
            Boolean(window.__DEFENSEGAME_E2E__?.api?.isEndlessPanelOpen()),
          ),
        { timeout: 15_000 },
      )
      .toBe(true);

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
