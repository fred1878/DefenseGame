/**
 * Blacksmith / Trader panel view model: header, tabs, filter chips, card
 * grid, "Coming soon" cards, detail + compare and the bottom action bar.
 */
import type { SaveGame } from "../../core/save/saveTypes";
import { type EconomyPolicy, hasEnoughGold } from "../../core/economyPolicy";
import { consumableEffectLine } from "../../gear/consumables";
import { requestMatchesInBag, requestPayout } from "../../gear/buyRequests";
import { goldAfterRow, type CompareRow } from "../../gear/gearCompare";
import { bagItems } from "../../gear/inventory";
import { setTotals } from "../../gear/setBonuses";
import { createBaseItem } from "../../gear/itemGen";
import { resolveItem } from "../../gear/itemStats";
import { itemInfoView, type ItemInfoView } from "../../gear/itemInfo";
import { equippedItems, type ResolvedItem } from "../../gear/itemStats";
import type { GearCatalog } from "../../gear/gearTypes";
import { setProgressDetails } from "../../gear/setBonuses";
import {
  blacksmithAt,
  nextBlacksmithUnlock,
  offerPrice,
  shopLevel,
  shopTitle,
  type ShopOffer,
} from "../../gear/shops";
import { iconForConsumable, type UiIconName } from "../icons/uiIcons";
import { DG_THEME } from "../theme/dgTheme";
import {
  entryMatches,
  GEAR_FILTERS,
  listEntries,
  bagEntries,
  filteredBagEntries,
  shopEntries,
  type GearFilter,
  type GearPanelContext,
  type GearPanelState,
  type PanelEntry,
} from "./gearPanelLogic";
import {
  CONSUMABLE_COLOR,
  consumableLines,
  consumableSubline,
  consumableTile,
  consumableTypeLabel,
  draftItemCompare,
  itemDetailLines,
  setProgressDetailLines,
  itemKeyStatParts,
  itemStatText,
  itemSubline,
  itemTile,
  itemTypeShort,
  perfectAffixGlow,
  ownedItemCompare,
  type CompareView,
  type DetailLine,
  type StatPart,
  type TileView,
} from "./gearPanelView";
import { plural, shopEconomyPolicy, shopUpgradeInfo } from "./shopPanelLogic";

/** A flat tag on a card: what the item is beyond its numbers. */
export type CardFlagTone = "gold" | "violet" | "blue" | "rose" | "orange";
export type CardFlag = { text: string; tone: CardFlagTone };

/** One change on a card's compare band ("▲8 armour"). */
export type CardBandChange = { text: string; better: boolean };

/**
 * A bag slip's verdict: let the piece go, or keep it, and the one fact that
 * decides it, so the Sell tab answers the question it asks.
 */
export type CardVerdict = {
  action: "sell" | "keep";
  reason: string;
};

/**
 * The band along the foot of a card: what it is measured against and the
 * changes that decide the purchase, so the answer is on the slip instead of
 * behind a tap. A bag slip carries a verdict in the same row instead of the
 * compare changes: the stock slips decide a purchase, the bag slips a sale.
 */
export type CardBand = {
  lead: string;
  changes: CardBandChange[];
  verdict?: CardVerdict;
};

export type ShopCardView = {
  key: number;
  tile: TileView;
  name: string;
  nameColor: string;
  /** Halo behind the name: two or more top-5% affixes. */
  glow?: boolean;
  meta: string;
  metaColor: string;
  /** The rarity in capitals ("RARE"), drawn in its own colour. */
  metaRarity?: string;
  /** The slot it fills in words ("Helm", "Potion"). */
  metaSlot?: string;
  /** Flat tags: unique, set progress, the first trait. */
  flags?: CardFlag[];
  /** Compare band; only the cards on screen carry one. */
  band?: CardBand;
  stat: string;
  /** Stat line segments with roll-quality colours (falls back to `stat`). */
  statParts?: StatPart[];
  price: string;
  priceColor: string;
  selected: boolean;
  locked: boolean;
  /** Expanded info card (items only; null for consumables). */
  info?: ItemInfoView | null;
};

