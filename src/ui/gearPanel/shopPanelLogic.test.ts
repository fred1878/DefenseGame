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
      // Nothing paid yet, and the whole path to the cap still to come.
      ledger: {
        spent: 0,
        toMax: panelBuildings.trader.costByLevel.reduce((a, b) => a + b, 0),
        levelsLeft: panelBuildings.trader.maxLevel,
      },
      roast: `${panelBuildings.trader.costByLevel[0]}g and I'll put the better stock out. Maybe.`,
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

  it("prices the whole path and reports a level just bought", () => {
    const short = shopUpgradeView(
      shopPanelCtx("blacksmith", true),
      panelSave(1, 0),
    )!;
    // A purse that cannot reach the price gets the shopkeeper's answer to it.
    expect(short.roast).toBe(
      `Short ${panelBuildings.blacksmith.costByLevel[0]}g. The forge doesn't run a tab.`,
    );
    expect(short.ledger).toEqual({
      spent: 0,
      toMax: panelBuildings.blacksmith.costByLevel.reduce((a, b) => a + b, 0),
      levelsLeft: panelBuildings.blacksmith.maxLevel,
    });

    const s = panelSave(2, 5000);
    s.buildings.blacksmith = 1;
    const bought = shopUpgradeView(shopPanelCtx("blacksmith", true), s, {
      bought: 1,
    })!;
    expect(bought.bought).toMatchObject({
      level: 1,
      gold: panelBuildings.blacksmith.costByLevel[0],
      roast: "Level 1. Try not to break the good one.",
    });
    // What that level changed: the level before against the one paid for.
    expect(bought.bought!.rows).toEqual([
      { label: "Buy prices", now: "list price", next: "10% off" },
      { label: "Masterwork stock", now: "none", next: "1 a day" },
      { label: "Rarest masterwork", now: "Magic", next: "Rare" },
    ]);
    // The ledger now counts what was just paid.
    expect(bought.ledger.spent).toBe(panelBuildings.blacksmith.costByLevel[0]);
  });

  it("gives the trader his own line for a short purse, the cap and a buy", () => {
    const costs = panelBuildings.trader.costByLevel;
    expect(
      shopUpgradeView(shopPanelCtx("trader", true), panelSave(1, 0))!.roast,
    ).toBe(`Short ${costs[0]}g. I don't extend credit to heroes.`);

    const capped = panelSave(1, 0);
    capped.buildings.trader = panelBuildings.trader.maxLevel;
    expect(shopUpgradeView(shopPanelCtx("trader", true), capped)!.roast).toBe(
      "Nothing better out the back. Go home, hero.",
    );

    const boughtSave = panelSave(2, 5000);
    boughtSave.buildings.trader = 1;
    const bought = shopUpgradeView(shopPanelCtx("trader", true), boughtSave, {
      bought: 1,
    })!;
    // The bought line is its own field; the sheet's roast still prices the level
    // that comes after it.
    expect(bought.roast).toBe(
      `${costs[1]}g and I'll put the better stock out. Maybe.`,
    );
    expect(bought.bought!.roast).toBe("Level 1. Now buy something.");
  });

  it("has no sheet without a shop or upgrade levels", () => {
    expect(shopUpgradeView(inventoryPanelCtx, panelSave())).toBeNull();
    // Shop rules without buildings costs: nothing is for sale.
    expect(shopUpgradeView(shopPanelCtx("trader"), panelSave())).toBeNull();
  });
});
