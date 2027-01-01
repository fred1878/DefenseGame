import { expect, type Page } from "@playwright/test";
import {
  holdCanvas,
  releasePointer,
  resolveSettledTapTarget,
  tapGameButton,
  waitForTapTargets,
} from "./touch";

export const TRADER = "town-building-town_market_stall";
export const BLACKSMITH = "town-building-town_special_moon_brazier";

export function saveField<T>(page: Page, pick: string): Promise<T> {
  return page.evaluate((p) => {
    const save = window.__DEFENSEGAME_E2E__?.api?.getSave() as
      | Record<string, unknown>
      | undefined;
    return p
      .split(".")
      .reduce<unknown>(
        (o, k) => (o as Record<string, unknown> | undefined)?.[k],
        save,
      );
  }, pick) as Promise<T>;
}

export async function openShopAndBuyFirst(
  page: Page,
  building: string,
): Promise<void> {
  await page.evaluate(() => {
    window.__DEFENSEGAME_E2E__?.api?.setSave({ gold: 5000, night: 3 });
  });
  await waitForTapTargets(page, [building]);
  await tapGameButton(page, building);
  await waitForTapTargets(page, ["shop-close", "shop-tab-sell", "shop-card-0"]);
  await tapGameButton(page, "shop-card-0");
  await waitForTapTargets(page, ["shop-buy", "shop-buyEquip"]);
  await tapGameButton(page, "shop-buy");
  await expect.poll(() => saveField<number>(page, "gold")).toBeLessThan(5000);
}

export function lockedUids(page: Page): Promise<number[]> {
  return saveField<number[] | undefined>(page, "gear.lockedUids").then(
    (u) => u ?? [],
  );
}

/**
 * Hold a bag card until the lock state matches `wantLocked`. The lock fires
 * after 450 ms of *game* time, which can lag wall clock on a slow CI runner,
 * so the pointer stays down until the save shows the hold registered.
 */
export async function holdShopCardUntilLocked(
  page: Page,
  wantLocked: boolean,
): Promise<void> {
  const at = await resolveSettledTapTarget(page, "shop-card-0", {
    timeout: 60_000,
    tapLastIfUnsettled: true,
  });
  await holdCanvas(page, at.x, at.y);
  try {
    if (wantLocked) {
      await expect
        .poll(() => lockedUids(page), { timeout: 15_000 })
        .toContain(1);
    } else {
      await expect
        .poll(() => lockedUids(page), { timeout: 15_000 })
        .toEqual([]);
    }
  } finally {
    await releasePointer(page);
  }
}
