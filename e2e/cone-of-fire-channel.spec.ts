import { test, expect } from "@playwright/test";
import { e2eApi, gotoE2E, startDefense } from "./helpers/game";

/**
 * Cone Of Fire's fan FX are only covered by unit tests that drive the class
 * directly. Nothing proved the spell bar reaches the director, the director
 * reaches the FX, and the fans are thrown on the damage ticks of a real run.
 * This spec casts the spell on a real night and counts the flame sprites the
 * fans are made of.
 */

/** `PVFX_TEXTURE.groundFlames`: one fan is 3 + 4 + 3 of these. */
const FLAME_TEXTURE_KEY = "fx_pvfx_ground_flames";

test.describe("Cone Of Fire channel", () => {
  test("throws fan sprites while the channel runs and clears them after", async ({
    page,
  }) => {
    await gotoE2E(page);
    // Defense reads the active page, so the page must carry the spell too.
    await page.evaluate(() => {
      const api = window.__DEFENSEGAME_E2E__?.api;
      const save = api?.getSave();
      if (!api || !save) return;
      const slots = save.spellBar.slots.map(() => "");
      slots[0] = "cone_of_fire";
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
    });
    await startDefense(page);

    const api = e2eApi(page);
    const evidence = await api.eval<{
      castId: string | null;
      fanPeak: number;
      fansAfterChannel: number;
    }>(`(async () => {
      const api = window.__DEFENSEGAME_E2E__?.api;
      if (!api) throw new Error("E2E api missing");
      const flames = () => api.countSpritesByTexture("${FLAME_TEXTURE_KEY}");
      api.setAutoAttackEnabled(false);
      api.castSpell(0);
      let castId = null;
      let fanPeak = 0;
      const channelBy = performance.now() + 15000;
      while (performance.now() < channelBy) {
        const state = api.getSpellCastState();
        if (state.activeSpellId) castId = state.activeSpellId;
        fanPeak = Math.max(fanPeak, flames());
        // The channel is over once it no longer runs the spell.
        if (castId && !state.activeSpellId) break;
        await new Promise((resolve) => setTimeout(resolve, 40));
      }
      // The last fan plays out after the channel, then its sprites go.
      let fansAfterChannel = flames();
      const tailBy = performance.now() + 5000;
      while (fansAfterChannel > 0 && performance.now() < tailBy) {
        await new Promise((resolve) => setTimeout(resolve, 50));
        fansAfterChannel = flames();
      }
      return { castId, fanPeak, fansAfterChannel };
    })()`);

    expect(evidence.castId).toBe("cone_of_fire");
    // Fans on screen during the channel: the damage ticks reached the FX.
    expect(evidence.fanPeak).toBeGreaterThan(0);
    // No fan is left behind once the channel and its tail are over.
    expect(evidence.fansAfterChannel).toBe(0);
  });
});
