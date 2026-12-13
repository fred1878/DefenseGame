/**
 * The gear panel's reducer: nav, bag, buy and shop commands applied
 * to a save.
 */
import { gameplayRandom } from "../../core/rng";
import { debugEconomyPolicy } from "../../debug/debugEconomy";
import {
  bagItems,
  equipItem,
  equippedSlotOf,
  nextSortMode,
  removeItem,
  unequipSlot,
} from "../../gear/inventory";
import { sellValue } from "../../gear/itemStats";
import type { SaveGame } from "../../core/save/saveTypes";
import {
  buyOffer,
  ensureShopStock,
  fillTraderRequest,
  rerollTrader,
  shopOffers,
} from "../../gear/shops";
import { upgradeShop } from "../../systems/townBuildingMenu";
import { clampPage } from "./gearPanelActions";
import { filteredBagEntries, selectedItem } from "./gearPanelEntries";
import type {
  GearPanelState,
  GearPanelCommand,
  GearPanelContext,
} from "./gearPanelState";

const cleared = (state: GearPanelState): GearPanelState => ({
  ...state,
  page: 0,
  selectedOffer: null,
  selectedUid: null,
  selectedConsumable: null,
  status: "",
});

type GearPanelReduceFrame = {
  ctx: GearPanelContext;
  save: SaveGame;
  state: GearPanelState;
  sel: ReturnType<typeof selectedItem>;
  clamp: (s: SaveGame, st: GearPanelState) => GearPanelState;
};

type GearPanelReduceResult = { save: SaveGame; state: GearPanelState };

type NavCommand = Extract<
  GearPanelCommand,
  {
    type:
      | "select"
      | "selectSlot"
      | "selectConsumable"
      | "page"
      | "sort"
      | "filter"
      | "view"
      | "tab"
      | "selectOffer";
  }
>;

type BagCommand = Extract<
  GearPanelCommand,
  { type: "equip" | "unequip" | "sell" | "sellAll" }
>;

type ShopCommand = Extract<
  GearPanelCommand,
  { type: "buy" | "buyEquip" | "upgradeShop" | "reroll" | "fillRequest" }
>;

/** Selection, paging, sort, filter, view and tab changes (save never changes). */
function reduceGearPanelNav(
  { save, state, clamp }: GearPanelReduceFrame,
  cmd: NavCommand,
): GearPanelReduceResult {
  switch (cmd.type) {
    case "select":
      return {
        save,
        state: {
          ...state,
          // Tapping the selected tile again clears the selection.
          selectedUid: cmd.uid === state.selectedUid ? null : cmd.uid,
          status: "",
        },
      };
    case "selectSlot": {
      const uid = save.gear.equipped[cmd.slot] ?? null;
      return {
        save,
        state: {
          ...state,
          selectedUid: uid !== null && uid === state.selectedUid ? null : uid,
          status: "",
        },
      };
    }
    case "selectConsumable":
      return {
        save,
        state: {
          ...state,
          selectedConsumable:
            cmd.id === state.selectedConsumable ? null : cmd.id,
          status: "",
        },
      };
    case "page":
      return {
        save,
        state: clamp(save, { ...state, page: state.page + cmd.delta }),
      };
    case "sort":
      return {
        save,
        state: { ...state, sort: nextSortMode(state.sort), page: 0 },
      };
    case "filter":
      return { save, state: { ...cleared(state), filter: cmd.filter } };
    case "view":
      return { save, state: { ...cleared(state), view: cmd.view } };
    case "tab":
      // A chip filters the tab it was tapped on, so a filter chosen on Buy
      // does not narrow Sell (or Wants): every tab opens on All.
      return {
        save,
        state: { ...cleared(state), tab: cmd.tab, filter: "all" },
      };
    case "selectOffer":
      return {
        save,
        state: {
          ...state,
          selectedOffer: cmd.index === state.selectedOffer ? null : cmd.index,
          status: "",
        },
      };
  }
}

/** Equip, unequip and sell the selected item. */
function reduceGearPanelBag(
  { ctx, save, state, sel, clamp }: GearPanelReduceFrame,
  cmd: BagCommand,
): GearPanelReduceResult {
  switch (cmd.type) {
    case "equip": {
      if (!sel || equippedSlotOf(save.gear, sel.item.uid))
        return { save, state };
      const gear = equipItem(ctx.catalog, save.gear, sel.item.uid);
      const next = { ...save, gear };
      return {
        save: next,
        state: clamp(next, { ...state, status: `Equipped ${sel.name}` }),
      };
    }
    case "unequip": {
      const slot = sel ? equippedSlotOf(save.gear, sel.item.uid) : undefined;
      if (!sel || !slot) return { save, state };
      if (bagItems(save.gear).length >= ctx.loot.inventoryCapacity) {
        return {
          save,
          state: { ...state, status: "Bag is full — sell something first" },
        };
      }
      const next = { ...save, gear: unequipSlot(save.gear, slot) };
      return {
        save: next,
        state: { ...state, status: `Unequipped ${sel.name}` },
      };
    }
    case "sell": {
      if (!sel) return { save, state };
      // Only bag items sell. The bar greys Sell on a worn item; this keeps a
      // queued command from slipping past it.
      if (equippedSlotOf(save.gear, sel.item.uid)) {
        return {
          save,
          state: { ...state, status: `Unequip ${sel.name} to sell it` },
        };
      }
      const gold = sellValue(sel.price, ctx.loot.sellBackPct);
      const next = {
        ...save,
        gold: save.gold + gold,
        gear: removeItem(save.gear, sel.item.uid),
      };
      return {
        save: next,
        state: clamp(next, {
          ...state,
          selectedUid: null,
          status: `Sold ${sel.name} for ${gold}g`,
        }),
      };
    }
    case "sellAll": {
      // Only what the active filter shows, each at its single-sale price;
      // worn gear stays worn.
      const entries = filteredBagEntries(ctx, save, state.filter);
      if (entries.length === 0) return { save, state };
      const sold = new Set(entries.map((e) => e.key));
      const gold = entries.reduce((n, e) => n + (e.price ?? 0), 0);
      const next = {
        ...save,
        gold: save.gold + gold,
        gear: {
          ...save.gear,
          items: save.gear.items.filter((i) => !sold.has(i.uid)),
        },
      };
      const count = entries.length;
      return {
        save: next,
        state: clamp(next, {
          ...state,
          selectedUid: null,
          status: `Sold ${count} item${count === 1 ? "" : "s"} for ${gold}g`,
        }),
      };
    }
  }
}

