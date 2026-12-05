import {
  blacksmithAt,
  shopLevel,
  shopMaxLevel,
  shopTitle,
  traderAt,
  type BlacksmithConfig,
  type ShopContext,
  type ShopId,
  type TraderConfig,
} from "../../gear/shops";
import { hasEnoughGold, type EconomyPolicy } from "../../core/economyPolicy";
import type { SaveGame } from "../../core/save/saveTypes";
import { debugEconomyPolicy } from "../../debug/debugEconomy";
import { RARITY_IDS, type RarityId } from "../../gear/gearTypes";
import type { GearCatalog } from "../../gear/gearTypes";
import type { GearPanelContext } from "./gearPanelLogic";

/** The shop's economy policy override, when debug settings set one. */
export function shopEconomyPolicy(
  ctx: GearPanelContext,
): EconomyPolicy | undefined {
  return ctx.registry ? debugEconomyPolicy(ctx.registry) : undefined;
}

export type ShopUpgradeInfo = {
  level: number;
  maxLevel: number;
  /** Gold for the next level, or null at max level / no buildings data. */
  nextCost: number | null;
  /** Trader reroll price at the current level (0 = no reroll). */
  rerollCost: number;
  /** What the shop offers now. */
  current: string;
  /** What the next level offers ("" at max level). */
  next: string;
};

const priceLabel = (priceMulPct: number) =>
  priceMulPct === 100 ? "list prices" : `${priceMulPct}% prices`;

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function rarityOdds(weights: Partial<Record<string, number>>): string {
  return Object.entries(weights)
    .filter(([, w]) => (w ?? 0) > 0)
    .map(([r, w]) => `${r} ${w}`)
    .join("/");
}

/** One-line summary of a shop's perks at `level`. */
export function shopPerksLine(
  ctx: ShopContext,
  shop: ShopId,
  level: number,
): string {
  if (shop === "trader") {
    const t = traderAt(ctx, level);
    const parts = [
      plural(t.itemCount, "item"),
      `ilvl night+${t.minItemLevelOffset}–${t.maxItemLevelOffset}`,
      priceLabel(t.priceMulPct),
      `odds ${rarityOdds(t.rarityWeights)}`,
    ];
    if (t.rerollCost > 0) parts.push(`reroll ${t.rerollCost}g`);
    if (t.requestCount > 0) parts.push(plural(t.requestCount, "request"));
    return parts.join(" · ");
  }
  const b = blacksmithAt(ctx, level);
  const parts = [priceLabel(b.priceMulPct)];
  if (b.stockCount > 0) {
    parts.push(
      `${plural(b.stockCount, "masterwork")} (${rarityOdds(b.stockRarityWeights)}, ilvl night+${b.stockItemLevelOffset})`,
    );
  }
  if (b.unlockNightsEarly > 0) {
    parts.push(`unlocks ${plural(b.unlockNightsEarly, "night")} early`);
  }
  return parts.join(" · ");
}

/** Shop level, upgrade cost and perk lines for the shop panel. */
export function shopUpgradeInfo(
  ctx: GearPanelContext,
  save: SaveGame,
): ShopUpgradeInfo | null {
  if (!ctx.shop) return null;
  const { id, ctx: shopCtx, buildings } = ctx.shop;
  const level = shopLevel(save, shopCtx, id);
  const def = buildings?.[id];
  const maxLevel = Math.min(shopMaxLevel(shopCtx, id), def?.maxLevel ?? 0);
  const atMax = level >= maxLevel;
  return {
    level,
    maxLevel,
    nextCost: atMax ? null : (def?.costByLevel[level] ?? null),
    rerollCost: id === "trader" ? traderAt(shopCtx, level).rerollCost : 0,
    current: shopPerksLine(shopCtx, id, level),
    next: atMax ? "" : shopPerksLine(shopCtx, id, level + 1),
  };
}

/** One benefit line of the upgrade sheet: its value today and at the next level. */
export type UpgradeRow = { label: string; now: string; next: string };

/**
 * What the upgrade sheet shows: the shop's rank, what the next level costs and
 * whether the purse reaches it, and one row per benefit the level changes. At
 * the top level every benefit is listed with the value it is in force at, and
 * `next` is empty.
 */
export type ShopUpgradeView = {
  title: string;
  level: number;
  maxLevel: number;
  /** Gold for the next level, or null at the cap. */
  cost: number | null;
  maxed: boolean;
  /** The gold in hand covers that cost, under the shop's own policy. */
  affordable: boolean;
  rows: UpgradeRow[];
};