const FILTER_LABELS: Record<GearFilter, string> = {
  all: "All",
  weapons: "Weapons",
  armour: "Armour",
  jewellery: "Jewellery",
  consumables: "Consumables",
};

export type ChipView = { id: GearFilter; label: string; active: boolean };

function tabEntries(
  ctx: GearPanelContext,
  save: SaveGame,
  state: GearPanelState,
): PanelEntry[] {
  return state.tab === "shop" ? shopEntries(ctx, save) : bagEntries(ctx, save);
}

/**
 * Chips for the active tab: every category, always, the way the mockup's
 * `.chips` row draws them. A fixed set holds each chip in the same slot from
 * one open to the next, whatever the night's stock (or the bag) happens to
 * carry; a category with nothing in it filters to the panel's own empty note.
 */
export function filterChips(state: GearPanelState): ChipView[] {
  return GEAR_FILTERS.map((id) => ({
    id,
    label: FILTER_LABELS[id],
    active: id === state.filter,
  }));
}

export type ShopHeaderView = {
  title: string;
  gold: string;
  buyCount: string;
  sellCount: string;
  /** The level belt under the title: where the shop stands and what's next. */
  level: {
    level: number;
    maxLevel: number;
    /** Gold for the next level, or null at the cap (and with no data). */
    cost: number | null;
    /** Trader reroll price at this level (0 = not offered). */
    reroll: number;
    /** The gold in hand covers that reroll, under the shop's own policy. */
    canReroll: boolean;
  };
};

export function shopHeader(
  ctx: GearPanelContext,
  save: SaveGame,
  state: GearPanelState,
): ShopHeaderView {
  const shop = ctx.shop!;
  const info = shopUpgradeInfo(ctx, save);
  // The belt replaces the old night/level line, so it is the one place that
  // says what the next level costs and whether the gold in hand reaches it.
  const reroll = info?.rerollCost ?? 0;
  // A chip filters the tab it was tapped on, and switching tabs starts the new
  // one on All. So each badge counts its own tab's current list, and the whole
  // list of the other tab, which reopens unfiltered.
  const filterOn = (tab: "shop" | "bag"): GearFilter =>
    state.tab === tab ? state.filter : "all";
  return {
    title: shopTitle(shop.ctx, shop.id),
    level: {
      level: info?.level ?? 0,
      maxLevel: info?.maxLevel ?? 0,
      cost: info?.nextCost ?? null,
      reroll,
      canReroll:
        reroll > 0 && hasEnoughGold(save, reroll, shopEconomyPolicy(ctx)),
    },
    gold: `${save.gold}g`,
    buyCount: String(
      shopEntries(ctx, save).filter((e) => entryMatches(e, filterOn("shop")))
        .length,
    ),
    sellCount: `${filteredBagEntries(ctx, save, filterOn("bag")).length} in bag`,
  };
}

/** `▲7` → 7: the size of a compare change, for picking the two biggest. */
function deltaSize(delta: string): number {
  const n = Number.parseFloat(delta.replace(/[^\d.]/g, ""));
  return Number.isFinite(n) ? n : 0;
}

/**
 * The band a card carries for an item: what it replaces and the two biggest
 * changes, so the reason to buy (or not) is on the slip. The against name
 * drops its rarity — the card's own rarity line is the one that matters.
 *
 * Each change carries its total as well as its delta — "48 armour ▲8", not a
 * bare "▲8 armour": a delta says how much a piece moves a stat, the total says
 * what the stat becomes, and a purchase is decided on where the number lands.
 */
function compareBand(cmp: CompareView): CardBand {
  const against = cmp.against.replace(/\s*\([^)]*\)$/, "");
  // A gained or lost unique effect leads the band: no stat delta can outrank
  // gaining an aura, and "No stat change" must not hide one.
  const effects = cmp.rows.filter((r) => r.effect);
  const stats = cmp.rows.filter((r) => !r.effect);
  const changes = [
    ...effects,
    ...stats.sort((a, b) => deltaSize(b.delta) - deltaSize(a.delta)),
  ]
    .slice(0, 2)
    .map((r) => ({
      // The card's meta line already says Melee or Ranged, so the band keeps
      // only the fact ("48 armour ▲8") and leaves room for the lead.
      text: r.effect
        ? `${r.better ? "Gains" : "Loses"} ${r.label}`
        : `${r.to} ${r.label.replace(/^(melee|ranged)\s+/i, "").toLowerCase()} ${r.delta}`,
      better: r.better,
    }));
  return {
    lead: changes.length > 0 ? `vs ${against}` : "No stat change",
    changes,
  };
}

