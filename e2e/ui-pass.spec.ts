import { expect, type Page, test } from "@playwright/test";
import { writeProofArtifact } from "./helpers/artifacts";
import { gotoE2E, startDefense } from "./helpers/game";
import { tapGameButton, waitForTapTargets } from "./helpers/touch";

/**
 * Captures every Fortify-related screen at the game's normal resolution for
 * the UI review (`E2E_ARTIFACT_DIR=... npx playwright test e2e/ui-pass.spec.ts`).
 */
const YARD = "town-building-town_special_gravewright_yard";
const CLINIC = "town-building-town_special_plague_clinic";

const api = <T>(page: Page, body: string, arg?: unknown) =>
  page.evaluate(
    ({ b, a }) => {
      const e2e = window.__DEFENSEGAME_E2E__?.api;
      return new Function("api", "arg", `return (${b})`)(e2e, a) as T;
    },
    { b: body, a: arg },
  );

async function shot(page: Page, name: string): Promise<void> {
  await page.waitForTimeout(250);
  writeProofArtifact(`${name}.png`, await page.screenshot({ type: "png" }));
}

async function openFortify(page: Page, level: number): Promise<void> {
  await tapGameButton(page, YARD);
  await expect
    .poll(
      () => api<number | undefined>(page, "api.fortifyState()?.yardLevel"),
      {
        timeout: 20_000,
      },
    )
    .toBe(level);
}

async function closeFortify(page: Page): Promise<void> {
  await tapGameButton(page, "close");
  await expect.poll(() => api(page, "api.fortifyState()")).toBeNull();
}

