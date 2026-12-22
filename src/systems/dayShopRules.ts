import type {
  DayShopDef,
  DayShopsConfig,
} from "../core/data/normalizeDayShops";
import type { SaveGame } from "../core/save/saveTypes";

function unlockedIds(save: SaveGame): readonly string[] {
  return save.shops.unlockedShopIds ?? [];
}

/** True when a day vendor reward or quest completion unlocked this shop id. */
export function isDayShopUnlocked(save: SaveGame, shop: DayShopDef): boolean {
  if (unlockedIds(save).includes(shop.id)) return true;
  const progress = save.quests?.progress?.[shop.unlock];
  if (progress?.status === "completed") return true;
  if (save.flags.includes(shop.unlock)) return true;
  return false;
}

/** Shipment list of day shops the save may open today. */
export function listUnlockedDayShops(
  save: SaveGame,
  cfg: DayShopsConfig,
): DayShopDef[] {
  return cfg.shops.filter((shop) => isDayShopUnlocked(save, shop));
}
