import { test, expect } from "@playwright/test";
import { e2eApi, gotoE2E, startDefense } from "./helpers/game";

/**
 * Lightning Shield's charges and attacker stun were only ever checked in manual
 * nights. This spec casts the spell on a real run, lets grunts hit the player,
 * and reads both through the e2e probes, so CI proves a landed melee hit spends
 * one charge and stuns the enemy that threw it.
 */
test.describe("Lightning Shield", () => {
  test("three melee hits spend every charge and stun the attackers", async ({
    page,
  }) => {
    await gotoE2E(page);
    // Defense reads the active page, so the page must carry the spell too.
    await page.evaluate(() => {
      const api = window.__DEFENSEGAME_E2E__?.api;
      const save = api?.getSave();
      if (!api || !save) return;
      const slots = save.spellBar.slots.map(() => "");
      slots[0] = "lightning_shield";
      const active = save.spellBar.activePage ?? 0;
      const pages = save.spellBar.pages?.map((page, index) =>
        index === active ? { ...page, slots, autoCastSpellIds: [] } : page,
      );
      // `pages` is optional, and exactOptionalPropertyTypes rejects an
      // explicit `undefined`, so only set it when the save has one.
      const next = {
        ...save.spellBar,
        slots,
        autoCastSpellIds: [] as string[],
      };
      if (pages) next.pages = pages;
      api.setSave({ night: 1, spellBar: next });
    });
    await startDefense(page);

    const api = e2eApi(page);
    await page.evaluate(() => {
      // Auto-attack off: the hero must not knock the grunts out of reach.
      window.__DEFENSEGAME_E2E__?.api?.setAutoAttackEnabled(false);
    });

    // Cast, spawn the attackers and sample inside one page tick: a hit that
    // landed between two separate calls would spend a charge before the first
    // reading, and the run would look one short. The E2E night spawns no wave,
    // so these grunts are the only attackers, and they walk in while the buff
    // still holds.
    const evidence = await api.eval<{
      castActive: boolean;
      castCharges: number;
      chargeSteps: number[];
      peakStunMs: number;
      answers: number;
    }>(`(async () => {
      const api = window.__DEFENSEGAME_E2E__?.api;
      if (!api) throw new Error("E2E api missing");
      api.castSpell(0);
      // Wait for the buff, but spawn nothing until it holds: the grunts must not
      // be able to land a hit before the first charge reading.
      const castBy = performance.now() + 3000;
      let cast = api.getLightningShieldState();
      while (!cast.active && performance.now() < castBy) {
        await new Promise((resolve) => setTimeout(resolve, 50));
        cast = api.getLightningShieldState();
      }
      for (const offX of [40, 56, 72]) api.spawnTestEnemyByDef("grunt", offX, 0);
      const chargeSteps = [api.getLightningShieldState().charges];
      let peakStunMs = 0;
      // One shock hit is recorded inside the hit handler for each charge the
      // shield spends, so this count does not depend on whether the buff ends
      // in the same tick as the last charge, or on a 50 ms sample catching it.
      const shieldAnswers = () =>
        api.getCastTally().bySource.lightning_shield?.hits ?? 0;
      const end = performance.now() + 20000;
      while (performance.now() < end) {
        const stun = api.getLivingEnemyStunMs();
        if (stun.length > 0) peakStunMs = Math.max(peakStunMs, ...stun);
        const shield = api.getLightningShieldState();
        if (shield.charges !== chargeSteps[chargeSteps.length - 1]) {
          chargeSteps.push(shield.charges);
        }
        if (
          shieldAnswers() >= 3 &&
          chargeSteps[chargeSteps.length - 1] === 0 &&
          peakStunMs > 0
        ) {
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      return {
        castActive: cast.active,
        castCharges: cast.charges,
        chargeSteps,
        peakStunMs,
        answers: shieldAnswers(),
      };
    })()`);

    expect(evidence.castActive).toBe(true);
    expect(evidence.castCharges).toBe(3);
    expect(evidence.chargeSteps[0]).toBe(3);
    // Charges only go down, and they reach 0: all three were spent.
    expect(evidence.chargeSteps).toEqual(
      [...evidence.chargeSteps].sort((a, b) => b - a),
    );
    expect(evidence.chargeSteps.at(-1)).toBe(0);
    // Three shock hits, one per charge. The tally counts them where they land,
    // so it holds even when the buff ends in the same tick as the last charge
    // and a sample only sees `active: false, charges: 0`.
    expect(evidence.answers).toBe(3);
    // The probe lists living enemies only, so a positive value is an attacker
    // that took a shield hit and is still standing.
    expect(evidence.peakStunMs).toBeGreaterThan(0);
  });
});