/**
 * The flat tags an item earns: an authored unique, its set progress, then its
 * first trait — the three things that make a piece special rather than strong.
 * Two at most, since the row has to stay one line.
 */
function itemFlags(
  catalog: GearCatalog,
  save: SaveGame,
  r: ResolvedItem,
): CardFlag[] {
  const flags: CardFlag[] = [];
  if (r.unique) flags.push({ text: "Unique", tone: "violet" });
  const set = setProgressDetails(
    catalog,
    equippedItems(catalog, save.gear),
    r,
  )[0];
  const count = set?.label.match(/(\d+\/\d+)$/)?.[1];
  if (count) flags.push({ text: `Set ${count}`, tone: "blue" });
  const trait = r.traits[0];
  if (trait) flags.push({ text: trait.label, tone: "gold" });
  return flags.slice(0, 2);
}

/**
 * Whose copy of `uniqueId` the player holds, ignoring `exceptUid` (the copy
 * being sold): worn on the body, in the bag, or not at all.
 */
function uniqueOwnership(
  gear: SaveGame["gear"],
  uniqueId: string,
  exceptUid?: number,
): "equipped" | "owned" | null {
  const copies = gear.items.filter(
    (i) => i.uniqueId === uniqueId && i.uid !== exceptUid,
  );
  if (copies.length === 0) return null;
  const worn = new Set(Object.values(gear.equipped));
  return copies.some((i) => worn.has(i.uid)) ? "equipped" : "owned";
}

/**
 * The biggest stat change of a compare, or null when nothing about it helps.
 * Effect rows read "GAINED", not a number, so they never become a sell reason;
 * a unique that only hands over an effect earns its keep in the unique rule.
 */
function biggestGain(rows: readonly CompareRow[]): CompareRow | null {
  let best: CompareRow | null = null;
  for (const r of rows) {
    if (!r.better || r.effect) continue;
    if (!best || deltaSize(r.delta) > deltaSize(best.delta)) best = r;
  }
  return best;
}

/**
 * The set this piece would finish: a top threshold the worn gear is short of
 * and that this piece reaches. Counted with and without it, because each kind
 * counts its own way (a family counts affixes, an authored set and a subtype
 * set count items).
 */
function finishedSet(
  catalog: GearCatalog,
  gear: SaveGame["gear"],
  r: ResolvedItem,
): string | null {
  const worn = equippedItems(catalog, gear);
  const before = setTotals(catalog, worn).progress;
  for (const p of setTotals(catalog, [...worn, r]).progress) {
    const top = p.bonuses[p.bonuses.length - 1];
    if (!top || p.pieces < top.pieces) continue;
    const was = before.find((b) => b.kind === p.kind && b.id === p.id);
    if ((was?.pieces ?? 0) < top.pieces) return p.label;
  }
  return null;
}

/**
 * What the trader's requests ask out of the bag: each request's best-paying
 * match, and what it pays for it. Empty at a shop that posts no requests.
 */
function requestAsks(
  ctx: GearPanelContext,
  save: SaveGame,
): { uid: number; gold: number }[] {
  const shop = ctx.shop;
  if (shop?.id !== "trader") return [];
  const config = shop.ctx.shops.trader.requests;
  const asks: { uid: number; gold: number }[] = [];
  for (const request of save.shops.requests ?? []) {
    // The matches come best-paying first, so the first is the one it wants.
    const best = requestMatchesInBag(save, ctx.catalog, request)[0];
    if (!best) continue;
    asks.push({ uid: best.item.uid, gold: requestPayout(best, config) });
  }
  return asks;
}

