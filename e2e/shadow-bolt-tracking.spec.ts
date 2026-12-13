/**
 * Shadow bolt homing E2E. These tests use the browser's real-time loop and
 * `await api.castSpell()` inside `page.evaluate`, not `startDefense`'s fixed-step
 * harness.
 *
 * Fixed-step (`DefenseSceneE2eHost.step` / `e2eApi.step` per frame) makes
 * wind-up and cast timing deterministic for combat specs, but homing needs the
 * bolt to steer across many frames while the target moves. Under fixed-step,
 * `defenseSceneE2eCastSpellSlot` cannot wait for the full channel without
 * blowing Playwright's timeout, and polling `getPlayerSpellProjectiles()` on
 * frame 0 often runs before the projectile exists.
 *
 * The moving-target test jogs the grunt with `offsetEnemyById` before and during
 * the poll loop, pre-offsetting so the bolt has a long chase window. Homing is
 * asserted from position deltas (`stepY * toFoeY > 0`), not raw `vy`, because
 * steering rotates the velocity vector each frame.
 */
import { test, expect } from "@playwright/test";
import { e2eApi, gotoE2E, startDefense } from "./helpers/game";

function armSpellBar(page: import("@playwright/test").Page, slot0: string) {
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

test.describe("Shadow Bolt tracking", () => {
  test("homes on a target that moves during flight", async ({ page }) => {
    await gotoE2E(page);
    await armSpellBar(page, "shadow_bolt");
    await startDefense(page);

    const result = await e2eApi(page).eval<{
      targetId: string;
      trackId: string | null;
      tracksFocus: boolean;
      sawHomingOnMovingTarget: boolean;
      maxAbsFoeY: number;
      maxAbsBoltStepY: number;
    }>(`(async () => {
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

      await api.castSpell(0);
      const deadline = performance.now() + 2500;
      let tracksFocus = false;
      let sawHomingOnMovingTarget = false;
      let prevBolt = null;
      let maxAbsFoeY = 0;
      let maxAbsBoltStepY = 0;
      while (performance.now() < deadline) {
        await new Promise((r) => setTimeout(r, 16));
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

    const result = await e2eApi(page).eval<{
      shadowTrackId: string | null;
      secondId: string | null;
      deathless: boolean;
    }>(`(async () => {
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
      const deadline = performance.now() + 2500;
      let shadowTrackId = null;
      let deathless = false;
      while (performance.now() < deadline) {
        await new Promise((r) => setTimeout(r, 40));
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

    expect(result.deathless).toBe(true);
    expect(result.shadowTrackId).toBe(result.secondId);
  });
});
