import { describe, expect, it } from "vitest";
import type { DayShopsConfig } from "../core/data/normalizeDayShops";
import { createNewSave } from "../core/save/GameState";
import type { SaveGame } from "../core/save/saveTypes";
import { applyDayRewards } from "./dayRewards";
import { isDayShopUnlocked, listUnlockedDayShops } from "./dayShopRules";

const SHOPS: DayShopsConfig = {
  shops: [
    {
      id: "shop-itinerant",
      unlock: "quest_courier_lost",
      segments: ["morning"],
      stock: [],
    },
  ],
};

describe("dayShopRules", () => {
  it("unlocks via reward id and completed quest unlock key", () => {
    const shop = SHOPS.shops[0]!;
    const locked = createNewSave();
    expect(isDayShopUnlocked(locked, shop)).toBe(false);

    const rewarded = applyDayRewards(locked, [
      { kind: "unlockShop", shopId: "shop-itinerant" },
    ]);
    expect(isDayShopUnlocked(rewarded, shop)).toBe(true);
    expect(listUnlockedDayShops(rewarded, SHOPS).map((s) => s.id)).toEqual([
      "shop-itinerant",
    ]);

    const viaQuest: SaveGame = {
      ...createNewSave(),
      quests: {
        progress: {
          quest_courier_lost: { status: "completed", stepIndex: 2 },
        },
      },
    };
    expect(isDayShopUnlocked(viaQuest, shop)).toBe(true);

    const viaFlag = {
      ...createNewSave(),
      flags: ["shop_twilight_unlock"],
    };
    const flagShop = {
      ...shop,
      id: "shop-twilight",
      unlock: "shop_twilight_unlock",
    };
    expect(isDayShopUnlocked(viaFlag, flagShop)).toBe(true);
  });
});