/**
 * A bag slip's verdict, one rule read in order: KEEP when the piece fills an
 * empty slot or beats what the player wears in it, would finish a set, or is a
 * unique — the band names the fact. SELL otherwise, and the band says why: a
 * stall's request asks for it (with what that pays), or nothing about it beats
 * the worn piece. The tab never calls a piece junk: that would teach nothing.
 */
export function sellVerdict(
  ctx: GearPanelContext,
  save: SaveGame,
  r: ResolvedItem,
  uid: number,
  cmp: CompareView,
): CardVerdict {
  // A piece with no counterpart has nothing to beat: the slot wants it.
  if (cmp.against === "Empty slot") {
    const slot = itemTypeShort(r.base.type).toLowerCase();
    return { action: "keep", reason: `fills your empty ${slot}` };
  }
  const gain = biggestGain(cmp.rows);
  if (gain) {
    const against = cmp.against.replace(/\s*\([^)]*\)$/, "");
    const delta = gain.delta.replace("▲", "+").replace("▼", "−");
    return {
      action: "keep",
      reason: `${delta} ${gain.label} over ${against}`,
    };
  }
  const set = finishedSet(ctx.catalog, save.gear, r);
  if (set) return { action: "keep", reason: `completes the ${set} set` };
  if (r.unique) {
    // The first copy is worth keeping for what only it does; a spare is still
    // worth selling, and the trader's request pays best for it.
    const uniqueId = r.unique.id;
    const spare = uniqueOwnership(save.gear, uniqueId, uid) !== null;
    if (!spare) {
      return {
        action: "keep",
        reason: "a unique — nothing else rolls like it",
      };
    }
    const ask = requestAsks(ctx, save).find((a) => a.uid === uid);
    return ask
      ? { action: "sell", reason: `the trader asks for it · ${ask.gold}g` }
      : { action: "sell", reason: "a spare — you already own this one" };
  }
  const ask = requestAsks(ctx, save).find((a) => a.uid === uid);
  if (ask) {
    return { action: "sell", reason: `the trader asks for it · ${ask.gold}g` };
  }
  return { action: "sell", reason: "beats nothing you wear" };
}

/**
 * The band an item card carries: its own state when it has one, a verdict on
 * the Sell tab, else what it would change against the gear you wear.
 */
function itemBand(
  entry: PanelEntry & { kind: "item" },
  save: SaveGame,
  selling: boolean,
  ctx: GearPanelContext,
  soldOut: boolean,
): CardBand {
  if (soldOut) return { lead: "Sold out", changes: [] };
  if (!selling) {
    return compareBand(draftItemCompare(ctx.catalog, save.gear, entry.item));
  }
  const cmp = ownedItemCompare(ctx.catalog, save.gear, entry.key);
  return {
    lead: "",
    changes: [],
    verdict: sellVerdict(ctx, save, entry.item, entry.key, cmp),
  };
}

/**
 * One card's view. `onPage` asks for the row's expensive half — the compare
 * band and the tags, which walk the equipped gear — and is only true for the
 * cards a page actually shows.
 */
