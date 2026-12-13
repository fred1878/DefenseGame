/**
 * Detail + compare view for the selected card, and the idle shop info.
 */
import type { SaveGame } from "../../core/save/saveTypes";
import { goldAfterRow, type CompareRow } from "../../gear/gearCompare";
import { itemInfoView, type ItemInfoView } from "../../gear/itemInfo";
import { nextBlacksmithUnlock, shopLevel, shopTitle } from "../../gear/shops";
import { DG_THEME } from "../theme/dgTheme";
import type { GearPanelContext, GearPanelState } from "./gearPanelLogic";
import {
  CONSUMABLE_COLOR,
  consumableLines,
  consumableSubline,
  consumableTile,
  draftItemCompare,
  itemDetailLines,
  setProgressDetailLines,
  itemSubline,
  itemTile,
  perfectAffixGlow,
  ownedItemCompare,
  type DetailLine,
  type TileView,
} from "./gearPanelView";
import { shopUpgradeInfo } from "./shopPanelLogic";
import { tabEntries } from "./shopPanelTabs";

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
