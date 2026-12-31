import { createCanvas, GlobalFonts } from "@napi-rs/canvas";
import { describe, expect, it } from "vitest";
import type { FakeGameObject } from "../../test/fakeScene";
import { owned, panelSave, shopPanelCtx } from "../../test/gearPanelFixture";
import { openPanel } from "../../test/panelHarness";
import {
  SHOP_CHIP_ROW_MID,
  SHOP_PAGER_TAP_LEFT,
  SHOP_SORT_TAP_LEFT,
} from "./shopFilterChips";
import { ShopPanel } from "./ShopPanel";

const CHIP_FONT = "Pixelify Sans Chip";
GlobalFonts.registerFromPath(
  "public/fonts/pixelify-sans/PixelifySans-Variable.ttf",
  CHIP_FONT,
);

/** Bold 13px chip caps, measured on the face the shop draws. */
function chipRowRight(labels: readonly string[]): number {
  const ctx = createCanvas(8, 8).getContext("2d");
  ctx.font = `700 13px "${CHIP_FONT}"`;
  let x = 16;
  for (const label of labels) {
    x += ctx.measureText(label).width + 10 + 4;
  }
  return x - 4;
}

function tapExtents(
  scene: { made: (kind: string) => FakeGameObject[] },
  id: string,
  targets: Record<string, { x: number; y: number }>,
): { left: number; right: number } {
  const at = targets[id];
  if (!at) throw new Error(`missing tap target ${id}`);
  const zone = scene
    .made("rectangle")
    .filter(
      (z) =>
        z.x === at.x &&
        z.y === at.y &&
        (z.input as { enabled?: boolean } | undefined)?.enabled !== false,
    )
    .at(-1);
  if (!zone) throw new Error(`no zone for ${id}`);
  const w = zone.width;
  if (typeof w !== "number") throw new Error(`bad zone width for ${id}`);
  const hw = w / 2;
  return { left: at.x - hw, right: at.x + hw };
}

function openShop(id: "blacksmith" | "trader") {
  return openPanel(
    panelSave(1, 5000),
    (scene, get, change, dismiss) =>
      new ShopPanel(scene, get, change, dismiss, shopPanelCtx(id, true)),
    ["ui_icons_24", "ui_icons_48", "ui_atk_circle"],
  );
}

describe("shopPanelLayout", () => {
  it("keeps the full chip row left of the sort control on the trader", () => {
    const h = openShop("trader");
    const targets = h.panel.e2eTapTargets();
    const last = tapExtents(h.scene, "shop-chip-consumables", targets);
    expect(last.right).toBeGreaterThan(300);
    expect(last.right).toBeLessThan(SHOP_PAGER_TAP_LEFT);
    expect(last.right).toBeLessThan(SHOP_SORT_TAP_LEFT);
    expect(
      chipRowRight(["ALL", "WEAPONS", "ARMOUR", "JEWELLERY", "CONSUMABLES"]),
    ).toBeLessThan(SHOP_PAGER_TAP_LEFT);
    const sort = tapExtents(h.scene, "shop-sort", targets);
    expect(sort.left).toBe(SHOP_SORT_TAP_LEFT);
    expect(targets["shop-sort"]?.y).toBe(SHOP_CHIP_ROW_MID);
    h.panel.destroy();
  });

  it("keeps macrotabs from overlapping on the three-tab trader belt", () => {
    const h = openShop("trader");
    const targets = h.panel.e2eTapTargets();
    const buy = tapExtents(h.scene, "shop-tab-buy", targets);
    const sell = tapExtents(h.scene, "shop-tab-sell", targets);
    const wants = tapExtents(h.scene, "shop-tab-wants", targets);
    expect(buy.right).toBeLessThanOrEqual(sell.left);
    expect(sell.right).toBeLessThanOrEqual(wants.left);
    expect(wants.right).toBeLessThanOrEqual(528);
  });

  it("pages a squeezed interior without a stock count or page fraction", () => {
    const h = openPanel(
      panelSave(3, 5000),
      (scene, get, change, dismiss) =>
        new ShopPanel(scene, get, change, dismiss, {
          ...shopPanelCtx("trader", true),
          shopBandTop: 500,
        }),
      ["ui_icons_24", "ui_icons_48", "ui_atk_circle"],
    );
    expect(h.texts().join("\n")).not.toMatch(/TODAY'S STOCK/);
    expect(h.texts().join("\n")).not.toMatch(/\b\d+\/\d+\b/);
    h.panel.destroy();
  });

  it("pages a full-screen interior without a stock count or page fraction", () => {
    const items = Array.from({ length: 20 }, (_, i) =>
      owned(i + 1, "leather_cap"),
    );
    const h = openPanel(
      panelSave(1, 5000, items),
      (scene, get, change, dismiss) =>
        new ShopPanel(scene, get, change, dismiss, {
          ...shopPanelCtx("blacksmith", true),
          shopInterior: true,
        }),
      ["ui_icons_24", "ui_icons_48", "ui_atk_circle"],
    );
    h.tap("shop-tab-sell");
    expect(h.panel.e2eTapTargets()["shop-next"]?.y).toBe(SHOP_CHIP_ROW_MID);
    h.tap("shop-next");
    const targets = h.panel.e2eTapTargets();
    expect(targets["shop-prev"]?.y).toBe(SHOP_CHIP_ROW_MID);
    expect(targets["shop-sort"]?.y).toBe(SHOP_CHIP_ROW_MID);
    const last = tapExtents(h.scene, "shop-chip-jewellery", targets);
    const prev = tapExtents(h.scene, "shop-prev", targets);
    const next = tapExtents(h.scene, "shop-next", targets);
    const sort = tapExtents(h.scene, "shop-sort", targets);
    expect(last.right).toBeGreaterThan(200);
    expect(last.right).toBeLessThan(prev.left);
    expect(prev.right).toBeLessThanOrEqual(next.left);
    expect(next.left - prev.right).toBeLessThan(8);
    expect(next.right).toBeLessThanOrEqual(sort.left);
    expect(
      chipRowRight(["ALL", "WEAPONS", "ARMOUR", "JEWELLERY"]),
    ).toBeLessThan(SHOP_PAGER_TAP_LEFT);
    expect(h.texts().join("\n")).not.toMatch(/YOUR BAG/);
    expect(h.texts().join("\n")).not.toMatch(/\b\d+\/\d+\b/);
    h.panel.destroy();
  });

  it("keeps macrotabs from overlapping on the blacksmith belt", () => {
    const h = openShop("blacksmith");
    const targets = h.panel.e2eTapTargets();
    const buy = tapExtents(h.scene, "shop-tab-buy", targets);
    const sell = tapExtents(h.scene, "shop-tab-sell", targets);
    expect(buy.right).toBeLessThanOrEqual(sell.left);
    expect(sell.right).toBeLessThanOrEqual(528);
  });
});
