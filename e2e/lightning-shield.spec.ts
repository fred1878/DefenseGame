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

    await api.eval("api.castSpell(0)");
    await expect
      .poll(
        () =>
          api.eval<{ active: boolean; charges: number }>(
            "api.getLightningShieldState()",
          ),
        { timeout: 10_000 },
      )
      .toMatchObject({ active: true, charges: 3 });

    // The E2E night spawns no wave, so these grunts are the only attackers.
    await page.evaluate(() => {
      const api = window.__DEFENSEGAME_E2E__?.api;
      for (const offX of [40, 56, 72])
        api?.spawnTestEnemyByDef("grunt", offX, 0);
    });

    // Sample both probes at 50 ms, so a stun shorter than one poll interval
    // cannot slip between two reads. The last charge must be spent while the
    // buff still holds: an expired buff also reports 0 charges, and that would
    // not prove a hit spent them.
    const evidence = await api.eval<{
      chargeSteps: number[];
      peakStunMs: number;
      activeAtZero: boolean;
    }>(`(async () => {
      const api = window.__DEFENSEGAME_E2E__?.api;
      if (!api) throw new Error("E2E api missing");
      const chargeSteps = [api.getLightningShieldState().charges];
      let peakStunMs = 0;
      let activeAtZero = false;
      const end = performance.now() + 20000;
      while (performance.now() < end) {
        const stun = api.getLivingEnemyStunMs();
        if (stun.length > 0) peakStunMs = Math.max(peakStunMs, ...stun);
        const shield = api.getLightningShieldState();
        if (shield.charges !== chargeSteps[chargeSteps.length - 1]) {
          chargeSteps.push(shield.charges);
          activeAtZero = shield.active && shield.charges === 0;
        }
        if (activeAtZero && peakStunMs > 0) break;
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      return { chargeSteps, peakStunMs, activeAtZero };
    })()`);

    expect(evidence.chargeSteps[0]).toBe(3);
    // Charges only go down, and they reach 0: all three were spent.
    expect(evidence.chargeSteps).toEqual(
      [...evidence.chargeSteps].sort((a, b) => b - a),
    );
    expect(evidence.chargeSteps.at(-1)).toBe(0);
    expect(evidence.activeAtZero).toBe(true);
    // The probe lists living enemies only, so a positive value is an attacker
    // that took a shield hit and is still standing.
    expect(evidence.peakStunMs).toBeGreaterThan(0);
  });
});