/** A benefit row: its label and how a level's settings read for it. */
type RowSpec<T> = {
  label: string;
  value: (at: T, catalog: GearCatalog) => string;
};

const pctOff = (mul: number) =>
  mul >= 100 ? "list price" : `${100 - mul}% off`;
const markup = (mul: number) =>
  mul <= 100 ? "list price" : `+${mul - 100}% of value`;
const plusLevel = (n: number) => (n > 0 ? `+${n}` : "no bonus");
const nightly = (n: number) => (n > 0 ? `${n} a day` : "none");
const requestsLine = (n: number) =>
  n > 0 ? `${plural(n, "request")} a night` : "none";
const rerollLine = (n: number) => (n > 0 ? `${n}g` : "not offered");
const earlyLine = (n: number) =>
  n > 0 ? `${plural(n, "night")} early` : "on the night";

/** The rarest rarity a stock table can roll, in the game's own rarity labels. */
function rarest(
  weights: Partial<Record<RarityId, number>>,
  catalog: GearCatalog,
): string {
  const held = RARITY_IDS.filter((r) => (weights[r] ?? 0) > 0);
  const top = held[held.length - 1];
  return top ? catalog.rarities[top].label : "—";
}

/**
 * The trader's level rows, in the order the mockup's sheet reads them: what the
 * stall carries and what it charges, then its nightly requests and reroll.
 */
const TRADER_ROWS: readonly RowSpec<TraderConfig>[] = [
  { label: "Stock on the stall", value: (t) => plural(t.itemCount, "item") },
  { label: "Price markup", value: (t) => markup(t.priceMulPct) },
  { label: "Stock item level", value: (t) => plusLevel(t.maxItemLevelOffset) },
  { label: "Buy requests", value: (t) => requestsLine(t.requestCount) },
  { label: "Reroll price", value: (t) => rerollLine(t.rerollCost) },
];

/** The blacksmith's level rows: prices, masterwork stock and catalogue unlocks. */
const SMITH_ROWS: readonly RowSpec<BlacksmithConfig>[] = [
  { label: "Buy prices", value: (b) => pctOff(b.priceMulPct) },
  { label: "Masterwork stock", value: (b) => nightly(b.stockCount) },
  {
    label: "Masterwork item level",
    value: (b) => plusLevel(b.stockItemLevelOffset),
  },
  { label: "Catalogue opens", value: (b) => earlyLine(b.unlockNightsEarly) },
  {
    label: "Rarest masterwork",
    value: (b, catalog) => rarest(b.stockRarityWeights, catalog),
  },
];

/**
 * The upgrade sheet's view: one row per benefit the next level changes, priced
 * from `buildings.json` and read from the shops.json level rows, so the sheet
 * cannot quote a benefit the build does not give. Null when the shop has no
 * levels to buy (or this is not a shop panel).
 */
export function shopUpgradeView(
  ctx: GearPanelContext,
  save: SaveGame,
): ShopUpgradeView | null {
  const info = shopUpgradeInfo(ctx, save);
  if (!info || info.maxLevel <= 0) return null;
  const shop = ctx.shop!;
  const maxed = info.level >= info.maxLevel;
  const rowsFor = <T>(
    now: T,
    next: T,
    specs: readonly RowSpec<T>[],
  ): UpgradeRow[] =>
    specs
      .map((spec) => ({
        label: spec.label,
        now: spec.value(now, ctx.catalog),
        next: maxed ? "" : spec.value(next, ctx.catalog),
      }))
      // A level can leave a field alone: only what it changes is worth a row.
      .filter((row) => maxed || row.now !== row.next);
  const rows =
    shop.id === "trader"
      ? rowsFor(
          traderAt(shop.ctx, info.level),
          traderAt(shop.ctx, info.level + 1),
          TRADER_ROWS,
        )
      : rowsFor(
          blacksmithAt(shop.ctx, info.level),
          blacksmithAt(shop.ctx, info.level + 1),
          SMITH_ROWS,
        );
  return {
    title: shopTitle(shop.ctx, shop.id),
    level: info.level,
    maxLevel: info.maxLevel,
    cost: info.nextCost,
    maxed,
    affordable:
      info.nextCost !== null &&
      hasEnoughGold(save, info.nextCost, shopEconomyPolicy(ctx)),
    rows,
  };
}
