import { expect, test, type Page } from "@playwright/test";
import {
  commitMistHuntFromPlanner,
  fleeAdventure,
  waitForActiveRunCleared,
} from "./helpers/adventure";
import { gotoE2E } from "./helpers/game";
import { tapGameButton, waitForTapTargets } from "./helpers/touch";

async function stageCombatMorning(
  page: Page,
  allies: Array<{ allyId: string; nightsLeft: number }> = [],
) {
  await gotoE2E(page);
  await page.evaluate((allies) => {
    const api = window.__DEFENSEGAME_E2E__?.api;
    api?.setSave({
      night: 6,
      gold: 50,
      day: { segment: "morning", spent: [] },
      // A small HP pool makes the enemy hits fast; enough remains for both
      // heals below to show a real gain.
      player: { hp: 320, hpMax: 320 },
      allies,
      spellBar: {
        slots: ["lightning_shield", "", "", "", "", "", "", ""],
        autoCastSpellIds: [],
      },
      consumables: { healing_potion: 2, thunder_bomb: 1 },
      permanents: ["relic_slot"],
      gear: {
        items: [
          {
            uid: 1,
            baseId: "war_relic",
            rarity: "legendary",
            itemLevel: 14,
            uniqueId: "warbanner",
            affixes: [],
          },
        ],
        equipped: { relic: 1 },
        nextUid: 2,
      },
    });
    api?.setGodMode(true);
  }, allies);
}

/**
 * G2 parity proof: the Adventure HUD drives the shared spell bar, potions,
 * bombs, gear actives and the auto-attack toggle through real taps.
 */
test("adventure combat taps cast a spell, use potion, bomb and active ability", async ({
  page,
}) => {
  test.setTimeout(300_000);
  await stageCombatMorning(page);
  await commitMistHuntFromPlanner(page);

  await waitForTapTargets(page, [
    "spell-slot-0",
    "adventure-auto-attack",
    "adventure-potion",
    "adventure-bomb",
    "adventure-active-ability",
  ]);

  // Spell cast through the first bar slot (self shield, always castable).
  await page.evaluate(() =>
    window.__DEFENSEGAME_E2E__?.api?.resetCombatTally(),
  );
  await tapGameButton(page, "spell-slot-0");
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          window.__DEFENSEGAME_E2E__?.api?.getCastTally()?.casts
            ?.lightning_shield ?? 0,
      ),
    )
    .toBe(1);

  // Auto-attack toggle: a tap turns auto-attack off so enemies stay alive and
  // reach the hero.
  await expect
    .poll(() =>
      page.evaluate(() =>
        window.__DEFENSEGAME_E2E__?.api?.getAutoAttackEnabled(),
      ),
    )
    .toBe(true);
  await tapGameButton(page, "adventure-auto-attack");
  await expect
    .poll(() =>
      page.evaluate(() =>
        window.__DEFENSEGAME_E2E__?.api?.getAutoAttackEnabled(),
      ),
    )
    .toBe(false);

  // Let the skirmishers close in and hurt the hero, then freeze the damage.
  // Enemies cross the half-scale map at half speed, so allow extra time.
  const hpBeforeHits = await page.evaluate(
    () => window.__DEFENSEGAME_E2E__?.api?.getPlayerHp() ?? 0,
  );
  await page.evaluate(() => window.__DEFENSEGAME_E2E__?.api?.setGodMode(false));
  await expect
    .poll(
      () => page.evaluate(() => window.__DEFENSEGAME_E2E__?.api?.getPlayerHp()),
      { timeout: 150_000 },
    )
    .toBeLessThan(hpBeforeHits - 180);
  await page.evaluate(() => window.__DEFENSEGAME_E2E__?.api?.setGodMode(true));
  const hpBeforePotion = await page.evaluate(
    () => window.__DEFENSEGAME_E2E__?.api?.getPlayerHp() ?? 0,
  );

  // Potion: heals and spends one charge.
  await tapGameButton(page, "adventure-potion");
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          window.__DEFENSEGAME_E2E__?.api?.getSave()?.consumables
            ?.healing_potion,
      ),
    )
    .toBe(1);
  await expect
    .poll(() =>
      page.evaluate(() => window.__DEFENSEGAME_E2E__?.api?.getPlayerHp()),
    )
    .toBeGreaterThan(hpBeforePotion);

  // Gear active (Warbanner Rally): heals the hero.
  const hpBeforeActive = await page.evaluate(
    () => window.__DEFENSEGAME_E2E__?.api?.getPlayerHp() ?? 0,
  );
  await tapGameButton(page, "adventure-active-ability");
  await expect
    .poll(() =>
      page.evaluate(() => window.__DEFENSEGAME_E2E__?.api?.getPlayerHp()),
    )
    .toBeGreaterThan(hpBeforeActive);

  // Bomb: spends its charge and damages the enemies next to the hero.
  const enemiesBefore = await page.evaluate(
    () => window.__DEFENSEGAME_E2E__?.api?.getLivingEnemyHps() ?? [],
  );
  await tapGameButton(page, "adventure-bomb");
  await expect
    .poll(() =>
      page.evaluate(() => {
        const save = window.__DEFENSEGAME_E2E__?.api?.getSave();
        return save?.consumables?.thunder_bomb ?? 0;
      }),
    )
    .toBe(0);
  await expect
    .poll(() =>
      page.evaluate(() => {
        const hps = window.__DEFENSEGAME_E2E__?.api?.getLivingEnemyHps() ?? [];
        return hps.reduce((sum, hp) => sum + hp, 0);
      }),
    )
    .toBeLessThan(enemiesBefore.reduce((sum, hp) => sum + hp, 0));

  await fleeAdventure(page);
  await waitForActiveRunCleared(page);
  const save = await page.evaluate(() =>
    window.__DEFENSEGAME_E2E__?.api?.getSave(),
  );
  expect(save?.day?.activeRun).toBeUndefined();
  expect(save?.day?.spent).toEqual(["morning"]);
  expect(save?.consumables?.healing_potion).toBe(1);
  expect(save?.consumables?.thunder_bomb).toBeUndefined();
});

