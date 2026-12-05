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

/** The gold side of the sheet: what the shop has cost and what is left to its cap. */
export type ShopUpgradeLedger = {
  /** Gold already paid into this shop's levels. */
  spent: number;
  /** Gold the remaining levels ask for (0 at the cap). */
  toMax: number;
  /** Levels left to buy (0 at the cap). */
  levelsLeft: number;
};

/** A level bought, as the sheet reports it back: what it changed, and for how much. */
export type ShopUpgradeBought = {
  level: number;
  /** Gold that level cost. */
  gold: number;
  /** What the level changed, the level before against the one bought. */
  rows: UpgradeRow[];
  roast: string;
};

/**
 * What the upgrade sheet shows: the shop's rank, what the next level costs and
 * whether the purse reaches it, one row per benefit the level changes, the
 * ledger behind it and the shopkeeper's own line. At the top level every
 * benefit is listed with the value it is in force at, and `next` is empty.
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
  /** What the shop has cost so far, and the bill to its cap. */
  ledger: ShopUpgradeLedger;
  /** The shopkeeper's line for this visit (see `ROASTS`). */
  roast: string;
  /** Set while the sheet is reporting a level the player just paid for. */
  bought?: ShopUpgradeBought;
};

/**
 * The shopkeeper's voice under the sheet's rows. It is the only thing in the
 * panel that talks back: whether the purse reaches the price, what the top
 * level looks like, and what the last purchase bought — which is the purchase
 * feedback a shop with no undo can honestly give.
 */
const ROASTS: Record<
  ShopId,
  {
    short: (gold: number) => string;
    ready: (cost: number) => string;
    capped: string;
    bought: (level: number) => string;
  }
> = {
  blacksmith: {
    short: (gold) => `Short ${gold}g. The forge doesn't run a tab.`,
    ready: (cost) => `${cost}g for a better shelf. The anvil stays anyway.`,
    capped: "Nothing left to sell you. The anvil has done its part.",
    bought: (level) => `Level ${level}. Try not to break the good one.`,
  },
  trader: {
    short: (gold) => `Short ${gold}g. I don't extend credit to heroes.`,
    ready: (cost) => `${cost}g and I'll put the better stock out. Maybe.`,
    capped: "Nothing better out the back. Go home, hero.",
    bought: (level) => `Level ${level}. Now buy something.`,
  },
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
/**
 * The rows between two levels, each shop read for its own level fields. `to`
 * null is the top level: every benefit is listed with the value it is in force
 * at. A level that leaves a field alone gets no row for it.
 */
function rowsBetween(
  ctx: GearPanelContext,
  shop: NonNullable<GearPanelContext["shop"]>,
  from: number,
  to: number | null,
): UpgradeRow[] {
  const rowsFor = <T>(now: T, next: T | null, specs: readonly RowSpec<T>[]) =>
    specs
      .map((spec) => ({
        label: spec.label,
        now: spec.value(now, ctx.catalog),
        next: next ? spec.value(next, ctx.catalog) : "",
      }))
      .filter((row) => next === null || row.now !== row.next);
  return shop.id === "trader"
    ? rowsFor(
        traderAt(shop.ctx, from),
        to === null ? null : traderAt(shop.ctx, to),
        TRADER_ROWS,
      )
    : rowsFor(
        blacksmithAt(shop.ctx, from),
        to === null ? null : blacksmithAt(shop.ctx, to),
        SMITH_ROWS,
      );
}

/**
 * The upgrade sheet's view: one row per benefit the next level changes, priced
 * from `buildings.json` and read from the shops.json level rows, so the sheet
 * cannot quote a benefit the build does not give. The ledger prices the whole
 * path (paid so far, and what the cap still asks) and the roast is the
 * shopkeeper's line on it. `opts.bought` reports a level just paid for instead:
 * the sheet then shows what that level changed and what it cost. Null when the
 * shop has no levels to buy (or this is not a shop panel).
 */
export function shopUpgradeView(
  ctx: GearPanelContext,
  save: SaveGame,
  opts: { bought?: number } = {},
): ShopUpgradeView | null {
  const info = shopUpgradeInfo(ctx, save);
  if (!info || info.maxLevel <= 0) return null;
  const shop = ctx.shop!;
  const maxed = info.level >= info.maxLevel;
  const costs = shop.buildings?.[shop.id]?.costByLevel ?? [];
  const gold = (from: number, to: number) =>
    costs.slice(from, to).reduce((sum, c) => sum + c, 0);
  const affordable =
    info.nextCost !== null &&
    hasEnoughGold(save, info.nextCost, shopEconomyPolicy(ctx));
  const voice = ROASTS[shop.id];
  const bought =
    opts.bought !== undefined && opts.bought > 0
      ? {
          level: opts.bought,
          gold: costs[opts.bought - 1] ?? 0,
          rows: rowsBetween(ctx, shop, opts.bought - 1, opts.bought),
          roast: voice.bought(opts.bought),
        }
      : undefined;
  const short = Math.max(0, (info.nextCost ?? 0) - save.gold);
  return {
    title: shopTitle(shop.ctx, shop.id),
    level: info.level,
    maxLevel: info.maxLevel,
    cost: info.nextCost,
    maxed,
    affordable,
    rows: rowsBetween(ctx, shop, info.level, maxed ? null : info.level + 1),
    ledger: {
      spent: gold(0, info.level),
      toMax: gold(info.level, info.maxLevel),
      levelsLeft: Math.max(0, info.maxLevel - info.level),
    },
    roast: maxed
      ? voice.capped
      : affordable
        ? voice.ready(info.nextCost ?? 0)
        : voice.short(short),
    ...(bought ? { bought } : {}),
  };
}
