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

      const stepMs = 1000 / 60;
      api.startFixedStep(stepMs, 42, 0);
      const castPromise = api.castSpell(0);
      for (let i = 0; i < 180 && api.getProjectileCount() === 0; i++) {
        api.stepGame(1);
      }
      await castPromise;

      let tracksFocus = false;
      let sawHomingOnMovingTarget = false;
      for (let i = 0; i < 180; i++) {
        api.offsetEnemyById(target.id, 0, 2.5);
        api.stepGame(1);
        const foe = api.getLivingEnemies().find((e) => e.id === target.id);
        const bolts = api
          .getPlayerSpellProjectiles()
          .filter((p) => p.spellId === "shadow_bolt");
        if (!bolts.length) break;
        for (const bolt of bolts) {
          if (bolt.trackEnemyId === target.id) tracksFocus = true;
          if (foe && bolt.trackEnemyId === target.id) {
            const speed = Math.hypot(bolt.vx, bolt.vy);
            if (speed > 20 && foe.y > 36) {
              const wantAngle = Math.atan2(foe.y - bolt.y, foe.x - bolt.x);
              const flyAngle = Math.atan2(bolt.vy, bolt.vx);
              const delta = Math.atan2(
                Math.sin(wantAngle - flyAngle),
                Math.cos(wantAngle - flyAngle),
              );
              if (Math.abs(delta) < 0.35) sawHomingOnMovingTarget = true;
            }
          }
        }
      }
      const tail = api
        .getPlayerSpellProjectiles()
        .find((p) => p.spellId === "shadow_bolt");
      api.stopFixedStep();
      return {
        targetId: target.id,
        trackId: tail?.trackEnemyId ?? null,
        tracksFocus,
        sawHomingOnMovingTarget,
      };
    })()`);

    expect(result.tracksFocus).toBe(true);
    expect(result.sawHomingOnMovingTarget).toBe(true);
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
