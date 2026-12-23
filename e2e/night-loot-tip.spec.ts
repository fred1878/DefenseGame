import { test, expect } from "@playwright/test";
import { gotoE2E } from "./helpers/game";
import { tapGameButton, waitForTapTargets } from "./helpers/touch";

/**
 * The night-end card's compare tooltip is pinned over the drop rows. With the
 * game's input running with `topOnly` off, the tooltip has to take the tap
 * itself: otherwise a tap meant to close it also presses the row's "i" or
 * Equip button underneath.
 *
 * The e2e drop roll is seeded per night, so a won night always keeps at least
 * one drop (night 21 rolls two), and the card always has a row to compare.
 */
const NIGHT = 21;
/** The pinned tooltip's dismiss button: it only exists while the tip is up. */
const TIP_DISMISS = "defense-drop-tip-dismiss";

test.describe("night loot compare tooltip", () => {
  test("a tap on the pinned tooltip never equips the row under it", async ({
    page,
  }) => {
    await gotoE2E(page);
    await page.evaluate((night) => {
      const api = window.__DEFENSEGAME_E2E__?.api;
      api?.setSave({ night });
      // Keep the card up: the compare tooltip is only reachable from it.
      api?.setManualReturnToTown(true);
      api?.startNight();
    }, NIGHT);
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
    await page.evaluate(() => {
      const api = window.__DEFENSEGAME_E2E__?.api;
      api?.setGodMode(true);
      api?.setSpawnPlanComplete();
      api?.forceWinNight();
    });
    await expect
      .poll(
        async () =>
          page.evaluate(() => {
            const api = window.__DEFENSEGAME_E2E__?.api;
            return (
              api?.nightEnded() === true && api?.hasReturnButton() === true
            );
          }),
        { timeout: 15_000 },
      )
      .toBe(true);

    // The card reports a tap target per kept drop.
    const infoIds = await page.evaluate(() =>
      Object.keys(
        window.__DEFENSEGAME_E2E__?.api?.getUiTapTargets() ?? {},
      ).filter((id) => id.startsWith("defense-drop-info-")),
    );
    expect(infoIds, "no kept drop on the night-end card").not.toHaveLength(0);
    const infoId = infoIds[0] ?? "";
    expect(infoId, "no kept drop on the night-end card").not.toBe("");
    const uid = infoId.slice("defense-drop-info-".length);
    const gearBefore = await page.evaluate(() =>
      JSON.stringify(window.__DEFENSEGAME_E2E__?.api?.getSave()?.gear ?? null),
    );

    // Pin the compare tooltip from the row's "i".
    await tapGameButton(page, infoId);
    await waitForTapTargets(page, [TIP_DISMISS]);

    // Tap where the row's own Equip button sits: the tooltip takes the tap, so
    // the tooltip closes and the drop must not be equipped.
    await tapGameButton(page, `defense-drop-equip-${uid}`);
    await expect
      .poll(
        async () =>
          page.evaluate(
            (id) =>
              window.__DEFENSEGAME_E2E__?.api?.getUiTapTargets()?.[id] != null,
            TIP_DISMISS,
          ),
        { timeout: 10_000, message: "the compare tooltip never closed" },
      )
      .toBe(false);
    const gearAfter = await page.evaluate(() =>
      JSON.stringify(window.__DEFENSEGAME_E2E__?.api?.getSave()?.gear ?? null),
    );
    expect(gearAfter).toBe(gearBefore);
  });

  test("a trinket drop compares against the unlocked relic slot", async ({
    page,
  }) => {
    // gotoE2E clears localStorage on every load, so set the save here and
    // reload: Town keeps the save it booted with.
    await page.goto("/?e2e=1&manualReturn=1", { waitUntil: "networkidle" });
    await expect
      .poll(
        async () =>
          page.evaluate(
            () =>
              window.__DEFENSEGAME_E2E__?.ready === true &&
              window.__DEFENSEGAME_E2E__?.scene === "Town",
          ),
        { timeout: 45_000 },
      )
      .toBe(true);
    await page.evaluate(() => {
      window.__DEFENSEGAME_E2E__?.api?.setSave({
        night: 3,
        permanents: ["relic_slot"],
      });
    });
    await page.reload({ waitUntil: "load" });
    await expect
      .poll(
        async () =>
          page.evaluate(
            () =>
              window.__DEFENSEGAME_E2E__?.ready === true &&
              window.__DEFENSEGAME_E2E__?.scene === "Town",
          ),
        { timeout: 45_000 },
      )
      .toBe(true);
    await page.evaluate(() => {
      window.__DEFENSEGAME_E2E__?.api?.startNight();
    });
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
    await page.evaluate(() => {
      const api = window.__DEFENSEGAME_E2E__?.api;
      api?.setManualReturnToTown(true);
      api?.setGodMode(true);
      api?.setSpawnPlanComplete();
      api?.forceWinNight();
    });
    await expect
      .poll(
        async () =>
          page.evaluate(() => {
            const api = window.__DEFENSEGAME_E2E__?.api;
            return (
              api?.nightEnded() === true && api?.hasReturnButton() === true
            );
          }),
        { timeout: 15_000 },
      )
      .toBe(true);

    // The e2e drop roll is seeded per night: night 3 drops a chest and Lucky
    // Charm, a trinket. Find its row on the night-end card.
    const drop = await page.evaluate(() => {
      const api = window.__DEFENSEGAME_E2E__?.api;
      const save = api?.getSave();
      const targets = api?.getUiTapTargets() ?? {};
      const item = save?.gear.items.find(
        (i) =>
          i.baseId === "lucky_charm" &&
          targets[`defense-drop-info-${i.uid}`] != null,
      );
      return {
        uid: item?.uid ?? null,
        relic: save?.permanents?.includes("relic_slot") ?? false,
      };
    });
    expect(drop.relic, "the save lost the relic_slot permanent").toBe(true);
    expect(drop.uid, "night 3 no longer drops a trinket").not.toBeNull();
    const uid = drop.uid ?? 0;

    // Pin the tooltip: a trinket compares against both trinket slots and the
    // unlocked relic slot.
    await tapGameButton(page, `defense-drop-info-${uid}`);
    await waitForTapTargets(page, [
      "defense-drop-tip-dismiss",
      "defense-drop-tip-slot-trinket1",
      "defense-drop-tip-slot-trinket2",
      "defense-drop-tip-slot-relic",
    ]);

    // Choose Relic, then Equip from the tooltip: the drop goes into `relic`.
    await tapGameButton(page, "defense-drop-tip-slot-relic");
    await waitForTapTargets(page, ["defense-drop-tip-equip"]);
    await tapGameButton(page, "defense-drop-tip-equip");
    await expect
      .poll(
        () =>
          page.evaluate(
            () =>
              window.__DEFENSEGAME_E2E__?.api?.getSave()?.gear.equipped.relic,
          ),
        { timeout: 10_000, message: "the trinket never equipped into relic" },
      )
      .toBe(uid);
  });
});