function entryCard(
  entry: PanelEntry,
  save: SaveGame,
  selected: boolean,
  selling: boolean,
  ctx: GearPanelContext,
  policy?: EconomyPolicy,
  onPage = false,
): ShopCardView {
  const catalog = ctx.catalog;
  const price = entry.price;
  const soldOut = entry.qty === 0;
  const unaffordable =
    !selling && price !== null && !hasEnoughGold(save, price, policy);
  const priceText = price === null ? "—" : soldOut ? "Sold out" : `${price}g`;
  const priceColor =
    price === null || soldOut
      ? DG_THEME.textMuted
      : unaffordable
        ? DG_THEME.stateNegative
        : DG_THEME.accentGoldBright;
  // The meta line carries the type and what is left; the item level is the
  // tile's badge, so the line stays short enough to read beside the price.
  const left =
    entry.qty !== null && entry.qty > 0 ? ` · ${entry.qty} left` : "";
  if (entry.kind === "consumable") {
    return {
      key: entry.key,
      tile: consumableTile(entry.def, entry.count),
      name: entry.def.name,
      nameColor: CONSUMABLE_COLOR,
      // The owned count is the tile's badge; the line keeps type and stock.
      meta: `${consumableTypeLabel(entry.def)}${left}`,
      metaColor: DG_THEME.textSecondary,
      metaRarity: "",
      metaSlot: consumableTypeLabel(entry.def),
      stat: consumableEffectLine(entry.def),
      price: priceText,
      priceColor,
      selected,
      locked: false,
      ...(onPage && entry.count > 0
        ? { band: { lead: `${entry.count} in your bag`, changes: [] } }
        : {}),
    };
  }
  const r = entry.item;
  const statParts = itemKeyStatParts(catalog, r);
  const band = onPage ? itemBand(entry, save, selling, ctx, soldOut) : null;
  return {
    key: entry.key,
    tile: itemTile(r),
    name: r.name,
    nameColor: r.rarity.color,
    metaRarity: r.rarity.label.toUpperCase(),
    metaSlot: itemTypeShort(r.base.type),
    ...(onPage ? { flags: itemFlags(catalog, save, r) } : {}),
    ...(band ? { band } : {}),
    ...(perfectAffixGlow(r) ? { glow: true } : {}),
    // The tile badge already shows the item level; the row keeps type and stock.
    meta: `${itemTypeShort(r.base.type)}${left}`,
    metaColor: DG_THEME.textSecondary,
    stat: statParts.map((p) => p.text).join(""),
    statParts,
    price: priceText,
    priceColor,
    selected,
    locked: false,
    info: itemInfoView(catalog, r),
  };
}

/** Cards for the active tab (all pages; the panel slices). */
export function shopCards(
  ctx: GearPanelContext,
  save: SaveGame,
  state: GearPanelState,
  opts: { visible?: ReadonlySet<number> } = {},
): ShopCardView[] {
  const selling = state.tab === "bag";
  const selectedKey = selling ? state.selectedUid : state.selectedOffer;
  const policy = shopEconomyPolicy(ctx);
  return listEntries(ctx, save, state).map((e) =>
    entryCard(
      e,
      save,
      e.key === selectedKey,
      selling,
      ctx,
      policy,
      !!opts.visible?.has(e.key),
    ),
  );
}

/**
 * Blacksmith rows not unlocked yet (Buy tab, matching the filter): the next
 * `max` by unlock night, shown greyed with "Unlocks night N".
 */
export function lockedCards(
  ctx: GearPanelContext,
  save: SaveGame,
  state: GearPanelState,
  max = 2,
): ShopCardView[] {
  const shop = ctx.shop;
  if (shop?.id !== "blacksmith" || state.tab !== "shop") return [];
  const level = shopLevel(save, shop.ctx, "blacksmith");
  const b = blacksmithAt(shop.ctx, level);
  const unlockedBy = save.night + b.unlockNightsEarly;
  const rows: { night: number; offer: ShopOffer }[] = [];
  for (const row of b.items) {
    if (row.unlockNight <= unlockedBy || !ctx.catalog.bases[row.baseId]) {
      continue;
    }
    const item = createBaseItem(ctx.catalog, row.baseId, 1);
    rows.push({
      night: row.unlockNight,
      offer: { kind: "item", item, qty: null },
    });
  }
  for (const row of b.consumables) {
    if (row.unlockNight <= unlockedBy || !shop.ctx.consumables.items[row.id]) {
      continue;
    }
    rows.push({
      night: row.unlockNight,
      offer: { kind: "consumable", id: row.id, qty: null },
    });
  }
  const out: ShopCardView[] = [];
  rows
    .map((r, i) => ({ ...r, i }))
    .sort((a, b) => a.night - b.night || a.i - b.i)
    .forEach(({ night, offer }, key) => {
      const price = offerPrice(shop.ctx, "blacksmith", offer, level);
      const shownNight = Math.max(1, night - b.unlockNightsEarly);
      const base = {
        key,
        selected: false,
        locked: true,
        meta: `Unlocks night ${shownNight}`,
        metaColor: DG_THEME.accentGold,
        metaRarity: "",
        price: price === null ? "—" : `${price}g`,
        priceColor: DG_THEME.textMuted,
        // The locked slip says so in its compare band, where the stock slips
        // carry their deltas: one anatomy for every state.
        band: { lead: `Unlocks night ${shownNight}`, changes: [] },
      };
      if (offer.kind === "consumable") {
        const def = shop.ctx.consumables.items[offer.id]!;
        const entry: PanelEntry = {
          kind: "consumable",
          key,
          def,
          price,
          qty: null,
          count: 0,
        };
        if (!entryMatches(entry, state.filter)) return;
        out.push({
          ...base,
          tile: {
            icon: iconForConsumable(def),
            color: DG_THEME.borderIron,
            badge: "",
          },
          name: def.name,
          nameColor: DG_THEME.textMuted,
          metaSlot: consumableTypeLabel(def),
          stat: consumableEffectLine(def),
        });
        return;
      }
      const r = resolveItem(ctx.catalog, { ...offer.item, uid: 0 })!;
      const entry: PanelEntry = {
        kind: "item",
        key,
        item: r,
        price,
        qty: null,
      };
      if (!entryMatches(entry, state.filter)) return;
      out.push({
        ...base,
        tile: { ...itemTile(r), color: DG_THEME.borderIron },
        name: r.name,
        nameColor: DG_THEME.textMuted,
        metaRarity: r.rarity.label.toUpperCase(),
        metaSlot: itemTypeShort(r.base.type),
        stat: itemStatText(ctx.catalog, r),
        info: itemInfoView(ctx.catalog, r, {
          sellBackPct: ctx.loot.sellBackPct,
        }),
      });
    });
  return out.slice(0, max);
}