test("adventure contract allies spawn, fight, and keep the contract after Flee", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await stageCombatMorning(page, [
    { allyId: "militia-captain", nightsLeft: 2 },
  ]);
  await commitMistHuntFromPlanner(page);
  await waitForTapTargets(page, ["adventure-auto-attack", "adventure-flee"]);

  // The contract spawns with full HP beside the hero and renders its plate.
  await expect
    .poll(() =>
      page.evaluate(
        () => window.__DEFENSEGAME_E2E__?.api?.getAdventureAllyHps() ?? [],
      ),
    )
    .toHaveLength(1);
  expect(
    await page.evaluate(
      () => window.__DEFENSEGAME_E2E__?.api?.getAdventureAllyNames() ?? [],
    ),
  ).toEqual(["Captain Thess"]);

  // With the hero's auto-attack off, the ally must close and land a hit.
  // Allies move at half speed on this half-scale map, so allow extra time.
  await tapGameButton(page, "adventure-auto-attack");
  const enemyHpBefore = await page.evaluate(() => {
    const hps = window.__DEFENSEGAME_E2E__?.api?.getLivingEnemyHps() ?? [];
    return hps.reduce((sum, hp) => sum + hp, 0);
  });
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const hps =
            window.__DEFENSEGAME_E2E__?.api?.getLivingEnemyHps() ?? [];
          return hps.reduce((sum, hp) => sum + hp, 0);
        }),
      { timeout: 90_000 },
    )
    .toBeLessThan(enemyHpBefore);

  await fleeAdventure(page);
  await waitForActiveRunCleared(page);
  const save = await page.evaluate(() =>
    window.__DEFENSEGAME_E2E__?.api?.getSave(),
  );
  expect(save?.day?.activeRun).toBeUndefined();
  expect(save?.allies).toEqual([{ allyId: "militia-captain", nightsLeft: 2 }]);
});