test.describe("UI pass captures", () => {
  // Manual capture run only: it writes PNGs and asserts nothing CI needs.
  test.skip(
    !process.env.E2E_ARTIFACT_DIR,
    "manual capture: set E2E_ARTIFACT_DIR",
  );
  test("Fortify, sandbox, layouts, pickers, night", async ({ page }) => {
    test.setTimeout(180_000);
    await gotoE2E(page);
    await api(page, "api.setSave(arg)", {
      night: 12,
      gold: 900,
      buildings: { yard: 3 },
    });
    await shot(page, "01-town-yard");

    // Build a base: walls, traps, a keg, both turrets.
    await openFortify(page, 3);
    await shot(page, "02-fortify-empty-palette");
    // The rock at 4,8 reserves 3-5 x 7-9, so the wall row starts at 0.
    const plan: Array<[string, number, number]> = [
      ["palisade", 0, 8],
      ["palisade", 1, 8],
      ["palisade", 2, 8],
      ["palisade", 6, 8],
      ["palisade", 7, 8],
      ["spike_trap", 0, 11],
      ["tar_pit", 4, 12],
      ["powder_keg", 8, 11],
      ["arrow_turret", 2, 11],
      ["ballista", 6, 12],
    ];
    const count = async () =>
      (await api<number | undefined>(
        page,
        "api.getSave()?.defense.structures.length",
      )) ?? 0;
    for (const [index, [type, x, y]] of plan.entries()) {
      await api(page, "api.fortifyArm(arg)", type);
      await api(page, "api.fortifyTapTile(arg[0], arg[1])", [x, y]);
      // A refused tap would leave the screenshots below short of the plan.
      expect(await count(), `tap ${type} ${x},${y}`).toBe(index + 1);
    }
    // Hero clearing: the armed turret still previews its range, but the tap
    // is refused and adds nothing.
    const beforeBlocked = await count();
    await api(page, "api.fortifyArm(arg)", "arrow_turret");
    await api(page, "api.fortifyTapTile(arg[0], arg[1])", [4, 10]);
    expect(await count()).toBe(beforeBlocked);
    await shot(page, "03-fortify-armed-turret-range-preview");
    await api(page, "api.fortifyArm(arg)", null);
    await api(page, "api.fortifyTapTile(arg[0], arg[1])", [1, 8]);
    await shot(page, "04-fortify-wall-selected-upgrade");
    await closeFortify(page);

    // Wear the base down and ruin one wall, then reopen.
    await api(
      page,
      `(() => {
        const s = api.getSave();
        const structures = s.defense.structures.map((st, i) =>
          i === 0 ? { ...st, hp: 0, ruined: true } :
          st.typeId === "palisade" ? { ...st, hp: Math.max(1, Math.round(st.hp * 0.35)) } :
          st.typeId === "spike_trap" ? { ...st, charges: 1 } : st);
        api.setSave({ defense: { ...s.defense, structures } });
      })()`,
    );
    await openFortify(page, 3);
    await shot(page, "05-fortify-worn-repair-all");
    await api(page, "api.fortifyTapTile(arg[0], arg[1])", [1, 8]);
    await shot(page, "06-fortify-ruin-selected-rebuild");
    await api(page, "api.fortifyTapTile(arg[0], arg[1])", [2, 8]);
    await shot(page, "07-fortify-worn-wall-selected");
    await api(page, "api.fortifyTapTile(arg[0], arg[1])", [6, 12]);
    await shot(page, "08-fortify-turret-selected");

    // Sandbox + layouts manager.
    await tapGameButton(page, "mode");
    await expect
      .poll(() => api<boolean | undefined>(page, "api.fortifySandbox()?.open"))
      .toBe(true);
    await shot(page, "09-fortify-sandbox");
    await tapGameButton(page, "copy-base");
    await shot(page, "10-fortify-sandbox-copied-base");
    await tapGameButton(page, "layouts");
    await waitForTapTargets(page, ["layouts:new", "layouts:close"]);
    await shot(page, "11-layouts-manager");
    await tapGameButton(page, "layouts:new");
    await tapGameButton(page, "layouts:new");
    await shot(page, "12-layouts-manager-three");
    const firstId = await api<string>(
      page,
      "api.fortifySandbox()?.layouts[0]?.id",
    );
    await tapGameButton(page, `layouts:row:${firstId}`);
    await tapGameButton(page, "layouts:rename");
    await waitForTapTargets(page, ["rename:ok", "rename:key:m"]);
    await shot(page, "13-rename-input-empty-keyboard");
    await tapGameButton(page, "rename:clear");
    for (const ch of "maze") await tapGameButton(page, `rename:key:${ch}`);
    await shot(page, "13b-rename-input-typed");
    await tapGameButton(page, "rename:ok");
    await shot(page, "13c-layouts-manager-renamed");
    await tapGameButton(page, "layouts:close");
    await shot(page, "14-sandbox-after-layouts");
    await tapGameButton(page, "mode");
    await closeFortify(page);

    // Setup panels: the picker row plus Edit.
    await waitForTapTargets(page, [CLINIC]);
    await tapGameButton(page, CLINIC);
    await waitForTapTargets(page, [
      "wave-planner-start",
      "wave-planner-layout",
    ]);
    await tapGameButton(page, "wave-planner-layout");
    await shot(page, "15-wave-planner-layout-picker");
    await tapGameButton(page, "wave-planner-layout-edit");
    await expect
      .poll(
        () => api<boolean | undefined>(page, "api.fortifySandbox()?.open"),
        {
          timeout: 20_000,
        },
      )
      .toBe(true);
    await shot(page, "15b-edit-layout-opens-sandbox");
    await closeFortify(page);
    await api(page, "api.openEndlessPanel()");
    await waitForTapTargets(page, ["endless-start", "endless-layout"]);
    await shot(page, "16-endless-layout-picker");
    await tapGameButton(page, "endless-close");
    await page.waitForTimeout(300);

    // Night with the saved base.
    await startDefense(page, { via: "api" });
    await page.waitForTimeout(600);
    await shot(page, "17-night-structures");
    await api(
      page,
      `(() => { for (const s of api.defenseStructureStates()) api.damageDefenseStructure(s.uid, 12); })()`,
    ).catch(() => undefined);
    await page.waitForTimeout(300);
    await shot(page, "18-night-structures-damaged-hp-bars");
  });

  test("Yard 1: locked upgrade and the Town plate", async ({ page }) => {
    test.setTimeout(120_000);
    await gotoE2E(page);
    await api(page, "api.setSave(arg)", {
      night: 3,
      gold: 300,
      buildings: { yard: 0 },
    });
    await shot(page, "19a-town-yard-plot-unbuilt");
    await tapGameButton(page, YARD); // the plot builds on tap
    await expect
      .poll(() =>
        api<number | undefined>(page, "api.getSave()?.buildings.yard"),
      )
      .toBe(1);
    await shot(page, "19b-town-yard-built");
    await openFortify(page, 1);
    await api(page, "api.fortifyArm(arg)", "palisade");
    await api(page, "api.fortifyTapTile(arg[0], arg[1])", [3, 6]);
    expect(
      await api<number | undefined>(
        page,
        "api.getSave()?.defense.structures.length",
      ),
      "palisade at 3,6 must land",
    ).toBe(1);
    await api(page, "api.fortifyArm(arg)", null);
    await api(page, "api.fortifyTapTile(arg[0], arg[1])", [3, 6]);
    await tapGameButton(page, "upgrade");
    await shot(page, "20-fortify-yard1-upgrade-locked");
  });
});