export type SectionView = { left: string; right: string };

/** Grid section heading ("Forge stock · 12 items") and the "Coming soon" heading. */
export function shopSections(
  ctx: GearPanelContext,
  save: SaveGame,
  state: GearPanelState,
  count: number,
  /** Authored uniques in the listed stock: the pieces worth a reroll. */
  uniques = 0,
): { stock: SectionView; soon: SectionView } {
  const shop = ctx.shop!;
  const items = plural(count, "item");
  const uniqueNote = uniques > 0 ? ` · ${plural(uniques, "unique")}` : "";
  if (state.tab === "bag") {
    return {
      stock: {
        left: "Your bag",
        right: `${items} · sell for ${ctx.loot.sellBackPct}%`,
      },
      soon: { left: "", right: "" },
    };
  }
  const level = shopLevel(save, shop.ctx, shop.id);
  const next =
    shop.id === "blacksmith"
      ? nextBlacksmithUnlock(shop.ctx, save.night, level)
      : null;
  return {
    stock: {
      left: shop.id === "blacksmith" ? "Forge stock" : "Today's stock",
      right: `${items}${uniqueNote}`,
    },
    soon: {
      left: "Coming soon",
      right: next === null ? "" : `More stock at night ${next}`,
    },
  };
}

export type DetailView = {
  tile: TileView | null;
  name: string;
  nameColor: string;
  /** Halo behind the name: two or more top-5% affixes. */
  glow?: boolean;
  subline: string;
  /** Panel border / title accent (inventory rarity). */
  borderColor?: string;
  /** Stat lines (affixes / effects). */
  lines: DetailLine[];
  compareTitle: string;
  against: string;
  againstColor: string;
  rows: CompareRow[];
  /** Plain text lines (idle shop info). */
  info: string[];
  /** Expanded info card for the selected item, or null. */
  infoView: ItemInfoView | null;
  /**
   * Nothing is selected: the card has no item to paint, only a hint. The panel
   * passes these as `null` so the detail card builds no slots for them.
   */
  idle?: boolean;
};

export const emptyDetail = (): DetailView => ({
  tile: null,
  name: "",
  nameColor: DG_THEME.textPrimary,
  subline: "",
  lines: [],
  compareTitle: "",
  against: "",
  againstColor: DG_THEME.textSecondary,
  rows: [],
  info: [],
  infoView: null,
});

