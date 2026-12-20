/**
 * One shop card's view: the tile, name, meta line, tags, compare band and the
 * price, plus the locked rows the blacksmith shows before they unlock.
 */
import type { SaveGame } from "../../core/save/saveTypes";
import { type EconomyPolicy, hasEnoughGold } from "../../core/economyPolicy";
import { consumableEffectLine } from "../../gear/consumables";
import type { EquipSlot, GearCatalog } from "../../gear/gearTypes";
import { createBaseItem } from "../../gear/itemGen";
import { isItemLocked } from "../../gear/inventory";
import { type ResolvedItem, resolveItem } from "../../gear/itemStats";
import { itemInfoView, type ItemInfoView } from "../../gear/itemInfo";
import {
  blacksmithAt,
  offerPrice,
  shopLevel,
  type ShopOffer,
} from "../../gear/shops";
import { iconForConsumable } from "../icons/uiIcons";
import { DG_THEME } from "../theme/dgTheme";
import {
  entryMatches,
  listEntries,
  type GearPanelContext,
  type GearPanelState,
  type PanelEntry,
} from "./gearPanelLogic";
import {
  CONSUMABLE_COLOR,
  consumableTile,
  consumableTypeLabel,
  itemKeyStatParts,
  itemStatText,
  itemTile,
  itemTypeShort,
  perfectAffixGlow,
  type StatPart,
  type TileView,
} from "./gearPanelView";
import { shopEconomyPolicy } from "./shopPanelLogic";
import {
  itemBand,
  itemFlags,
  type CardBand,
  type CardFlag,
} from "./shopCardVerdict";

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

/** Price text and its colour: muted when gone, red when out of reach. */
function priceLine(
  price: number | null,
  soldOut: boolean,
  unaffordable: boolean,
): { text: string; color: string } {
  const text = price === null ? "—" : soldOut ? "Sold out" : `${price}g`;
  const color =
    price === null || soldOut
      ? DG_THEME.textMuted
      : unaffordable
        ? DG_THEME.stateNegative
        : DG_THEME.accentGoldBright;
  return { text, color };
}

/** " · 3 left" for a limited offer, else nothing. */
function leftLabel(qty: number | null): string {
  return qty !== null && qty > 0 ? ` · ${qty} left` : "";
}

/** The Locked tag first, then the item's own tags, at most two. */
function cardFlags(
  catalog: GearCatalog,
  save: SaveGame,
  r: ResolvedItem,
  locked: boolean,
): CardFlag[] {
  const lock: CardFlag[] = locked ? [{ text: "Locked", tone: "rose" }] : [];
  return [...lock, ...itemFlags(catalog, save, r)].slice(0, 2);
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
  compareSlot?: EquipSlot | null,
): ShopCardView {
  const catalog = ctx.catalog;
  const price = entry.price;
  const soldOut = entry.qty === 0;
  const unaffordable =
    !selling && price !== null && !hasEnoughGold(save, price, policy);
  const { text: priceText, color: priceColor } = priceLine(
    price,
    soldOut,
    unaffordable,
  );
  // The meta line carries the type and what is left; the item level is the
  // tile's badge, so the line stays short enough to read beside the price.
  const left = leftLabel(entry.qty);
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
  const band = onPage
    ? itemBand(entry, save, selling, ctx, soldOut, compareSlot)
    : null;
  const locked = selling && isItemLocked(save.gear, entry.key);
  return {
    key: entry.key,
    tile: itemTile(r, { locked }),
    name: r.name,
    nameColor: r.rarity.color,
    metaRarity: r.rarity.label.toUpperCase(),
    metaSlot: itemTypeShort(r.base.type),
    ...(onPage ? { flags: cardFlags(catalog, save, r, locked) } : {}),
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
  return listEntries(ctx, save, state).map((e) => {
    // An armed "Sell all" marks every piece it would sell: the slips that are
    // about to go stay lit while the button asks for the second press.
    const marked =
      selling && state.sellAllArmed && !isItemLocked(save.gear, e.key);
    const isSelected = e.key === selectedKey;
    return entryCard(
      e,
      save,
      isSelected || marked,
      selling,
      ctx,
      policy,
      !!opts.visible?.has(e.key),
      // Only the selected slip has a detail card to disagree with.
      isSelected ? state.compareSlot : null,
    );
  });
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
        // A locked row's base or consumable exists in the data, so it prices.
        price: `${price!}g`,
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
