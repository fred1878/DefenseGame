import { describe, expect, it } from "vitest";
import {
  inventoryPanelCtx,
  panelBuildings,
  panelSave,
  panelShopCtx,
  shopPanelCtx,
} from "../../test/gearPanelFixture";
import { shopPerksLine, shopUpgradeInfo } from "./shopPanelLogic";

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
});