function idleDetail(
  ctx: GearPanelContext,
  save: SaveGame,
  state: GearPanelState,
): DetailView {
  const shop = ctx.shop!;
  const d = emptyDetail();
  const info = shopUpgradeInfo(ctx, save);
  d.idle = true;
  d.name = shopTitle(shop.ctx, shop.id);
  d.subline =
    state.tab === "shop"
      ? "Tap a card to see its stats and compare."
      : "Tap an item in your bag to sell it.";
  if (info) {
    d.name = `${d.name} · Level ${info.level}/${info.maxLevel}`;
    d.info.push(`Now: ${info.current}`);
    d.info.push(
      info.next
        ? `Next (${info.nextCost ?? "?"}g): ${info.next}`
        : "Fully upgraded.",
    );
  }
  if (shop.id === "trader") {
    d.info.push("Stock changes after every night.");
  } else {
    const next = nextBlacksmithUnlock(
      shop.ctx,
      save.night,
      shopLevel(save, shop.ctx, "blacksmith"),
    );
    d.info.push(
      next === null
        ? "Full catalogue unlocked."
        : `More stock unlocks at night ${next}.`,
    );
  }
  return d;
}

/** Detail + compare for the selected card, or shop info when nothing is selected. */
export function shopDetail(
  ctx: GearPanelContext,
  save: SaveGame,
  state: GearPanelState,
): DetailView {
  const selling = state.tab === "bag";
  const key = selling ? state.selectedUid : state.selectedOffer;
  const entry =
    key === null
      ? undefined
      : tabEntries(ctx, save, state).find((e) => e.key === key);
  if (!entry) return idleDetail(ctx, save, state);
  const d = emptyDetail();
  if (entry.kind === "consumable") {
    d.tile = consumableTile(entry.def, entry.count);
    d.name = entry.def.name;
    d.nameColor = CONSUMABLE_COLOR;
    d.subline = consumableSubline(entry.def);
    d.lines = consumableLines(save, entry.def);
    return d;
  }
  const r = entry.item;
  d.tile = itemTile(r);
  d.name = r.name;
  d.nameColor = r.rarity.color;
  d.glow = perfectAffixGlow(r);
  d.subline = itemSubline(r);
  d.infoView = itemInfoView(ctx.catalog, r, {
    sellBackPct: ctx.loot.sellBackPct,
  });
  // Buying reads exactly like selling, the bag and the inventory: the
  // implicit, base stats, traits and rolled affixes as one line list.
  d.lines = [
    ...itemDetailLines(ctx.catalog, r),
    ...setProgressDetailLines(ctx.catalog, save.gear, r),
  ];
  const cmp = selling
    ? ownedItemCompare(ctx.catalog, save.gear, entry.key)
    : draftItemCompare(ctx.catalog, save.gear, r);
  d.compareTitle = cmp.title;
  d.against = cmp.against;
  d.againstColor = cmp.againstColor;
  d.rows = [...cmp.rows];
  // Buying adds no gold row: the card's price already says what it costs, and
  // the compare table is for the item's stats. Selling still shows the sale.
  if (selling && entry.price !== null) {
    d.rows.push(goldAfterRow("Gold after sale", save.gold, entry.price));
  }
  return d;
}

export type ActionStyle = "buy" | "equip" | "sell" | "neutral";

export type ActionView = {
  id:
    | "buy"
    | "buyEquip"
    | "sell"
    | "sellAll"
    | "equip"
    | "unequip"
    | "upgrade"
    | "reroll"
    | "fill";
  label: string;
  icon: UiIconName;
  style: ActionStyle;
  enabled: boolean;
};

/**
 * Sell tab: sell / equip the selected bag item, plus one "Sell all" that
 * sells every bag item the active filter shows (worn gear is never in it) at
 * the usual sell-back rate.
 */
function bagActions(
  ctx: GearPanelContext,
  save: SaveGame,
  state: GearPanelState,
): ActionView[] {
  const entry = bagEntries(ctx, save).find((e) => e.key === state.selectedUid);
  const shown = filteredBagEntries(ctx, save, state.filter);
  const total = shown.reduce((n, e) => n + (e.price ?? 0), 0);
  return [
    {
      id: "sell",
      label: entry?.price != null ? `Sell · ${entry.price}g` : "Sell",
      icon: "coins",
      style: "sell",
      enabled: !!entry,
    },
    {
      id: "equip",
      label: "Equip",
      icon: "arrowUp",
      style: "equip",
      enabled: !!entry,
    },
    {
      id: "sellAll",
      label: shown.length > 0 ? `Sell all · ${total}g` : "Sell all",
      icon: "coins",
      style: "sell",
      enabled: shown.length > 0,
    },
  ];
}

