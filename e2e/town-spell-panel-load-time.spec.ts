import { expect, type Page, test } from "@playwright/test";
import { gotoE2E } from "./helpers/game";
import { tapCanvas, tapGameButton, waitForTapTargets } from "./helpers/touch";

/**
 * The sheet the Daylit Beacon opens, timed on the path a player takes: a real
 * canvas tap on the building → the first frame whose slot and Done targets are
 * up. `scripts/perf/menu-audit.mjs` is the A/B comparison (4× CPU throttle,
 * cold vs warm, counters); this is the coarse guard in the required `e2e` job,
 * so the ceiling leaves room for software WebGL and still catches an open that
 * stops finishing.
 */
const BEACON = "town-building-town_special_witchlight_beacon_daylit";
const READY = ["spell-sort-slot-0", "spell-sort-done"];
const MAX_LOAD_MS = 6_000;

type LoadProbe = { armed: number; start: number | null; ms: number | null };

/** In-page: stamp the tap, then count frames until the sheet's targets are up. */
async function armLoadProbe(page: Page): Promise<void> {
  await page.evaluate((ready) => {
    const probe: LoadProbe = {
      armed: performance.now(),
      start: null,
      ms: null,
    };
    (window as unknown as { __spellSheetLoad?: LoadProbe }).__spellSheetLoad =
      probe;
    window.addEventListener(
      "pointerdown",
      () => {
        if (probe.start == null) probe.start = performance.now();
      },
      { capture: true, once: true },
    );
    const tick = () => {
      const targets = window.__DEFENSEGAME_E2E__?.api?.getUiTapTargets() ?? {};
      if (ready.every((id) => targets[id] != null)) {
        probe.ms = performance.now() - (probe.start ?? probe.armed);
        return;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, READY);
}

/** Tap the beacon once it is reported at the same spot twice (no tween moving it). */
async function tapBeacon(page: Page): Promise<void> {
  const read = () =>
    page.evaluate(
      (id) => window.__DEFENSEGAME_E2E__?.api?.getUiTapTargets()?.[id] ?? null,
      BEACON,
    );
  let last = await read();
  await expect
    .poll(
      async () => {
        const pt = await read();
        const settled = Boolean(pt) && pt!.x === last?.x && pt!.y === last?.y;
        last = pt;
        return settled;
      },
      { timeout: 20_000 },
    )
    .toBe(true);
  await armLoadProbe(page);
  const pt = await read();
  if (!pt) throw new Error(`${BEACON} disappeared before the tap`);
  await tapCanvas(page, pt.x, pt.y);
}

/** The probe's tap→sheet-up ms, once the sheet has reported ready. */
async function loadMs(page: Page): Promise<number> {
  const read = () =>
    page.evaluate(() => {
      const probe = (window as unknown as { __spellSheetLoad?: LoadProbe })
        .__spellSheetLoad;
      return probe?.ms ?? null;
    });
  await expect.poll(read, { timeout: 20_000 }).not.toBeNull();
  const ms = await read();
  if (ms == null) throw new Error("spell sheet load probe never resolved");
  return ms;
}

test("Daylit Beacon opens the spell sheet inside the load budget", async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  await gotoE2E(page);
  // Same save the menu audit opens it with: night 3 stock, enough gold that
  // nothing is greyed.
  await page.evaluate(() =>
    window.__DEFENSEGAME_E2E__?.api?.setSave({ gold: 5000, night: 3 }),
  );
  await waitForTapTargets(page, [BEACON]);

  await tapBeacon(page);
  await waitForTapTargets(page, READY);
  const cold = await loadMs(page);
  expect(cold, `cold spell sheet load ${cold.toFixed(0)} ms`).toBeLessThan(
    MAX_LOAD_MS,
  );

  await tapGameButton(page, "spell-sort-done");
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          "spell-sort-done" in
          (window.__DEFENSEGAME_E2E__?.api?.getUiTapTargets() ?? {}),
      ),
    )
    .toBe(false);

  await tapBeacon(page);
  await waitForTapTargets(page, READY);
  const warm = await loadMs(page);
  expect(warm, `warm spell sheet load ${warm.toFixed(0)} ms`).toBeLessThan(
    MAX_LOAD_MS,
  );

  const line = `spell bar load: cold ${cold.toFixed(0)} ms, warm ${warm.toFixed(0)} ms (ceiling ${MAX_LOAD_MS} ms)`;
  console.log(line);
  await testInfo.attach("spell-bar-load-time", {
    body: line,
    contentType: "text/plain",
  });

  await tapGameButton(page, "spell-sort-done");
  await expect
    .poll(() =>
      page.evaluate(() =>
        Boolean(window.__DEFENSEGAME_E2E__?.api?.isSpellSortPanelOpen()),
      ),
    )
    .toBe(false);
});
