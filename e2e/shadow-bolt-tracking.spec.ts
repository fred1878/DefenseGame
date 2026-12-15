/**
 * Shadow bolt homing E2E. Both tests drive the game with the fixed-step harness
 * (`startFixedStep` / `stepGame`): the animation-frame loop sleeps and the test
 * advances the game one 1/60 s frame at a time, sampling the bolt after every
 * frame. They used to poll with `setTimeout` against the wall clock, so a slow
 * runner either skipped the frames in which the bolt visibly homed or let the
 * 2.5 s deadline pass before the bolt existed. Stepping by hand makes the result
 * the same on any machine.
 *
 * `castSpell` resolves at once under fixed steps (nothing to wait out on a clock
 * that does not advance), so the tests cast, then step through the wind-up and
 * the flight themselves.
 *
 * The moving-target test jogs the grunt with `offsetEnemyById` before and during
 * the sampling loop, pre-offsetting so the bolt has a long chase window. Homing
 * is asserted from position deltas (`stepY * toFoeY > 0`), not raw `vy`, because
 * steering rotates the velocity vector each frame.
 */
import { test, expect, type Page } from "@playwright/test";
import { e2eApi, gotoE2E, startDefense } from "./helpers/game";

function armSpellBar(page: Page, slot0: string) {
  return page.evaluate((spellId) => {
    const api = window.__DEFENSEGAME_E2E__?.api;
    const save = api?.getSave();
    if (!api || !save) return;
    const slots = save.spellBar.slots.map(() => "");
    slots[0] = spellId;
    const active = save.spellBar.activePage ?? 0;
    const pages = save.spellBar.pages?.map((page, index) =>
      index === active ? { ...page, slots, autoCastSpellIds: [] } : page,
    );
    const next = {
      ...save.spellBar,
      slots,
      autoCastSpellIds: [] as string[],
    };
    if (pages) next.pages = pages;
    api.setSave({ night: 1, spellBar: next });
  }, slot0);
}

/** Put the game on fixed 1/60 s steps; the animation-frame loop sleeps. */
function startFixedSteps(page: Page) {
  return page.evaluate(() =>
    window.__DEFENSEGAME_E2E__?.api?.startFixedStep(1000 / 60, 11),
  );
}

function stopFixedSteps(page: Page) {
  return page.evaluate(() => window.__DEFENSEGAME_E2E__?.api?.stopFixedStep());
}

test.describe("Shadow Bolt tracking", () => {
  test("homes on a target that moves during flight", async ({ page }) => {
    await gotoE2E(page);
    await armSpellBar(page, "shadow_bolt");
    await startDefense(page);
    await startFixedSteps(page);

    const result = await e2eApi(page).eval<{
      targetId: string;
      trackId: string | null;
      tracksFocus: boolean;
      sawHomingOnMovingTarget: boolean;
      maxAbsFoeY: number;
      maxAbsBoltStepY: number;
    }>(`(() => {
      const api = window.__DEFENSEGAME_E2E__?.api;
      if (!api) throw new Error("E2E api missing");
      api.setGodMode(true);
      api.setAutoAttackEnabled(false);
      api.setSpawnPlanComplete(false);
      api.setPlayerPosition(0, 0);
      api.killAllEnemies();
      api.spawnTestEnemyByDef("grunt", 200, 0);
      const target = api.getLivingEnemies()[0];
      if (!target) throw new Error("grunt missing");
      api.setFocusEnemyId(target.id);
      for (let p = 0; p < 18; p += 1) {
        api.offsetEnemyById(target.id, 0, 3);
      }

      void api.castSpell(0);
      let tracksFocus = false;
      let sawHomingOnMovingTarget = false;
      let prevBolt = null;
      let maxAbsFoeY = 0;
      let maxAbsBoltStepY = 0;
      // 150 frames is 2.5 s of game time.
      for (let frame = 0; frame < 150; frame += 1) {
        api.stepGame(1);
        api.offsetEnemyById(target.id, 0, 2.5);
        const foe = api.getLivingEnemies().find((e) => e.id === target.id);
        if (foe) maxAbsFoeY = Math.max(maxAbsFoeY, Math.abs(foe.y));
        const bolts = api
          .getPlayerSpellProjectiles()
          .filter((p) => p.spellId === "shadow_bolt");
        for (const bolt of bolts) {
          if (bolt.trackEnemyId === target.id) tracksFocus = true;
          if (foe && bolt.trackEnemyId === target.id) {
            if (prevBolt) {
              const stepY = bolt.y - prevBolt.y;
              const toFoeY = foe.y - bolt.y;
              maxAbsBoltStepY = Math.max(maxAbsBoltStepY, Math.abs(stepY));
              if (stepY * toFoeY > 0 && Math.abs(stepY) > 0.1) {
                sawHomingOnMovingTarget = true;
              }
            }
            prevBolt = { x: bolt.x, y: bolt.y };
          }
        }
        if (tracksFocus && sawHomingOnMovingTarget) break;
      }
      const tail = api
        .getPlayerSpellProjectiles()
        .find((p) => p.spellId === "shadow_bolt");
      return {
        targetId: target.id,
        trackId: tail?.trackEnemyId ?? null,
        tracksFocus,
        sawHomingOnMovingTarget,
        maxAbsFoeY,
        maxAbsBoltStepY,
      };
    })()`);
    await stopFixedSteps(page);

    expect(result, JSON.stringify(result)).toMatchObject({
      tracksFocus: true,
      sawHomingOnMovingTarget: true,
    });
  });

  test("Deathless bonus shadow bolt tracks the second-nearest enemy", async ({
    page,
  }) => {
    await gotoE2E(page);
    await armSpellBar(page, "fire_bolt");
    await startDefense(page);
    await startFixedSteps(page);

    const result = await e2eApi(page).eval<{
      shadowTrackId: string | null;
      secondId: string | null;
      deathless: boolean;
    }>(`(() => {
      const api = window.__DEFENSEGAME_E2E__?.api;
      if (!api) throw new Error("E2E api missing");
      api.setGodMode(true);
      api.setAutoAttackEnabled(false);
      api.setSpawnPlanComplete(false);
      api.setPlayerPosition(0, 0);
      api.killAllEnemies();
      api.primeDeathlessShadowform();
      api.spawnTestEnemyByDef("grunt", 120, 0);
      api.spawnTestEnemyByDef("grunt", 0, 100);
      const enemies = api.getLivingEnemies();
      if (enemies.length < 2) throw new Error("need two grunts");
      const byDist = [...enemies].sort(
        (a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y),
      );
      const nearest = byDist[0];
      const second = byDist[1];
      if (!nearest || !second) throw new Error("sorted enemies missing");

      void api.castSpell(0);
      let shadowTrackId = null;
      let deathless = false;
      for (let frame = 0; frame < 150; frame += 1) {
        api.stepGame(1);
        const shadow = api
          .getPlayerSpellProjectiles()
          .find((p) => p.spellId === "shadow_bolt");
        if (shadow) {
          deathless = shadow.talentHitSourceId === "deathless";
          shadowTrackId = shadow.trackEnemyId;
          if (shadowTrackId) break;
        }
      }
      return {
        shadowTrackId,
        secondId: second.id,
        deathless,
      };
    })()`);
    await stopFixedSteps(page);

    expect(result.deathless).toBe(true);
    expect(result.shadowTrackId).toBe(result.secondId);
  });
});
