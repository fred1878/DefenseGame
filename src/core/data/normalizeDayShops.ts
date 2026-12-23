import {
  requireArray,
  requireOneOf,
  requireRecord,
  requireString,
} from "./configValidation";
import type { DaySegment } from "../save/saveTypes";
import {
  normalizeRows,
  normalizeSegmentList,
  optionalPositive,
  optionalPositiveInt,
  optionalString,
} from "./normalizeDaytimeRows";

export const DAY_SHOPS_FILE_BOOT_KEYS = ["shops"] as const;
export const DAY_SHOP_ROW_BOOT_KEYS = [
  "id",
  "unlock",
  "title",
  "priceMulPct",
  "segments",
  "stock",
] as const;
export const DAY_SHOP_STOCK_ROW_BOOT_KEYS = [
  "kind",
  "baseId",
  "id",
  "qty",
] as const;

export type DayShopStockLine =
  | { kind: "item"; baseId: string; qty: number }
  | { kind: "consumable"; id: string; qty: number };

export type DayShopDef = {
  id: string;
  title: string;
  unlock: string;
  priceMulPct: number;
  segments: DaySegment[];
  stock: DayShopStockLine[];
};

export type DayShopsConfig = {
  shops: DayShopDef[];
};

export const DAY_SHOP_STOCK_KINDS = ["item", "consumable"] as const;

function normalizeStockLine(raw: unknown, path: string): DayShopStockLine {
  const row = requireRecord(raw, path);
  const kind = requireOneOf(row.kind, DAY_SHOP_STOCK_KINDS, `${path}.kind`);
  const qty = optionalPositiveInt(row.qty, `${path}.qty`) ?? 1;
  if (kind === "item") {
    return {
      kind,
      baseId: requireString(row.baseId, `${path}.baseId`),
      qty,
    };
  }
  return {
    kind,
    id: requireString(row.id, `${path}.id`),
    qty,
  };
}

function normalizeStock(value: unknown, path: string): DayShopStockLine[] {
  return requireArray(value, path).map((entry, index) =>
    normalizeStockLine(entry, `${path}[${index}]`),
  );
}

function normalizeShop(row: Record<string, unknown>, path: string): DayShopDef {
  const id = requireString(row.id, `${path}.id`);
  return {
    id,
    title: optionalString(row.title, `${path}.title`) ?? id,
    unlock: requireString(row.unlock, `${path}.unlock`),
    priceMulPct:
      optionalPositive(row.priceMulPct, `${path}.priceMulPct`) ?? 100,
    segments: normalizeSegmentList(row.segments, `${path}.segments`),
    stock: normalizeStock(row.stock, `${path}.stock`),
  };
}

/** Validate `public/data/day_shops.json`. */
export function normalizeDayShops(raw: unknown): DayShopsConfig {
  const root = requireRecord(raw, "day_shops");
  return {
    shops: normalizeRows(root.shops, "day_shops.shops", normalizeShop),
  };
}
