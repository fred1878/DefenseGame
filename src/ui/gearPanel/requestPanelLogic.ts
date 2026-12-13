import {
  describeRequest,
  lockedMatchesInBag,
  requestMatchesInBag,
  requestPayout,
  type BuyRequest,
} from "../../gear/buyRequests";
import type { GearCatalog, ItemType } from "../../gear/gearTypes";
import { sellValue } from "../../gear/itemStats";
import type { SaveGame } from "../../core/save/saveTypes";
import { iconForItemType } from "../icons/uiIcons";
import { DG_THEME } from "../theme/dgTheme";
import type { GearPanelContext, GearPanelState } from "./gearPanelLogic";
import { itemTypeShort } from "./gearPanelView";
import {
  emptyDetail,
  type ActionView,
  type CardBand,
  type CardFlag,
  type DetailView,
  type ShopCardView,
} from "./shopPanelView";

/** The trader's buy requests for today (other shops post none). */
export function traderRequests(
  ctx: GearPanelContext,
  save: SaveGame,
): BuyRequest[] {
  return ctx.shop?.id === "trader" ? (save.shops.requests ?? []) : [];
}

function kindLabel(request: BuyRequest): string {
  if (request.kind === "base") return "Any rarity";
  if (request.kind === "unique") return "Unique";
  return "Any match";
}

function requestItemType(
  catalog: GearCatalog,
  request: BuyRequest,
): ItemType | null {
  if (request.kind === "type") return request.itemType;
  const baseId =
    request.kind === "base"
      ? request.baseId
      : catalog.uniques[request.uniqueId]?.baseId;
  return (baseId && catalog.bases[baseId]?.type) || null;
}

function payoutPct(ctx: GearPanelContext): number {
  return ctx.shop!.ctx.shops.trader.requests.payoutPct;
}

/**
 * The rarity a request names in its meta line, in the game's own labels: a
 * unique's rarity, a type request's floor ("RARE"), and nothing for a base
 * request, which takes any rarity at all.
 */
function requestRarity(ctx: GearPanelContext, request: BuyRequest): string {
  if (request.kind === "base") return "";
  if (request.kind === "unique") {
    const unique = ctx.catalog.uniques[request.uniqueId];
    return ctx.catalog.rarities[
      unique?.rarity ?? "legendary"
    ].label.toUpperCase();
  }
  return ctx.catalog.rarities[request.minRarity].label.toUpperCase();
}

/** A request's bag matches, best payout first (none off the page). */
type Match = ReturnType<typeof requestMatchesInBag>[number];

/**
 * The band a request carries: what the payout is over the bag's own sale of the
 * same piece, so the slip answers "which counter pays better?". With no free
 * match, a locked copy is the answer: the band says so and how to free it.
 */
function requestBand(
  best: Match | undefined,
  payout: number | null,
  sellPct: number,
  locked?: Match,
): CardBand {
  if (!best || payout === null) {
    return locked
      ? { lead: "Your locked copy — hold it to unlock", changes: [] }
      : { lead: "Nothing in your bag", changes: [] };
  }
  const over = payout - sellValue(best.price, sellPct);
  return {
    lead: "vs selling it",
    changes: [
      {
        text: `${over >= 0 ? "▲" : "▼"}${Math.abs(over)}g`,
        better: over >= 0,
      },
    ],
  };
}

/** The tag row: the kind of request, then what the bag holds for it. */
function requestFlags(
  request: BuyRequest,
  onPage: boolean,
  matches: number,
  locked: number,
): CardFlag[] {
  const flags: CardFlag[] = [{ text: kindLabel(request), tone: "blue" }];
  if (onPage) {
    flags.push(
      matches > 0
        ? { text: `${matches} in bag`, tone: "gold" }
        : { text: locked > 0 ? "Locked" : "No match", tone: "rose" },
    );
  }
  return flags;
}

