import { describe, expect, it } from "vitest";
import {
  inventoryPanelCtx,
  panelBuildings,
  panelSave,
  panelShopCtx,
  shopPanelCtx,
} from "../../test/gearPanelFixture";
import {
  shopPerksLine,
  shopUpgradeInfo,
  shopUpgradeView,
} from "./shopPanelLogic";

describe("shopPanelLogic", () => {
  it("describes shop levels, costs and perks", () => {
    const s = panelSave(3, 50);
    expect(shopUpgradeInfo(inventoryPanelCtx, s)).toBeNull();
    // No buildings data: no upgrades offered.
    expect(shopUpgradeInfo(shopPanelCtx("trader"), s)).toMatchObject({
      level: 0,
      maxLevel: 0,
      nextCost: null,
      next: "",
    });
    const traderMax = panelBuildings.trader.maxLevel;
    const up = shopPanelCtx("trader", true);
    const info = shopUpgradeInfo(up, s)!;
    expect(info).toMatchObject({
      level: 0,
      maxLevel: traderMax,
      nextCost: panelBuildings.trader.costByLevel[0],
    });
    expect(info.rerollCost).toBe(0);
    expect(info.current).toMatch(/^\d+ items · ilvl night\+0–\d · \d+% prices/);
    expect(info.next).toMatch(/items.*reroll \d+g · \d+ requests$/);
    s.buildings.trader = traderMax;
    expect(shopUpgradeInfo(up, s)).toMatchObject({ nextCost: null, next: "" });
    expect(shopPerksLine(panelShopCtx, "blacksmith", 0)).toBe("list prices");
    expect(shopPerksLine(panelShopCtx, "blacksmith", 1)).toBe(
      "90% prices · 1 masterwork (magic 80/rare 20, ilvl night+0)",
    );
    expect(shopPerksLine(panelShopCtx, "blacksmith", 2)).toBe(
      "85% prices · 2 masterworks (magic 60/rare 40, ilvl night+1) · unlocks 1 night early",
    );
    expect(shopPerksLine(panelShopCtx, "blacksmith", 3)).toBe(
      "80% prices · 3 masterworks (magic 40/rare 45/epic 15, ilvl night+2) · unlocks 2 nights early",
    );
    expect(
      shopUpgradeInfo(shopPanelCtx("blacksmith", true), panelSave(1))!
        .rerollCost,
    ).toBe(0);
  });

  it("lists only the benefits the next level changes", () => {
    const trader = shopUpgradeView(shopPanelCtx("trader", true), panelSave(3))!;
    expect(trader).toEqual({
      title: "Test Market",
      level: 0,
      maxLevel: 3,
      cost: panelBuildings.trader.costByLevel[0],
      maxed: false,
      affordable: true,
      // The fixture's first level only adds a stall item and a reroll price.
      rows: [
        { label: "Stock on the stall", now: "2 items", next: "3 items" },
        { label: "Reroll price", now: "not offered", next: "20g" },
      ],
    });
    // The smith's first level changes prices, stock and the rarest stock roll.
    expect(
      shopUpgradeView(shopPanelCtx("blacksmith", true), panelSave(1))!.rows,
    ).toEqual([
      { label: "Buy prices", now: "list price", next: "10% off" },
      { label: "Masterwork stock", now: "none", next: "1 a day" },
      { label: "Rarest masterwork", now: "Magic", next: "Rare" },
    ]);
  });

  it("reads the top level as fully upgraded", () => {
    const s = panelSave(1);
    s.buildings.blacksmith = panelBuildings.blacksmith.maxLevel;
    const atMax = shopUpgradeView(shopPanelCtx("blacksmith", true), s)!;
    expect(atMax).toMatchObject({
      level: 3,
      maxLevel: 3,
      cost: null,
      maxed: true,
      affordable: false,
    });
    // Every benefit in force, with no next column to compare against.
    expect(atMax.rows).toEqual([
      { label: "Buy prices", now: "20% off", next: "" },
      { label: "Masterwork stock", now: "3 a day", next: "" },
      { label: "Masterwork item level", now: "+2", next: "" },
      { label: "Catalogue opens", now: "2 nights early", next: "" },
      { label: "Rarest masterwork", now: "Epic", next: "" },
    ]);
    const trader = panelSave(1);
    trader.buildings.trader = panelBuildings.trader.maxLevel;
    expect(shopUpgradeView(shopPanelCtx("trader", true), trader)!.rows).toEqual(
      [
        { label: "Stock on the stall", now: "5 items", next: "" },
        { label: "Price markup", now: "+5% of value", next: "" },
        { label: "Stock item level", now: "+3", next: "" },
        { label: "Buy requests", now: "4 requests a night", next: "" },
        { label: "Reroll price", now: "10g", next: "" },
      ],
    );
  });

  it("has no sheet without a shop or upgrade levels", () => {
    expect(shopUpgradeView(inventoryPanelCtx, panelSave())).toBeNull();
    // Shop rules without buildings costs: nothing is for sale.
    expect(shopUpgradeView(shopPanelCtx("trader"), panelSave())).toBeNull();
  });
});