/** Buy the selected offer, optionally equipping a bought item. */
function reduceGearPanelBuy(
  { ctx, save, state, clamp }: GearPanelReduceFrame,
  equipAfter: boolean,
): GearPanelReduceResult {
  if (!ctx.shop || state.selectedOffer === null) return { save, state };
  const offer = shopOffers(save, ctx.shop.ctx, ctx.shop.id)[
    state.selectedOffer
  ];
  const r = buyOffer(
    save,
    ctx.shop.ctx,
    ctx.shop.id,
    state.selectedOffer,
    ctx.registry && debugEconomyPolicy(ctx.registry),
  );
  let next = r.save;
  let status = r.message;
  if (r.ok && equipAfter && offer?.kind === "item") {
    // addItem gives the new item the save's nextUid.
    const uid = save.gear.nextUid;
    next = { ...next, gear: equipItem(ctx.catalog, next.gear, uid) };
    status = `${r.message} and equipped it`;
  }
  const offers = shopOffers(next, ctx.shop.ctx, ctx.shop.id);
  // A limited row bought out is spliced from the list: drop the selection.
  const stillThere =
    state.selectedOffer < offers.length && (!r.ok || offer?.qty !== 1);
  return {
    save: next,
    state: clamp(next, {
      ...state,
      selectedOffer: stillThere ? state.selectedOffer : null,
      status,
    }),
  };
}

/** Shop purchases, upgrades, trader rerolls and requests. */
function reduceGearPanelShop(
  frame: GearPanelReduceFrame,
  cmd: ShopCommand,
): GearPanelReduceResult {
  const { ctx, save, state, clamp } = frame;
  switch (cmd.type) {
    case "buy":
    case "buyEquip":
      return reduceGearPanelBuy(frame, cmd.type === "buyEquip");
    case "upgradeShop": {
      if (!ctx.shop?.buildings) return { save, state };
      const r = upgradeShop(
        ctx.shop.buildings,
        save,
        ctx.shop.id,
        ctx.registry && debugEconomyPolicy(ctx.registry),
      );
      const next =
        r.result.kind === "upgraded"
          ? ensureShopStock(
              r.save,
              ctx.shop.ctx,
              ctx.shop.rng ?? gameplayRandom,
            )
          : r.save;
      return {
        save: next,
        state: clamp(next, {
          ...state,
          selectedOffer: null,
          status: r.result.message,
        }),
      };
    }
    case "reroll": {
      if (ctx.shop?.id !== "trader") return { save, state };
      const r = rerollTrader(
        save,
        ctx.shop.ctx,
        ctx.shop.rng ?? gameplayRandom,
        ctx.registry && debugEconomyPolicy(ctx.registry),
      );
      return {
        save: r.save,
        state: clamp(r.save, {
          ...state,
          selectedOffer: null,
          page: 0,
          status: r.message,
        }),
      };
    }
    case "fillRequest": {
      if (ctx.shop?.id !== "trader" || state.selectedOffer === null) {
        return { save, state };
      }
      const r = fillTraderRequest(save, ctx.shop.ctx, state.selectedOffer);
      return {
        save: r.save,
        state: clamp(r.save, {
          ...state,
          selectedOffer: r.ok ? null : state.selectedOffer,
          status: r.message,
        }),
      };
    }
  }
}

/** Apply a panel command; returns the next save (unchanged unless gear / gold changed). */
export function reduceGearPanel(
  ctx: GearPanelContext,
  save: SaveGame,
  state: GearPanelState,
  cmd: GearPanelCommand,
  perPage?: number,
): GearPanelReduceResult {
  const frame: GearPanelReduceFrame = {
    ctx,
    save,
    state,
    sel: selectedItem(ctx, save, state),
    clamp: (s, st) => clampPage(ctx, s, st, perPage),
  };
  switch (cmd.type) {
    case "equip":
    case "unequip":
    case "sell":
    case "sellAll":
      return reduceGearPanelBag(frame, cmd);
    case "buy":
    case "buyEquip":
    case "upgradeShop":
    case "reroll":
    case "fillRequest":
      return reduceGearPanelShop(frame, cmd);
    default:
      return reduceGearPanelNav(frame, cmd);
  }
}
