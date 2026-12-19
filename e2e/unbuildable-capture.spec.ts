import { expect, type Page, test } from "@playwright/test";
import { writeProofArtifact } from "./helpers/artifacts";
import { gotoE2E } from "./helpers/game";
import { tapGameButton } from "./helpers/touch";

/**
 * Manual capture of Fortify's unbuildable-tile overlay at a desktop size
 * (`E2E_ARTIFACT_DIR=... npx playwright test e2e/unbuildable-capture.spec.ts`).
 */
const YARD = "town-building-town_special_gravewright_yard";
const PREFIX = process.env.CAPTURE_PREFIX ?? "after";

const api = <T>(page: Page, body: string, arg?: unknown) =>
  page.evaluate(
    ({ b, a }) => {
      const e2e = window.__DEFENSEGAME_E2E__?.api;
      return new Function("api", "arg", `return (${b})`)(e2e, a) as T;
    },
    { b: body, a: arg },
  );

async function shot(page: Page, name: string): Promise<void> {
  await page.waitForTimeout(300);
  writeProofArtifact(
    `${PREFIX}-${name}.png`,
    await page.screenshot({ type: "png" }),
  );
}

test.describe("@manual unbuildable tiles capture", () => {
  test.skip(
    !process.env.E2E_ARTIFACT_DIR,
    "manual capture: set E2E_ARTIFACT_DIR",
  );
  test.use({ viewport: { width: 1280, height: 800 }, hasTouch: false });

  test("Fortify: idle, armed, hover valid and invalid", async ({ page }) => {
    test.setTimeout(120_000);
    await gotoE2E(page, { mapId: "night-field" });
    await api(page, "api.setSave(arg)", {
      night: 4,
      gold: 300,
      buildings: { yard: 1 },
    });
    await tapGameButton(page, YARD);
    await expect
      .poll(() =>
        api<number | undefined>(page, "api.fortifyState()?.yardLevel"),
      )
      .toBe(1);
    await shot(page, "01-fortify-idle");
    await api(page, "api.fortifyArm(arg)", "palisade");
    await shot(page, "02-armed-palisade");
    // A rock's halo tile (rock at 4,8 reserves 3-5 x 7-9).
    const hover = (x: number, y: number) =>
      api(page, "api.fortifyHoverTile?.(arg[0], arg[1])", [x, y]);
    await hover(1, 6);
    await shot(page, "03-hover-valid");
    await hover(5, 7);
    await shot(page, "04-hover-rock");
    await hover(4, 11);
    await shot(page, "05-hover-hero-clearing");
    // The tap on the rock's halo is refused: it must not add a structure.
    const count = () =>
      api<number | undefined>(page, "api.getSave()?.defense.structures.length");
    const before = await count();
    await api(page, "api.fortifyTapTile(arg[0], arg[1])", [5, 7]);
    expect(await count()).toBe(before);
    await shot(page, "06-tap-rock-refused");
  });
});
