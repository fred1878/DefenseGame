import { type Page, expect } from "@playwright/test";
import { tapGameButton } from "./touch";

export async function gotoE2E(
  page: Page,
  {
    waitForAssets = true,
    waitUntil = "networkidle",
    mapId,
  }: {
    /**
     * Wait for the whole Town prefetch (including the deferred effect sheets
     * and SFX). A spec that starts a night mid-prefetch passes `false`: with
     * the background loads still in flight, `networkidle` would either wait
     * them out or never arrive at all.
     */
    waitForAssets?: boolean;
    waitUntil?: "load" | "domcontentloaded" | "networkidle";
    /** `defense-maps.json` map to boot (the default road map's rocks sit at the shoulders). */
    mapId?: string;
  } = {},
): Promise<void> {
  await page.addInitScript(() => {
    localStorage.removeItem("defensegame-e2e-save");
    for (let i = 0; i < 5; i++) {
      localStorage.removeItem(`defensegame-e2e-save-slot-${i}`);
    }
  });
  const mapQuery = mapId ? `&map=${encodeURIComponent(mapId)}` : "";
  await page.goto(`/?e2e=1${mapQuery}`, { waitUntil });
  await expect
    .poll(
      async () =>
        page.evaluate(() => {
          const s = window.__DEFENSEGAME_E2E__;
          return s?.ready === true && s.scene === "Town";
        }),
      { timeout: 45_000 },
    )
    .toBe(true);
  if (!waitForAssets) return;
  await expect
    .poll(
      async () =>
        page.evaluate(() => window.__DEFENSEGAME_E2E__?.assetsLoaded === true),
      { timeout: 60_000 },
    )
    .toBe(true);
}

/**
 * Enter Defense from Town. Default: tap the real "start night" building on the canvas
 * (Gallows Square). `via: "api"` calls the e2e API instead; only for setups where an
 * open overlay is part of the test and would (correctly) swallow the tap.
 */
export async function startDefense(
  page: Page,
  { via = "tap" }: { via?: "tap" | "api" } = {},
): Promise<void> {
  if (via === "tap") {
    await tapGameButton(page, "start-night");
  } else {
    await page.evaluate(() => window.__DEFENSEGAME_E2E__?.api?.startNight());
  }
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
}

export function e2eApi(page: Page) {
  return {
    eval<T>(fn: string, arg?: unknown): Promise<T> {
      return page.evaluate(
        ({ body, value }) => {
          const api = window.__DEFENSEGAME_E2E__?.api;
          if (!api) throw new Error("E2E api missing");
          // eslint-disable-next-line no-new-func
          const runner = new Function("api", "arg", `return (${body})`);
          return runner(api, value) as T;
        },
        { body: fn, value: arg },
      );
    },
  };
}
