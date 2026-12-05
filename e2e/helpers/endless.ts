import { expect, type Page } from "@playwright/test";
import { closePanelIfOpen } from "./hooks";

type TapPoint = { x: number; y: number };

/** A roster row the Endless panel is drawing right now. */
export type EndlessRowTarget = {
  enemyId: string;
  point: TapPoint;
  minus?: TapPoint;
  plus?: TapPoint;
};

/** An expansion chevron the Endless panel is drawing right now. */
export type EndlessFoldTarget = { baseId: string; point: TapPoint };

/**
 * Serial panel specs: every test opens the panel itself. The setup scene is
 * built per open, so selection and caps start at their defaults instead of on
 * what the previous test left behind.
 */
export async function openFreshEndlessPanel(page: Page): Promise<void> {
  await closePanelIfOpen(page, "endless");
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
}

/**
 * Rows drawn at this moment, top to bottom. A collapsed line only draws its
 * base row, so specs never filter `endless-enemy-*` keys or read the roster
 * order themselves: a row that is missing here is not on screen.
 */
export async function visibleEndlessRows(
  page: Page,
): Promise<EndlessRowTarget[]> {
  return page.evaluate(() => {
    const targets = window.__DEFENSEGAME_E2E__?.api?.getUiTapTargets() ?? {};
    return Object.keys(targets)
      .filter((key) => key.startsWith("endless-enemy-"))
      .map((key) => {
        const enemyId = key.slice("endless-enemy-".length);
        const minus = targets[`endless-cap-minus-${enemyId}`];
        const plus = targets[`endless-cap-plus-${enemyId}`];
        return {
          enemyId,
          point: targets[key]!,
          ...(minus ? { minus } : {}),
          ...(plus ? { plus } : {}),
        };
      })
      .sort((a, b) => a.point.y - b.point.y);
  });
}

/** Bottom-most visible row: the one max scroll has to bring fully into view. */
export async function bottomEndlessRow(
  page: Page,
): Promise<EndlessRowTarget | undefined> {
  return (await visibleEndlessRows(page)).at(-1);
}

/** First visible row that is not selected yet, for tap-to-select checks. */
export async function firstUnselectedEndlessRow(
  page: Page,
): Promise<EndlessRowTarget | undefined> {
  return page.evaluate(() => {
    const api = window.__DEFENSEGAME_E2E__?.api;
    const targets = api?.getUiTapTargets() ?? {};
    const selected = new Set(api?.getEndlessSelectedEnemyIds() ?? []);
    return Object.keys(targets)
      .filter((key) => key.startsWith("endless-enemy-"))
      .map((key) => {
        const enemyId = key.slice("endless-enemy-".length);
        const minus = targets[`endless-cap-minus-${enemyId}`];
        const plus = targets[`endless-cap-plus-${enemyId}`];
        return {
          enemyId,
          point: targets[key]!,
          ...(minus ? { minus } : {}),
          ...(plus ? { plus } : {}),
        };
      })
      .sort((a, b) => a.point.y - b.point.y)
      .find((row) => !selected.has(row.enemyId));
  });
}

/** Expansion chevrons drawn right now, top to bottom. */
export async function visibleEndlessFolds(
  page: Page,
): Promise<EndlessFoldTarget[]> {
  return page.evaluate(() => {
    const targets = window.__DEFENSEGAME_E2E__?.api?.getUiTapTargets() ?? {};
    return Object.keys(targets)
      .filter((key) => key.startsWith("endless-fold-"))
      .map((key) => ({
        baseId: key.slice("endless-fold-".length),
        point: targets[key]!,
      }))
      .sort((a, b) => a.point.y - b.point.y);
  });
}

/** Ids of a line's tier variants: its rows below the base body. */
export async function endlessLineVariants(
  page: Page,
  baseId: string,
): Promise<string[]> {
  return page.evaluate((base) => {
    const roster =
      window.__DEFENSEGAME_E2E__?.api?.getEndlessRosterEnemyIds() ?? [];
    return roster.filter((id) => id !== base && id.startsWith(`${base}_`));
  }, baseId);
}
