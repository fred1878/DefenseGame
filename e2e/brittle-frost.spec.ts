/**
 * Brittle VFX: a frost spell direct hit applies Brittle, tints the enemy ice
 * blue, and lists the affliction on the focus strip. Fixed-step so CI is stable.
 */
import { test, expect, type Page } from "@playwright/test";
import { e2eApi, gotoE2E, startDefense } from "./helpers/game";

const BRITTLE_TINT = 0x5eb0f0;

function armSpellBar(page: Page, spellId: string) {
  return page.evaluate((id) => {
    const api = window.__DEFENSEGAME_E2E__?.api;
    const save = api?.getSave();
    if (!api || !save) return;
    const slots = save.spellBar.slots.map(() => "");
    slots[0] = id;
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
  }, spellId);
}

test.describe("Brittle frost VFX", () => {
  test("ice bolt marks brittle on the focus strip and tints the enemy", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await gotoE2E(page);
    await armSpellBar(page, "ice_bolt");
    await startDefense(page);

    const result = await e2eApi(page).eval<{
      afflictionIds: string[];
      tint: number | null;
    }>(`(() => {
      const api = window.__DEFENSEGAME_E2E__?.api;
      if (!api) throw new Error("E2E api missing");
      const FRAMES_PER_S = 60;
      api.setGodMode(true);
      api.setAutoAttackEnabled(false);
      api.setZeroSpellCooldown(true);
      api.primeBrittleTalent();
      api.startFixedStep(1000 / 60, 17);
      api.killAllEnemies();
      api.setPlayerPosition(0, 0);
      api.spawnTestEnemyByDef("grunt", 160, 0);
      const target = api.getLivingEnemies()[0];
      if (!target) throw new Error("grunt missing");
      api.setFocusEnemyId(target.id);
      void api.castSpell(0);
      let afflictionIds = api.getFocusAfflictionIds();
      let tint = api.getEnemyTintTopLeft(target.id);
      for (
        let i = 0;
        i < 4 * FRAMES_PER_S &&
        !afflictionIds.includes("enemy_afflict_brittled");
        i += 1
      ) {
        api.stepGame(1);
        afflictionIds = api.getFocusAfflictionIds();
        tint = api.getEnemyTintTopLeft(target.id);
      }
      api.stopFixedStep();
      return { afflictionIds, tint };
    })()`);

    expect(result.afflictionIds).toContain("enemy_afflict_brittled");
    expect(result.tint).toBe(BRITTLE_TINT);
  });
});
