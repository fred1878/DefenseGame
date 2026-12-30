import { describe, expect, it } from "vitest";
import type { FakeGameObject } from "../../test/fakeScene";
import { owned, panelSave, shopPanelCtx } from "../../test/gearPanelFixture";
import { openPanel } from "../../test/panelHarness";
import { SHOP_SORT_TAP_LEFT } from "./shopFilterChips";
import { ShopPanel } from "./ShopPanel";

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
    expect(last.right).toBeLessThan(SHOP_SORT_TAP_LEFT);
    const sort = tapExtents(h.scene, "shop-sort", targets);
    expect(sort.left).toBe(SHOP_SORT_TAP_LEFT);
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

  it("keeps a paged interior stock count left of the pager", () => {
    const h = openPanel(
      panelSave(3, 5000),
      (scene, get, change, dismiss) =>
        new ShopPanel(scene, get, change, dismiss, {
          ...shopPanelCtx("trader", true),
          shopBandTop: 500,
        }),
      ["ui_icons_24", "ui_icons_48", "ui_atk_circle"],
    );
    const count = h.scene
      .made("text")
      .find((t) => String(t.last("setText")?.[0] ?? t.args[2]).includes("/"));
    expect(count).toBeDefined();
    expect(count!.x).toBeLessThanOrEqual(368);
    h.panel.destroy();
  });

  it("keeps a paged full-screen interior stock count left of the pager", () => {
    const items = Array.from({ length: 14 }, (_, i) =>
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
    const count = h.scene
      .made("text")
      .find((t) =>
        /\d+\/\d+/.test(String(t.last("setText")?.[0] ?? t.args[2] ?? "")),
      );
    expect(count).toBeDefined();
    expect(count!.x).toBe(408);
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
