import { describe, expect, it, vi } from "vitest";
import { GAME } from "../../config";
import { asScene, fakeScene } from "../../test/fakeScene";
import { shopSkin } from "../theme/shopTheme";
import type { ShopUpgradeView } from "./shopPanelLogic";
import { createShopUpgradeSheet } from "./shopUpgradeSheet";

const VIEW: ShopUpgradeView = {
  title: "Test Market",
  level: 0,
  maxLevel: 3,
  cost: 120,
  maxed: false,
  affordable: true,
  rows: [{ label: "Stock on the stall", now: "2 items", next: "3 items" }],
  roast: "120g and I'll put the better stock out. Maybe.",
};

/** The panel the sheet covers: a root with one live hit area under it. */
function coveredPanel() {
  const zone = { input: { enabled: true }, list: [] as unknown[] };
  return { zone, root: { input: { enabled: true }, list: [zone] } };
}

function setup() {
  const scene = fakeScene();
  const panel = coveredPanel();
  const sheet = createShopUpgradeSheet(
    asScene(scene),
    shopSkin("trader"),
    { confirm: () => {}, close: () => {} },
    panel.root as never,
  );
  return { sheet, panel };
}

describe("shop upgrade sheet", () => {
  it("holds the panel's hit areas while the sheet is up", () => {
    // The dim still shows the panel, so it stays drawn; its belt and cards must
    // not stay hit candidates behind the sheet (the touch-debug overlay used to
    // outline them).
    const { sheet, panel } = setup();
    sheet.open(VIEW);
    expect(panel.zone.input.enabled).toBe(false);
    sheet.close();
    expect(panel.zone.input.enabled).toBe(true);
    sheet.destroy();
  });

  it("keeps the hold through a repaint and releases it once", () => {
    // Confirming a level reopens the sheet on what it bought. If the second
    // open held the already-held zones, the close would restore nothing.
    const { sheet, panel } = setup();
    sheet.open(VIEW);
    sheet.open({ ...VIEW, level: 1 });
    expect(panel.zone.input.enabled).toBe(false);
    sheet.close();
    expect(panel.zone.input.enabled).toBe(true);
    sheet.destroy();
  });

  it("closes on a tap around the face, but not on the face", () => {
    const scene = fakeScene();
    const panel = coveredPanel();
    const close = vi.fn();
    const sheet = createShopUpgradeSheet(
      asScene(scene),
      shopSkin("trader"),
      { confirm: () => {}, close },
      panel.root as never,
    );
    sheet.open(VIEW);
    // The dim and the backdrop tap share the full-screen rect; the tap is newer.
    const backdrop = scene
      .made("rectangle")
      .filter((r) => r.width === GAME.width && r.height === GAME.height)
      .at(-1)!;
    const event = { stopPropagation: vi.fn() };
    // On the sheet face: the backdrop ignores the tap.
    backdrop.emit("pointerup", { x: 270, y: 500 }, 0, 0, event);
    expect(close).not.toHaveBeenCalled();
    expect(event.stopPropagation).not.toHaveBeenCalled();
    // Above the sheet: the backdrop closes it.
    backdrop.emit("pointerup", { x: 270, y: 50 }, 0, 0, event);
    expect(close).toHaveBeenCalledTimes(1);
    expect(event.stopPropagation).toHaveBeenCalledTimes(1);
    sheet.destroy();
  });

  it("releases the panel's hit areas when destroyed with the sheet up", () => {
    // A shop closing or a scene change tears the sheet down while it is open:
    // the held zones must come back instead of staying unclickable.
    const { sheet, panel } = setup();
    sheet.open(VIEW);
    expect(panel.zone.input.enabled).toBe(false);
    sheet.destroy();
    expect(panel.zone.input.enabled).toBe(true);
  });
});