/** One request's slip. */
function requestCard(
  ctx: GearPanelContext,
  save: SaveGame,
  request: BuyRequest,
  key: number,
  selected: boolean,
  onPage: boolean,
): ShopCardView {
  const config = ctx.shop!.ctx.shops.trader.requests;
  const { name, color } = describeRequest(ctx.catalog, request);
  const type = requestItemType(ctx.catalog, request);
  const matches = onPage ? requestMatchesInBag(save, ctx.catalog, request) : [];
  const locked = onPage ? lockedMatchesInBag(save, ctx.catalog, request) : [];
  const best = matches[0];
  const payout = best ? requestPayout(best, config) : null;
  // A locked copy is the reason a request can show nothing to sell.
  const stat = best
    ? `Your ${best.name}`
    : locked.length > 0
      ? "Your copy is locked"
      : "No match in your bag";
  return {
    key,
    tile: {
      icon: type ? iconForItemType(type) : "coins",
      color,
      badge: "",
    },
    name,
    nameColor: color,
    metaRarity: requestRarity(ctx, request),
    metaSlot: type ? itemTypeShort(type) : "Item",
    flags: requestFlags(request, onPage, matches.length, locked.length),
    ...(onPage
      ? { band: requestBand(best, payout, ctx.loot.sellBackPct, locked[0]) }
      : {}),
    meta: `${kindLabel(request)} · pays ${config.payoutPct}%`,
    metaColor: DG_THEME.textSecondary,
    stat,
    statParts: best
      ? [{ text: "Your " }, { text: best.name, color }]
      : [{ text: stat }],
    price: payout === null ? "—" : `${payout}g`,
    priceColor:
      payout === null ? DG_THEME.textMuted : DG_THEME.accentGoldBright,
    selected,
    locked: false,
  };
}

/**
 * "Wants" tab cards: what the trader wants and the best bag match, if any —
 * the same six-row slip as the stock and the bag, so a request reads like every
 * other card in the panel: its rarity · slot, the kind of request and what it
 * would pay, and a compare band saying what the trader pays over selling it.
 *
 * `opts.visible` is the page's own keys: only a card on screen walks the bag
 * for a match (and so pays for the band), the way a stock card only walks the
 * equipped gear. A card off the page keeps its slot but not the search.
 */
export function requestCards(
  ctx: GearPanelContext,
  save: SaveGame,
  state: GearPanelState,
  opts: { visible?: ReadonlySet<number> } = {},
): ShopCardView[] {
  if (!ctx.shop) return [];
  return traderRequests(ctx, save).map((request, key) =>
    requestCard(
      ctx,
      save,
      request,
      key,
      state.selectedOffer === key,
      !opts.visible || opts.visible.has(key),
    ),
  );
}

/** Gold for the selected request's best bag match, or null. */
export function requestPayoutFor(
  ctx: GearPanelContext,
  save: SaveGame,
  index: number | null,
): number | null {
  if (!ctx.shop || index === null) return null;
  const request = traderRequests(ctx, save)[index];
  if (!request) return null;
  const best = requestMatchesInBag(save, ctx.catalog, request)[0];
  return best ? requestPayout(best, ctx.shop.ctx.shops.trader.requests) : null;
}

/** Detail box for the selected request, or how requests work when none is. */
export function requestDetail(
  ctx: GearPanelContext,
  save: SaveGame,
  state: GearPanelState,
): DetailView {
  const d = emptyDetail();
  if (!ctx.shop) return d;
  const pct = payoutPct(ctx);
  const request =
    state.selectedOffer === null
      ? undefined
      : traderRequests(ctx, save)[state.selectedOffer];
  if (!request) {
    d.idle = true;
    d.name = "Trader wants";
    d.subline = "Tap a request to see what you could sell.";
    d.info = [
      `The trader pays ${pct}% of an item's value for one item on this list.`,
      "New requests every night, picked from every item in the game, so you may never find a match.",
      "Only bag items count; unequip gear first to sell it here.",
    ];
    return d;
  }
  const { name, color } = describeRequest(ctx.catalog, request);
  const type = requestItemType(ctx.catalog, request);
  const config = ctx.shop.ctx.shops.trader.requests;
  const matches = requestMatchesInBag(save, ctx.catalog, request);
  const locked = lockedMatchesInBag(save, ctx.catalog, request);
  d.tile = { icon: type ? iconForItemType(type) : "coins", color, badge: "" };
  d.name = name;
  d.nameColor = color;
  d.subline = `${kindLabel(request)} · pays ${pct}% of the item's value`;
  d.info = matches.length
    ? [
        `In your bag: ${matches
          .slice(0, 3)
          .map((m) => `${m.name} (${requestPayout(m, config)}g)`)
          .join(", ")}`,
        "Selling uses up the request.",
      ]
    : locked.length
      ? ["Your matching piece is locked — hold it to unlock it."]
      : ["Nothing in your bag matches (equipped gear doesn't count)."];
  return d;
}

/** Action bar on the Wants tab: sell the best match. */
export function requestActions(
  ctx: GearPanelContext,
  save: SaveGame,
  state: GearPanelState,
): ActionView[] {
  const payout = requestPayoutFor(ctx, save, state.selectedOffer);
  return [
    {
      id: "fill",
      label: payout !== null ? `Sell to trader · ${payout}g` : "Sell to trader",
      icon: "coins",
      style: "sell",
      enabled: payout !== null,
    },
  ];
}
