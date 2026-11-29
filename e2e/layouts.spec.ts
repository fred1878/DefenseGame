import { expect, type Page, test } from "@playwright/test";
import { writeProofArtifact } from "./helpers/artifacts";
import { gotoE2E } from "./helpers/game";
import { tapGameButton, waitForTapTargets } from "./helpers/touch";

const YARD = "town-building-town_special_gravewright_yard";
const CLINIC = "town-building-town_special_plague_clinic";

const sandbox = (page: Page) =>
  page.evaluate(() => window.__DEFENSEGAME_E2E__?.api?.fortifySandbox());

test.describe("Fortify Sandbox layouts for the debug modes", () => {
  // Boot, Fortify, Town and a night in one test: slow on a loaded CI runner.
  test.setTimeout(150_000);
  test("save an L3 ballista layout at Yard 1, start Wave Planner with it, base untouched", async ({
    page,
  }) => {
    await gotoE2E(page);
    await page.evaluate(() =>
      window.__DEFENSEGAME_E2E__?.api?.setSave({
        night: 3,
        gold: 100,
        buildings: { yard: 1 },
      }),
    );
    await tapGameButton(page, YARD);
    await expect
      .poll(
        () =>
          page.evaluate(
            () => window.__DEFENSEGAME_E2E__?.api?.fortifyState()?.yardLevel,
          ),
        {
          timeout: 20_000,
        },
      )
      .toBe(1);

    // Sandbox: everything unlocked and free, even at Yard 1 with 100g.
    await tapGameButton(page, "mode");
    await expect.poll(async () => (await sandbox(page))?.open).toBe(true);
    await tapGameButton(page, "palette:ballista");
    await page.evaluate(() =>
      window.__DEFENSEGAME_E2E__?.api?.fortifyTapTile(6, 12),
    );
    // Tap it again to select it, then buy tiers 2 and 3 (free in the sandbox).
    await page.evaluate(() =>
      window.__DEFENSEGAME_E2E__?.api?.fortifyTapTile(6, 12),
    );
    await tapGameButton(page, "upgrade");
    await tapGameButton(page, "upgrade");
    const state = await sandbox(page);
    expect(state?.layouts).toHaveLength(1);
    expect(state?.layouts[0]?.structures).toEqual([
      { typeId: "ballista", tileX: 6, tileY: 12, level: 3 },
    ]);
    expect(state?.baseStructures).toEqual([]);
    expect(
      await page.evaluate(
        () => window.__DEFENSEGAME_E2E__?.api?.getSave()?.gold,
      ),
    ).toBe(100);
    writeProofArtifact(
      "sandbox-fortify.png",
      await page.screenshot({ type: "png" }),
    );

    // The manager lists layouts and creates another (Done frees the footer).
    await tapGameButton(page, "done");
    await tapGameButton(page, "layouts");
    await waitForTapTargets(page, ["layouts:new", "layouts:close"]);
    writeProofArtifact(
      "sandbox-layouts.png",
      await page.screenshot({ type: "png" }),
    );
    await tapGameButton(page, "layouts:new");
    await expect
      .poll(async () => (await sandbox(page))?.layouts.length)
      .toBe(2);
    await tapGameButton(page, "layouts:close");
    // Closing the manager must not also press Clear underneath it.
    expect((await sandbox(page))?.layouts[0]?.structures).toHaveLength(1);
    await tapGameButton(page, "close");
    await expect
      .poll(() =>
        page.evaluate(() => window.__DEFENSEGAME_E2E__?.api?.fortifyState()),
      )
      .toBeNull();

    // Wave Planner starts with the saved layout.
    await waitForTapTargets(page, [CLINIC]);
    await tapGameButton(page, CLINIC);
    await waitForTapTargets(page, [
      "wave-planner-start",
      "wave-planner-layout",
    ]);
    // No cycling: the Sandbox already picked the layout it last edited.
    writeProofArtifact(
      "sandbox-wave-planner.png",
      await page.screenshot({ type: "png" }),
    );
    await tapGameButton(page, "wave-planner-start");
    // An empty plan wins within seconds and returns to Town, so read the
    // structures while the night is live instead of right after "ready".
    let states: Array<{ typeId: string; level: number; alive: boolean }> = [];
    await expect
      .poll(
        async () => {
          states = await page.evaluate(
            () =>
              window.__DEFENSEGAME_E2E__?.api?.defenseStructureStates() ?? [],
          );
          return states.length;
        },
        { timeout: 30_000, intervals: [100] },
      )
      .toBe(1);
    expect(states[0]).toMatchObject({
      typeId: "ballista",
      level: 3,
      alive: true,
    });
    const base = await page.evaluate(
      () => window.__DEFENSEGAME_E2E__?.api?.getSave()?.defense.structures,
    );
    expect(base).toEqual([]);
  });
});
