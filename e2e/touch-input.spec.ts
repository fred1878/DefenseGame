import { test, expect, type Page } from "@playwright/test";
import {
  closeBootHandle,
  newDefenseBootedPage,
  waitCombatAttackIdle,
  type BootHandle,
} from "./helpers/hooks";
import {
  dragCanvas,
  getTapTarget,
  holdCanvas,
  releasePointer,
  tapCanvas,
  waitForTapTargets,
} from "./helpers/touch";

/** HP of every living enemy: only the nova may lower it in the spell test. */
function totalEnemyHp(page: Page): Promise<number> {
  return page.evaluate(() =>
    (window.__DEFENSEGAME_E2E__?.api?.getLivingEnemyHps() ?? []).reduce(
      (a, b) => a + b,
      0,
    ),
  );
}

/** Casts of one spell started since the tally was reset. */
function castCount(page: Page, spellId: string): Promise<number> {
  return page.evaluate(
    (id) => window.__DEFENSEGAME_E2E__?.api?.getCastTally().casts[id] ?? 0,
    spellId,
  );
}

test.describe("real pointer / touch input", () => {
  // Boot (and start the night) once for the spec: every test used to pay the
  // full page load again just to reach the same Defense HUD.
  test.describe.configure({ mode: "serial" });

  let boot: BootHandle;
  let page: Page;

  test.beforeAll(async ({ browser }) => {
    boot = await newDefenseBootedPage(browser);
    page = boot.page;
  });

  test.afterAll(async () => {
    await closeBootHandle(boot);
  });

  // One shared night: clear what the previous test spawned and restore the
  // defaults it may have changed (auto attack, the god mode one test needs),
  // so each test starts from the HUD state it expects.
  test.beforeEach(async () => {
    await page.evaluate(() => {
      const api = window.__DEFENSEGAME_E2E__?.api;
      api?.killAllEnemies();
      api?.setAutoAttackEnabled(true);
      api?.setGodMode(false);
    });
    await waitCombatAttackIdle(page);
    await waitForTapTargets(page, [
      "combat-atk",
      "combat-mode",
      "combat-auto",
      "spell-slot-0",
    ]);
  });

  test("canvas tap on ATK starts melee swing", async () => {
    await page.evaluate(() =>
      window.__DEFENSEGAME_E2E__?.api?.spawnTestEnemy(48, 0),
    );
    const atk = await getTapTarget(page, "combat-atk");
    await tapCanvas(page, atk.x, atk.y);
    await expect
      .poll(
        async () =>
          page.evaluate(
            () => window.__DEFENSEGAME_E2E__?.flags.attackPhase ?? "idle",
          ),
        { timeout: 15_000 },
      )
      .not.toBe("idle");
  });

  test("MEL/RNG toggle then ranged ATK via canvas", async () => {
    // Auto attack is on by default and would fire on its own (and keep the
    // attack phase busy), so turn it off: only the ATK tap may hit.
    const auto = await getTapTarget(page, "combat-auto");
    await tapCanvas(page, auto.x, auto.y);
    await expect
      .poll(
        () =>
          page.evaluate(() =>
            window.__DEFENSEGAME_E2E__?.api?.getAutoAttackEnabled(),
          ),
        { timeout: 15_000 },
      )
      .toBe(false);

    // God mode keeps the night running: if the enemy killed the player the
    // scene would leave Defense and the HP list would read as empty.
    await page.evaluate(() => {
      const api = window.__DEFENSEGAME_E2E__?.api;
      api?.setGodMode(true);
      api?.spawnTestEnemy(80, 0);
    });
    const hpBefore = await page.evaluate(() =>
      (window.__DEFENSEGAME_E2E__?.api?.getLivingEnemyHps() ?? []).reduce(
        (a, b) => a + b,
        0,
      ),
    );
    expect(hpBefore).toBeGreaterThan(0);

    // Wait until the toggle has landed in game state and the player is idle;
    // on a loaded CI runner the tap is applied a few frames later, and an ATK
    // tap before that resolves as melee.
    const mode = await getTapTarget(page, "combat-mode");
    await tapCanvas(page, mode.x, mode.y);
    await expect
      .poll(
        () =>
          page.evaluate(() => {
            const api = window.__DEFENSEGAME_E2E__?.api;
            return `${api?.getAttackMode()}:${api?.getAttackPhase()}`;
          }),
        { timeout: 15_000 },
      )
      .toBe("ranged:idle");

    const atk = await getTapTarget(page, "combat-atk");
    const totalHp = () =>
      page.evaluate(() => {
        const s = window.__DEFENSEGAME_E2E__;
        if (s?.scene !== "Defense") return Number.POSITIVE_INFINITY;
        return (s.api?.getLivingEnemyHps() ?? []).reduce((a, b) => a + b, 0);
      });
    // Assert damage, not a kill: total enemy HP must drop (0 if it died).
    // One throw is one event: if a stalled frame eats it, or the walking grunt
    // is out of the shot, no later wait brings the damage back. Throw again
    // whenever the hero is idle; the HP drop still proves the ATK tap landed.
    await expect
      .poll(
        async () => {
          const total = await totalHp();
          if (total >= hpBefore) {
            const idle = await page.evaluate(
              () =>
                (window.__DEFENSEGAME_E2E__?.flags.attackPhase ?? "idle") ===
                "idle",
            );
            if (idle) await tapCanvas(page, atk.x, atk.y);
          }
          return total;
        },
        { timeout: 20_000 },
      )
      .toBeLessThan(hpBefore);
  });

  test("spell slot via canvas tap fires nova", async () => {
    // Tap the bar slot that holds the nova (slot 0 is Fire Bolt in the default
    // bar), then prove two things no other damage can fake: the game recorded
    // the cast, and the blast took the grunt's HP. Auto attack stays off, so
    // the nova is the only source of damage.
    const novaSlot = await page.evaluate(() =>
      (
        window.__DEFENSEGAME_E2E__?.api?.getSave()?.spellBar.slots ?? []
      ).indexOf("fire_nova"),
    );
    expect(novaSlot, "the bar has no fire_nova slot").toBeGreaterThanOrEqual(0);

    // A stone still in flight from the test above must not lower the grunt's HP.
    await expect
      .poll(
        () =>
          page.evaluate(
            () => window.__DEFENSEGAME_E2E__?.api?.getProjectileCount() ?? 0,
          ),
        { timeout: 10_000 },
      )
      .toBe(0);

    await page.evaluate(() => {
      const api = window.__DEFENSEGAME_E2E__?.api;
      api?.setAutoAttackEnabled(false);
      api?.killAllEnemies();
      // Inside the blast radius, so the nova must hit it.
      api?.spawnTestEnemy(80, 40);
    });
    await expect
      .poll(() => totalEnemyHp(page), { timeout: 10_000 })
      .toBeGreaterThan(0);
    const hpBefore = await totalEnemyHp(page);
    const castsBefore = await castCount(page, "fire_nova");

    const slotId = `spell-slot-${novaSlot}`;
    await waitForTapTargets(page, [slotId]);
    const slot = await getTapTarget(page, slotId);
    await tapCanvas(page, slot.x, slot.y);

    // A cast is recorded once: tap the slot again only while none happened.
    await expect
      .poll(
        async () => {
          const casts = await castCount(page, "fire_nova");
          if (casts <= castsBefore) await tapCanvas(page, slot.x, slot.y);
          return casts;
        },
        { timeout: 20_000, message: "the slot tap never cast the nova" },
      )
      .toBeGreaterThan(castsBefore);

    await expect
      .poll(() => totalEnemyHp(page), { timeout: 20_000 })
      .toBeLessThan(hpBefore);
  });

  test("stick does not start inside ATK cluster", async () => {
    const atk = await getTapTarget(page, "combat-atk");
    const before = await page.evaluate(
      () => window.__DEFENSEGAME_E2E__?.player,
    );
    await tapCanvas(page, atk.x, atk.y);
    const after = await page.evaluate(() => window.__DEFENSEGAME_E2E__?.player);
    expect(Math.hypot(after!.x - before!.x, after!.y - before!.y)).toBeLessThan(
      5,
    );
  });

  test("drag-off ATK release clears pressed visual and does not attack", async () => {
    const atk = await getTapTarget(page, "combat-atk");
    await dragCanvas(page, atk.x, atk.y, atk.x, atk.y - 160);
    await expect
      .poll(
        async () =>
          page.evaluate(() =>
            window.__DEFENSEGAME_E2E__?.api?.isUiButtonPressed("combat-atk"),
          ),
        { timeout: 5_000 },
      )
      .toBe(false);
    await expect
      .poll(
        async () =>
          page.evaluate(
            () => window.__DEFENSEGAME_E2E__?.flags.attackPhase ?? "idle",
          ),
        { timeout: 3_000 },
      )
      .toBe("idle");
  });

  test("combat-auto toggles auto attack", async () => {
    const before = await page.evaluate(
      () => window.__DEFENSEGAME_E2E__?.api?.getAutoAttackEnabled() ?? false,
    );
    const auto = await getTapTarget(page, "combat-auto");
    await tapCanvas(page, auto.x, auto.y);
    await expect
      .poll(
        async () =>
          page.evaluate(() =>
            window.__DEFENSEGAME_E2E__?.api?.getAutoAttackEnabled(),
          ),
        { timeout: 5_000 },
      )
      .toBe(!before);
  });

  test("@manual pointer down shows pressed visual on combat-auto", async () => {
    const auto = await getTapTarget(page, "combat-auto");
    await holdCanvas(page, auto.x, auto.y);
    await expect
      .poll(
        async () =>
          page.evaluate(() =>
            window.__DEFENSEGAME_E2E__?.api?.isUiButtonPressed("combat-auto"),
          ),
        { timeout: 3_000 },
      )
      .toBe(true);
    await releasePointer(page);
    await expect
      .poll(
        async () =>
          page.evaluate(() =>
            window.__DEFENSEGAME_E2E__?.api?.isUiButtonPressed("combat-auto"),
          ),
        { timeout: 3_000 },
      )
      .toBe(false);
  });
});
