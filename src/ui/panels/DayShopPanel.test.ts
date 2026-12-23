import { afterEach, describe, expect, it } from "vitest";
import type { DayShopDef } from "../../core/data/normalizeDayShops";
import type { SaveGame } from "../../core/save/saveTypes";
import { createBaseItem } from "../../gear/itemGen";
import type { SaveDayShopSession, ShopOffer } from "../../gear/shops";
import { createNewSave } from "../../core/save/GameState";
import {
  panelCatalog,
  panelConsumables,
  panelLoot,
  panelSave,
} from "../../test/gearPanelFixture";
import { restoreFontLoading, stubFontLoading } from "../../test/fontLoading";
import { openPanel } from "../../test/panelHarness";
import { DayShopPanel } from "./DayShopPanel";

const SHOP: DayShopDef = {
  id: "shop-test",
  title: "Test Stall",
  unlock: "test",
  segments: ["morning"],
  priceMulPct: 100,
  stock: [],
};

const ctx = {
  catalog: panelCatalog,
  consumables: panelConsumables,
  loot: panelLoot,
};

const ringOffer: ShopOffer = {
  kind: "item",
  item: createBaseItem(panelCatalog, "copper_ring", 1),
  qty: 2,
};
const potionOffer: ShopOffer = {
  kind: "consumable",
  id: "minor_healing_potion",
  qty: 1,
};
const ghostItem: ShopOffer = {
  kind: "item",
  item: { ...createBaseItem(panelCatalog, "copper_ring", 1), baseId: "ghost" },
  qty: 1,
};
const ghostConsumable: ShopOffer = {
  kind: "consumable",
  id: "ghost",
  qty: 1,
};

function session(stock: ShopOffer[]): SaveDayShopSession {
  return { shopId: SHOP.id, segment: "morning", stock };
}

function open(
  save: SaveGame = panelSave(1, 1000),
  stock: ShopOffer[] = [ringOffer, potionOffer, ghostItem, ghostConsumable],
) {
  const start: SaveGame = {
    ...save,
    shops: { ...save.shops, segmentShops: [session(stock)] },
  };
  return openPanel(start, (scene, getSave, onSaveChange, onDismiss) => {
    return new DayShopPanel(scene, {
      getSave,
      onSaveChange,
      onDismiss,
      shop: SHOP,
      ctx,
    });
  });
}

afterEach(async () => {
  await restoreFontLoading();
});

describe("DayShopPanel", () => {
  it("lists today's stock, disables unavailable rows and hides empty cells", async () => {
    const fonts = stubFontLoading();
    const h = open();
    expect(h.ids()).toEqual(
      expect.arrayContaining([
        "day-shop-panel",
        "day-shop-close",
        "day-shop-close-button",
        "day-shop-buy-0",
        "day-shop-buy-1",
      ]),
    );
    expect(h.ids()).not.toContain("day-shop-buy-2");
    expect(h.ids()).not.toContain("day-shop-buy-3");
    const texts = h.texts();
    expect(texts).toContain("1000g");
    expect(texts).toContain("Copper Ring");
    expect(texts).toContain("40g · Qty 2");
    expect(texts).toContain("Minor Healing Potion");
    expect(texts).toContain("15g · Qty 1");
    expect(texts).toContain("Qty 1 · unavailable");
    await fonts.settle();
  });

  it("buys items and consumables, shows the result and refreshes stock", async () => {
    const fonts = stubFontLoading();
    const h = open();
    h.tap("day-shop-buy-0");
    expect(h.onChange).toHaveBeenCalledTimes(1);
    expect(h.save().gold).toBe(960);
    expect(h.save().gear.items).toHaveLength(1);
    expect(h.texts()).toContain("Bought Copper Ring for 40g");
    expect(h.texts()).toContain("40g · Qty 1");

    h.tap("day-shop-buy-0");
    expect(h.save().gold).toBe(920);
    expect(h.save().gear.items).toHaveLength(2);
    // The two stock rows shifted up: the potion is now the first live row.
    expect(h.ids()).not.toContain("day-shop-buy-1");
    h.tap("day-shop-buy-0");
    expect(h.save().gold).toBe(905);
    expect(h.save().consumables.minor_healing_potion).toBe(1);
    expect(h.texts()).toContain("Bought Minor Healing Potion for 15g");
    await fonts.settle();
  });

  it("reports a refused purchase without changing the save", async () => {
    const fonts = stubFontLoading();
    const h = open(panelSave(1, 0));
    h.tap("day-shop-buy-0");
    expect(h.onChange).not.toHaveBeenCalled();
    expect(h.texts()).toContain("Need 40g (have 0g)");
    await fonts.settle();
  });

  it("ends the session on close and dismisses the overlay", async () => {
    const fonts = stubFontLoading();
    const h = open();
    const panel = h.panel as DayShopPanel;
    h.tap("day-shop-close-button");
    expect(h.onChange).toHaveBeenCalledTimes(1);
    expect(h.save().shops.segmentShops).toBeUndefined();
    expect(h.onDismiss).toHaveBeenCalledTimes(1);
    panel.destroy();
    expect(h.onDismiss).toHaveBeenCalledTimes(1);

    const header = open();
    header.tap("day-shop-close");
    expect(header.save().shops.segmentShops).toBeUndefined();
    expect(header.onDismiss).toHaveBeenCalledTimes(1);
    // A second close on an already torn-down panel is a no-op.
    (panel as unknown as { close(): void }).close();
    expect(header.onDismiss).toHaveBeenCalledTimes(1);
    await fonts.settle();
  });

  it("shows unlimited stock as infinity", async () => {
    const fonts = stubFontLoading();
    const h = open(panelSave(1, 1000), [
      ringOffer,
      potionOffer,
      ghostItem,
      ghostConsumable,
      { ...ringOffer, qty: null },
    ]);
    expect(h.ids()).toContain("day-shop-buy-4");
    expect(h.texts()).toContain("40g · Qty ∞");
    await fonts.settle();
  });

  it("destroys cleanly when the root is already inactive", async () => {
    const fonts = stubFontLoading();
    const h = open();
    const panel = h.panel as unknown as { root: { active: boolean } };
    panel.root.active = false;
    h.panel.destroy();
    expect(h.onDismiss).toHaveBeenCalledTimes(1);
    await fonts.settle();
  });

  it("closes without a save change when the session is already gone", async () => {
    const fonts = stubFontLoading();
    const start = createNewSave();
    start.gold = 100;
    const h = openPanel(start, (scene, getSave, onSaveChange, onDismiss) => {
      return new DayShopPanel(scene, {
        getSave,
        onSaveChange,
        onDismiss,
        shop: SHOP,
        ctx,
      });
    });
    h.tap("day-shop-close-button");
    expect(h.onChange).not.toHaveBeenCalled();
    expect(h.onDismiss).toHaveBeenCalledTimes(1);
    await fonts.settle();
  });
});
