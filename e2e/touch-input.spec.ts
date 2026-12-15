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
  tapUntil,
  waitForTapTargets,
} from "./helpers/touch";

/** Attack phase as the game reports it ("idle" when it reports none). */
function attackPhase(p: Page) {
  return p.evaluate(
    () => window.__DEFENSEGAME_E2E__?.flags.attackPhase ?? "idle",
  );
}

/** Melee swings the game has started this run (monotone; a slow frame cannot hide one). */
function meleeSwings(p: Page): Promise<number> {
  return p.evaluate(
    () => window.__DEFENSEGAME_E2E__?.api?.getMeleeSwingCount() ?? 0,
  );
}

/** HP of every living enemy: only the nova may lower it in the spell test. */
function totalEnemyHp(page: Page): Promise<number> {
  return page.evaluate(() =>
    (window.__DEFENSEGAME_E2E__?.api?.getLivingEnemyHps() ?? []).reduce(
      (a, b) => a + b,
      0,
    ),
  );
}

/** The nova's own blast damage (`spells.json` baseDamage; a crit only adds). */
const NOVA_MIN_DAMAGE = 67;

/** `PVFX_TEXTURE.flameRing`: the blast ring only the nova draws. */
const NOVA_RING_TEXTURE = "fx_pvfx_flame_ring";

/**
 * Start watching the scene for the nova's blast ring. The ring plays for about
 * half a second, so a slow frame between two polls could miss it; this watch
 * runs every frame and records the ring once it is on screen.
 */
function watchNovaRing(page: Page): Promise<void> {
  return page.evaluate((key) => {
    const watch = window as unknown as { novaRingSeen?: boolean };
    watch.novaRingSeen = false;
    const stopAt = performance.now() + 20_000;
    const tick = () => {
      if (window.__DEFENSEGAME_E2E__?.api?.countSpritesByTexture(key)) {
        watch.novaRingSeen = true;
        return;
      }
      if (performance.now() < stopAt) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, NOVA_RING_TEXTURE);
}

/** Whether the nova's blast ring has been on screen since the watch started. */
function novaRingSeen(page: Page): Promise<boolean> {
  return page.evaluate(
    () =>
      (window as unknown as { novaRingSeen?: boolean }).novaRingSeen === true,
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
    // The swing is a one-shot latch: a tap the game never saw starts no swing,
    // so tap again while idle instead of waiting on one tap. Read the swing
    // count, not the phase: a slow frame can start and finish a swing between
    // two reads, and the phase snapshots would then miss it.
    const swingsBefore = await meleeSwings(page);
    const swung = await tapUntil(
      page,
      atk,
      async () => (await meleeSwings(page)) > swingsBefore,
      {
        attempts: 4,
        timeoutMs: 4_000,
        isReady: async () => (await attackPhase(page)) === "idle",
      },
    );
    expect(swung, "ATK tap never started a swing").toBe(true);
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
    // A dropped MODE tap leaves the next ATK tap in melee, so tap again while
    // the mode still reads melee, then wait for the hero to be idle.
    const switched = await tapUntil(page, mode, () =>
      page.evaluate(
        () => window.__DEFENSEGAME_E2E__?.api?.getAttackMode() === "ranged",
      ),
    );
    expect(switched, "MODE tap never switched to ranged").toBe(true);
    await waitCombatAttackIdle(page);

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
    // bar), then prove the cast through the spell itself: the nova's own blast
    // ring appears, and the blast takes the grunt's HP by the nova's damage.
    // Auto attack stays off, so the nova is the only source of damage.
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
      // Inside the blast radius, with enough HP to survive the blast so the
      // damage can be read back.
      api?.spawnTestEnemyByDef("grunt", 80, 40);
    });
    await expect
      .poll(() => totalEnemyHp(page), { timeout: 10_000 })
      .toBeGreaterThan(0);
    const hpBefore = await totalEnemyHp(page);

    const slotId = `spell-slot-${novaSlot}`;
    await waitForTapTargets(page, [slotId]);
    const slot = await getTapTarget(page, slotId);
    await watchNovaRing(page);
    await tapCanvas(page, slot.x, slot.y);

    // A dropped tap starts no cast. Tap the slot again while neither the ring
    // nor the blast damage has shown up, and stop on the first cast.
    await expect
      .poll(
        async () => {
          const ring = await novaRingSeen(page);
          const total = await totalEnemyHp(page);
          if (!ring && total >= hpBefore) await tapCanvas(page, slot.x, slot.y);
          return { ring, damaged: total < hpBefore };
        },
        { timeout: 20_000, message: "the slot tap never cast the nova" },
      )
      .toEqual({ ring: true, damaged: true });

    // The blast deals the nova's own damage (its burn and a crit only add), so
    // the HP loss belongs to the nova and not to a stone still in flight.
    const hpAfter = await totalEnemyHp(page);
    expect(hpBefore - hpAfter).toBeGreaterThanOrEqual(NOVA_MIN_DAMAGE);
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
    // Auto attack would add swings of its own; the drag must be the only source.
    await page.evaluate(() =>
      window.__DEFENSEGAME_E2E__?.api?.setAutoAttackEnabled(false),
    );
    const swingsBefore = await meleeSwings(page);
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
    // The phase alone can pass between two reads: the swing count proves that
    // every swing the drag could have started was seen.
    expect(await meleeSwings(page)).toBe(swingsBefore);
  });

  test("combat-auto toggles auto attack", async () => {
    const before = await page.evaluate(
      () => window.__DEFENSEGAME_E2E__?.api?.getAutoAttackEnabled() ?? false,
    );
    const auto = await getTapTarget(page, "combat-auto");
    // Toggle: tap again only while auto attack still reads its old value, so a
    // retry cannot flip it back.
    const toggled = await tapUntil(
      page,
      auto,
      async () =>
        (await page.evaluate(() =>
          window.__DEFENSEGAME_E2E__?.api?.getAutoAttackEnabled(),
        )) === !before,
    );
    expect(toggled, "combat-auto tap never toggled auto attack").toBe(true);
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