/** Bottom action bar for the shop panel (1–3 buttons). */
export function shopActions(
  ctx: GearPanelContext,
  save: SaveGame,
  state: GearPanelState,
): ActionView[] {
  if (state.tab === "bag") return bagActions(ctx, save, state);
  const policy = shopEconomyPolicy(ctx);
  const entry =
    state.selectedOffer === null
      ? undefined
      : shopEntries(ctx, save).find((e) => e.key === state.selectedOffer);
  // The header's level belt buys the next level and rerolls the stall, so the
  // action bar keeps only what acts on the chosen item.
  if (!entry) return [];
  const affordable =
    entry.price !== null &&
    hasEnoughGold(save, entry.price, policy) &&
    entry.qty !== 0;
  const bagRoom = bagItems(save.gear).length < ctx.loot.inventoryCapacity;
  return [
    {
      id: "buy",
      label: entry.price !== null ? `Buy · ${entry.price}g` : "Buy",
      icon: "coins",
      style: "buy",
      enabled: affordable,
    },
    {
      id: "buyEquip",
      label: "Buy & Equip",
      icon: "arrowUp",
      style: "equip",
      enabled: affordable && entry.kind === "item" && bagRoom,
    },
  ];
}

/** How many upgrade levels the gold in hand reaches, from the shop's prices. */
function upgradesInReach(ctx: GearPanelContext, save: SaveGame): number {
  const shop = ctx.shop;
  const info = shopUpgradeInfo(ctx, save);
  if (!shop || !info) return 0;
  const costs = shop.buildings?.[shop.id]?.costByLevel ?? [];
  let gold = save.gold;
  let levels = 0;
  for (let l = info.level; l < info.maxLevel; l++) {
    const cost = costs[l];
    if (cost === undefined || cost > gold) break;
    gold -= cost;
    levels++;
  }
  return levels;
}

/**
 * The money side of the whole bag, under the grid: how much it holds and what
 * it is worth at the shop's sell-back rate, then what a stall's requests ask
 * for out of it (and what they pay), and the upgrade levels the purse in hand
 * already reaches.
 */
export function bagPurseLine(ctx: GearPanelContext, save: SaveGame): string {
  const entries = bagEntries(ctx, save);
  const worth = entries.reduce((n, e) => n + (e.price ?? 0), 0);
  const parts = [plural(entries.length, "item"), `worth ${worth}g`];
  const asks = requestAsks(ctx, save);
  if (asks.length > 0) {
    const paid = asks.reduce((n, a) => n + a.gold, 0);
    parts.push(`${plural(asks.length, "request")} · ${paid}g`);
  }
  const upgrades = upgradesInReach(ctx, save);
  if (upgrades > 0) parts.push(`${plural(upgrades, "upgrade")} waiting`);
  return parts.join(" · ");
}

/**
 * Line under the action bar: the last status message, else a hint. The buy tab
 * keeps the bar bare (a card already carries its price and state); the Sell tab
 * spends it on the bag's money, which is the one thing a sale panel owes the
 * player and the grid itself never says.
 */
export function shopFootnote(
  ctx: GearPanelContext,
  save: SaveGame,
  state: GearPanelState,
): { text: string; color: string } {
  if (state.status)
    return { text: state.status, color: DG_THEME.accentGoldBright };
  if (state.tab === "requests" && ctx.shop) {
    const pays = ctx.shop.ctx.shops.trader.requests.payoutPct;
    return {
      text: `Requests pay ${pays}%.`,
      color: DG_THEME.textSecondary,
    };
  }
  if (state.tab === "bag") {
    return { text: bagPurseLine(ctx, save), color: DG_THEME.textSecondary };
  }
  // The mockup ends on the action bar: a card already carries its price and
  // state, so the buy tab has nothing left to say under it.
  return { text: "", color: DG_THEME.textSecondary };
}
