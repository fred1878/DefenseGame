import {
  expect,
  type Browser,
  type BrowserContext,
  type Page,
} from "@playwright/test";
import type { SaveGame } from "../../src/core/save/saveTypes";
import { gotoE2E, startDefense } from "./game";
import { tapGameButton } from "./touch";

/** Match `playwright.config.ts` game viewport (chromium project). */
export const E2E_VIEWPORT = { width: 540, height: 1200 } as const;

export type BootHandle = {
  page: Page;
  context: BrowserContext;
};

async function newBootedPage(
  browser: Browser,
  options: {
    defense: boolean;
    afterBoot?: (page: Page) => Promise<void>;
  },
): Promise<BootHandle> {
  const context = await browser.newContext({
    viewport: E2E_VIEWPORT,
    hasTouch: true,
  });
  const page = await context.newPage();
  await gotoE2E(page);
  if (options.defense) await startDefense(page);
  await options.afterBoot?.(page);
  return { page, context };
}

/**
 * Serial shared specs: boot the page once for the whole file. `gotoE2E` pays
 * the full page load, boot scene and asset wait (several seconds under CI's
 * software GL), and a file of Town tests only differs in what it taps.
 */
export async function newTownBootedPage(
  browser: Browser,
  options?: { afterBoot?: (page: Page) => Promise<void> },
): Promise<BootHandle> {
  return newBootedPage(browser, { defense: false, ...options });
}

export async function newDefenseBootedPage(
  browser: Browser,
  options?: { afterBoot?: (page: Page) => Promise<void> },
): Promise<BootHandle> {
  return newBootedPage(browser, { defense: true, ...options });
}

export async function closeBootHandle(
  handle: BootHandle | undefined,
): Promise<void> {
  await handle?.context.close();
}

type SharedPanel = "endless" | "spellSort" | "shop";

/** In-page: is this panel still up on the shared page? */
function readPanelOpen(page: Page, panel: SharedPanel): Promise<boolean> {
  return page.evaluate((which) => {
    const api = window.__DEFENSEGAME_E2E__?.api;
    if (which === "endless") return Boolean(api?.isEndlessPanelOpen());
    if (which === "spellSort") return Boolean(api?.isSpellSortPanelOpen());
    return "shop-close" in (api?.getUiTapTargets() ?? {});
  }, panel);
}

/**
 * Between tests on a shared page: close a modal the previous test left open,
 * through the same Done/close tap a player uses, so the next test starts in Town.
 */
export async function closePanelIfOpen(
  page: Page,
  panel: SharedPanel,
): Promise<void> {
  if (!(await readPanelOpen(page, panel))) return;
  const closeTarget =
    panel === "endless"
      ? "endless-close"
      : panel === "spellSort"
        ? "spell-sort-done"
        : "shop-close";
  await tapGameButton(page, closeTarget);
  await expect
    .poll(() => readPanelOpen(page, panel), { timeout: 10_000 })
    .toBe(false);
}

/** Between tests on a shared page: leave Defense for Town without a page reload. */
export async function returnToTownIfNeeded(page: Page): Promise<void> {
  const scene = () => page.evaluate(() => window.__DEFENSEGAME_E2E__?.scene);
  if ((await scene()) === "Town") return;
  await page.evaluate(() => window.__DEFENSEGAME_E2E__?.api?.returnToTown());
  await expect.poll(scene, { timeout: 30_000 }).toBe("Town");
}

/** The save a freshly booted page starts with, for serial specs that mutate it. */
export function snapshotSave(page: Page): Promise<SaveGame | null> {
  return page.evaluate(
    () => window.__DEFENSEGAME_E2E__?.api?.getSave() ?? null,
  );
}

/** Put a shared page back on the save its boot started with. */
export async function restoreSave(
  page: Page,
  save: SaveGame | null,
): Promise<void> {
  if (!save) return;
  await page.evaluate(
    (pristine) => window.__DEFENSEGAME_E2E__?.api?.setSave(pristine),
    save,
  );
}

/** Serial shared-defense specs: melee tests can leave attack wind-up / cooldown active. */
export async function waitCombatAttackIdle(
  page: Page,
  timeoutMs = 20_000,
): Promise<void> {
  await expect
    .poll(
      async () =>
        page.evaluate(
          () => window.__DEFENSEGAME_E2E__?.flags.attackPhase ?? "idle",
        ),
      { timeout: timeoutMs },
    )
    .toBe("idle");
}
