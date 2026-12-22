import { requireArray, requireRecord, requireString } from "./configValidation";
import type { DaySegment } from "../save/saveTypes";
import { normalizeRows, normalizeSegmentList } from "./normalizeDaytimeRows";

export const DAY_SHOPS_FILE_BOOT_KEYS = ["shops"] as const;
export const DAY_SHOP_ROW_BOOT_KEYS = [
  "id",
  "unlock",
  "segments",
  "stock",
] as const;

export type DayShopDef = {
  id: string;
  unlock: string;
  segments: DaySegment[];
  stock: unknown[];
};

export type DayShopsConfig = {
  shops: DayShopDef[];
};

function normalizeShop(row: Record<string, unknown>, path: string): DayShopDef {
  return {
    id: requireString(row.id, `${path}.id`),
    unlock: requireString(row.unlock, `${path}.unlock`),
    segments: normalizeSegmentList(row.segments, `${path}.segments`),
    stock: requireArray(row.stock, `${path}.stock`),
  };
}

/** Validate `public/data/day_shops.json`. */
export function normalizeDayShops(raw: unknown): DayShopsConfig {
  const root = requireRecord(raw, "day_shops");
  return {
    shops: normalizeRows(root.shops, "day_shops.shops", normalizeShop),
  };
}
