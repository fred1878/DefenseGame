import { describe, expect, it } from "vitest";
import { SHOP_SKINS, skinInk } from "./shopTheme";

describe("skinInk", () => {
  it("paints magic and epic as jewel on oak and keeps the catalog colour on steel", () => {
    expect(skinInk(SHOP_SKINS.trader, "#93c5fd")).toBe("#3b82f6");
    expect(skinInk(SHOP_SKINS.trader, "#C084FC")).toBe("#6b21a8");
    expect(skinInk(SHOP_SKINS.blacksmith, "#93c5fd")).toBe("#93c5fd");
    expect(skinInk(SHOP_SKINS.blacksmith, "#c084fc")).toBe("#c084fc");
    // Rare, common and legendary stay the catalog colour on both sheets.
    expect(skinInk(SHOP_SKINS.trader, "#facc15")).toBe("#facc15");
    expect(skinInk(SHOP_SKINS.blacksmith, "#fb923c")).toBe("#fb923c");
  });

  it("still maps a shared palette role on either material", () => {
    expect(skinInk(SHOP_SKINS.trader, "#F4EDE1")).toBe(SHOP_SKINS.trader.ink);
    expect(skinInk(SHOP_SKINS.blacksmith, "#4ade80")).toBe(
      SHOP_SKINS.blacksmith.good,
    );
  });
});
