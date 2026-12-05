import {
  expect,
  type Browser,
  type BrowserContext,
  type Page,
} from "@playwright/test";
import { gotoE2E, startDefense } from "./game";
import { tapGameButton } from "./touch";

/** Match `playwright.config.ts` game viewport (chromium project). */
const VIEWPORT = { width: 540, height: 1200 } as const;

export type BootHandle = {
  page: Page;
  context: BrowserContext;
};

async function newBootedPage(
  browser: Browser,
  defense: boolean,
): Promise<BootHandle> {
  const context = await browser.newContext({
    viewport: VIEWPORT,
    hasTouch: true,
  });
  const page = await context.newPage();
  await gotoE2E(page);
  if (defense) await startDefense(page);
  return { page, context };
}

/**
 * Serial shared specs: boot the page once for the whole file. `gotoE2E` pays
 * the full page load, boot scene and asset wait (several seconds under CI's
 * software GL), and a file of Town tests only differs in what it taps.
 */
export async function newTownBootedPage(browser: Browser): Promise<BootHandle> {
  return newBootedPage(browser, false);
}

export async function newDefenseBootedPage(
  browser: Browser,
): Promise<BootHandle> {
  return newBootedPage(browser, true);
}

export async function closeBootHandle(
  handle: BootHandle | undefined,
): Promise<void> {
  await handle?.context.close();
}

type SharedPanel = "endless" | "spellSort";

/** In-page: is this panel still up on the shared page? */
function readPanelOpen(page: Page, panel: SharedPanel): Promise<boolean> {
  return page.evaluate((which) => {
    const api = window.__DEFENSEGAME_E2E__?.api;
    return which === "endless"
      ? Boolean(api?.isEndlessPanelOpen())
      : Boolean(api?.isSpellSortPanelOpen());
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
  await tapGameButton(
    page,
    panel === "endless" ? "endless-close" : "spell-sort-done",
  );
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

/** Serial shared-defense specs: melee tests can leave attack wind-up / cooldown active. */
export async function waitCombatAttackIdle(page: Page): Promise<void> {
  await expect
    .poll(
      async () =>
        page.evaluate(
          () => window.__DEFENSEGAME_E2E__?.flags.attackPhase ?? "idle",
        ),
      { timeout: 20_000 },
    )
    .toBe("idle");
}
