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

  it("draws tier chips and passes a chip tap to choose", () => {
    const scene = fakeScene();
    const choose = vi.fn();
    const sheet = createShopUpgradeSheet(
      asScene(scene),
      shopSkin("blacksmith"),
      {
        confirm: () => {},
        close: () => {},
        choose,
      },
    );
    const choices = [
      {
        label: "Wall Sentry",
        note: "Active: Twin Sentries · newest: Hamstring Bolts",
        options: [
          {
            defenseId: "wall_sentry",
            level: null,
            label: "Auto (newest)",
            summary: "newest unlocked",
            selected: false,
          },
          {
            defenseId: "wall_sentry",
            level: 1,
            label: "Twin Sentries",
            summary: "5dmg/0.9s",
            selected: true,
          },
          {
            defenseId: "wall_sentry",
            level: 4,
            label: "Hamstring Bolts",
            summary: "8dmg/0.8s slow25%/1s",
            selected: false,
          },
        ],
      },
    ];
    sheet.open({ ...VIEW, maxed: true, cost: null, choices });
    const texts = scene
      .made("text")
      .map(
        (t) =>
          (t.last("setText")?.[0] as string | undefined) ??
          String(t.args[2] ?? ""),
      );
    expect(texts).toContain("PICK TIER");
    expect(texts).toContain("Wall Sentry");
    expect(texts).toContain("Active: Twin Sentries · newest: Hamstring Bolts");
    expect(texts).toContain("Auto (newest)");
    expect(texts).toContain("Twin Sentries");
    expect(texts).toContain("5dmg/0.9s");
    expect(texts).toContain("Hamstring Bolts");
    expect(texts).toContain("8dmg/0.8s slow25%/1s");
    const chips = sheet.taps()?.choices ?? [];
    expect(chips.map((c) => `${c.defenseId}-${c.level}`)).toEqual([
      "wall_sentry-null",
      "wall_sentry-1",
      "wall_sentry-4",
    ]);
    const event = { stopPropagation: vi.fn() };
    chips[2]!.tap.zone.emit("pointerup", undefined, 0, 0, event);
    expect(choose).toHaveBeenCalledWith("wall_sentry", 4);
    expect(event.stopPropagation).toHaveBeenCalledTimes(1);
    chips[0]!.tap.zone.emit("pointerup", undefined, 0, 0, event);
    expect(choose).toHaveBeenCalledWith("wall_sentry", null);
    expect(event.stopPropagation).toHaveBeenCalledTimes(2);
    // The bought report hides the picker and clears its taps.
    sheet.open({
      ...VIEW,
      bought: { level: 2, gold: 120, rows: VIEW.rows, roast: "Bought." },
    });
    expect(sheet.taps()?.choices).toEqual([]);
    sheet.destroy();
  });

  it("ignores a chip tap when no choose hook is given", () => {
    const scene = fakeScene();
    const sheet = createShopUpgradeSheet(asScene(scene), shopSkin("trader"), {
      confirm: () => {},
      close: () => {},
    });
    sheet.open({
      ...VIEW,
      choices: [
        {
          label: "Wall Sentry",
          options: [
            {
              defenseId: "wall_sentry",
              level: 1,
              label: "Twin Sentries",
              summary: "5dmg/0.9s",
              selected: true,
            },
          ],
        },
      ],
    });
    const chip = sheet.taps()!.choices[0]!;
    expect(() => chip.tap.zone.emit("pointerup")).not.toThrow();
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
