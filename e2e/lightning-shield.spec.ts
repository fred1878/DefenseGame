import { test, expect } from "@playwright/test";
import { e2eApi, gotoE2E, startDefense } from "./helpers/game";

/** The shock the shield deals on a plain hit (a crit deals more). */
const SHOCK_MIN_DAMAGE = 12;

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
    test.setTimeout(90_000);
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

    const evidence = await api.eval<{
      castActive: boolean;
      castCharges: number;
      rounds: Array<{
        chargesBefore: number;
        chargesAfter: number;
        hpLoss: number;
        peakStunMs: number;
      }>;
      sceneAtEnd: string;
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
      const rounds = [];
      // One grunt at a time, each on its own side. Three spawned together at
      // the same bearing crowd the hero and each other, and a round where two
      // of them never land a swing in the buff's 8 s made this spec flaky.
      for (const [offX, offY] of [[48, 0], [-48, 0], [0, 48]]) {
        const chargesBefore = api.getLightningShieldState().charges;
        api.spawnTestEnemyByDef("grunt", offX, offY);
        const hpBefore = api.getLivingEnemyHps()[0];
        let peakStunMs = 0;
        // A grunt winds up for 160 ms and swings about once a second. Under CI
        // load the defense loop can run slower than wall clock, so allow extra
        // time before giving up on this grunt (still one grunt at a time).
        const waitForChargeSpend = async (deadlineMs) => {
          while (
            performance.now() < deadlineMs &&
            api.getLightningShieldState().charges === chargesBefore
          ) {
            const stun = api.getLivingEnemyStunMs();
            if (stun.length > 0) peakStunMs = Math.max(peakStunMs, ...stun);
            await new Promise((resolve) => setTimeout(resolve, 50));
          }
        };
        await waitForChargeSpend(performance.now() + 4500);
        if (api.getLightningShieldState().charges === chargesBefore) {
          await waitForChargeSpend(performance.now() + 3500);
        }
        // The hit and its stun land in the same tick: read the stun once more
        // before the body leaves the field.
        const stun = api.getLivingEnemyStunMs();
        if (stun.length > 0) peakStunMs = Math.max(peakStunMs, ...stun);
        const chargesAfter = api.getLightningShieldState().charges;
        const hpAfter = api.getLivingEnemyHps()[0];
        rounds.push({
          chargesBefore,
          chargesAfter,
          hpLoss: (hpBefore ?? 0) - (hpAfter ?? 0),
          peakStunMs,
        });
        // Clear the field, so the next grunt is the only attacker.
        api.killAllEnemies();
        await new Promise((resolve) => setTimeout(resolve, 150));
      }
      return {
        castActive: cast.active,
        castCharges: cast.charges,
        rounds,
        sceneAtEnd: window.__DEFENSEGAME_E2E__?.scene ?? "",
      };
    })()`);

    expect(evidence.castActive).toBe(true);
    expect(evidence.castCharges).toBe(3);
    expect(evidence.rounds).toHaveLength(3);
    // One hit per attacker: each grunt spent one charge of its own.
    expect(evidence.rounds.map((round) => round.chargesBefore)).toEqual([
      3, 2, 1,
    ]);
    expect(evidence.rounds.map((round) => round.chargesAfter)).toEqual([
      2, 1, 0,
    ]);
    // The melee hit answered with a shock on the attacker that threw it.
    for (const round of evidence.rounds) {
      expect(round.hpLoss).toBeGreaterThanOrEqual(SHOCK_MIN_DAMAGE);
      expect(round.peakStunMs).toBeGreaterThan(0);
    }
    // The run outlived the test: the scene never left Defense, so the charges
    // were spent by the shield, not read off after a night end.
    expect(evidence.sceneAtEnd).toBe("Defense");
  });
});
