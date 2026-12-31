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
  equipTargetSlot,
  findItem,
  isItemLocked,
  nextSortMode,
  removeItem,
  toggleItemLock,
  unequipSlot,
} from "../../gear/inventory";
import type { EquipSlot } from "../../gear/gearTypes";
import { resolveItem, sellValue } from "../../gear/itemStats";
import {
  buyEquipSlotBlockedSuffix,
  itemUnequipBlockedMessage,
  slotEquipBlockedMessage,
} from "../../gear/gearText";
import { itemCannotUnequip, unequipLockTrait } from "../../gear/traits";
import type { SaveGame } from "../../core/save/saveTypes";
import {
  buyOffer,
  ensureShopStock,
  fillTraderRequest,
  rerollBlacksmith,
  rerollTrader,
  shopOffers,
} from "../../gear/shops";
import { getQuestsConfig } from "../../content/questsConfig";
import { advanceTraderWantQuests } from "../../systems/questRules";
import { upgradeShop } from "../../systems/townBuildingMenu";
import {
  bagCapacityWithPermanents,
  relicSlotUnlocked,
} from "../../systems/permanents";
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
      | "compareSlot"
      | "selectConsumable"
      | "page"
      | "sort"
      | "filter"
      | "codexGroup"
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
    case "compareSlot":
      return {
        save,
        state: { ...state, compareSlot: cmd.slot, status: "" },
      };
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
    case "page": {
      const next = clamp(save, { ...state, page: state.page + cmd.delta });
      return {
        save,
        state:
          state.view === "uniques" ? { ...next, codexPage: next.page } : next,
      };
    }
    case "sort": {
      const sort = nextSortMode(state.sort);
      return {
        save,
        state: {
          ...state,
          sort,
          tabSort: { ...state.tabSort, [state.tab]: sort },
          page: 0,
        },
      };
    }
    case "filter":
      return {
        save,
        state: {
          ...cleared(state),
          filter: cmd.filter,
          tabFilter: { ...state.tabFilter, [state.tab]: cmd.filter },
        },
      };
    case "codexGroup":
      return {
        save,
        state: {
          ...state,
          codexGroup: cmd.group,
          page: 0,
          codexPage: 0,
          status: "",
        },
      };
    case "view": {
      const next = clamp(save, {
        ...cleared(state),
        view: cmd.view,
        page: cmd.view === "uniques" ? state.codexPage : 0,
      });
      return {
        save,
        state:
          cmd.view === "uniques" ? { ...next, codexPage: next.page } : next,
      };
    }
    case "tab":
      // A chip narrows the tab it was tapped on, and each tab comes back the
      // way it was left: Buy keeps its own filter and sort, Sell its own.
      return {
        save,
        state: {
          ...cleared(state),
          tab: cmd.tab,
          filter: state.tabFilter[cmd.tab],
          sort: state.tabSort[cmd.tab],
        },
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

/**
 * "Sell all": the first press shows what it would take, the second takes it.
 * Only the active filter's bag items go, at their single-sale price; worn gear
 * stays worn and locked gear stays put.
 */
function reduceSellAll(
  ctx: GearPanelContext,
  save: SaveGame,
  state: GearPanelState,
  clamp: (s: SaveGame, st: GearPanelState) => GearPanelState,
): GearPanelReduceResult {
  const entries = filteredBagEntries(ctx, save, state.filter);
  const sellable = entries.filter((e) => !isItemLocked(save.gear, e.key));
  if (entries.length === 0) {
    return {
      save,
      state: { ...state, sellAllArmed: false, status: "Nothing here to sell" },
    };
  }
  if (sellable.length === 0) {
    return {
      save,
      state: {
        ...state,
        sellAllArmed: false,
        status: "Every item here is locked — hold one to unlock",
      },
    };
  }
  const gold = sellable.reduce((n, e) => n + e.price!, 0);
  const count = sellable.length;
  const many = `${count} item${count === 1 ? "" : "s"}`;
  if (!state.sellAllArmed) {
    return {
      save,
      state: {
        ...state,
        sellAllArmed: true,
        selectedUid: null,
        status: `Sell ${many} for ${gold}g? Press again`,
      },
    };
  }
  const sold = new Set(sellable.map((e) => e.key));
  const next = {
    ...save,
    gold: save.gold + gold,
    gear: {
      ...save.gear,
      items: save.gear.items.filter((i) => !sold.has(i.uid)),
    },
  };
  return {
    save: next,
    state: clamp(next, {
      ...state,
      sellAllArmed: false,
      selectedUid: null,
      status: `Sold ${many} for ${gold}g`,
    }),
  };
}

export function equipBlockedStatus(
  ctx: GearPanelContext,
  gear: SaveGame["gear"],
  target: EquipSlot | undefined,
): string {
  const worn = target ? findItem(gear, gear.equipped[target]!) : undefined;
  const lock = worn ? unequipLockTrait(ctx.catalog, worn) : undefined;
  if (worn && lock) {
    const name = resolveItem(ctx.catalog, worn)?.name ?? "That piece";
    return slotEquipBlockedMessage(name, lock.label);
  }
  return "Cannot equip there";
}

function reduceBagEquip({
  ctx,
  save,
  state,
  sel,
  clamp,
}: GearPanelReduceFrame): GearPanelReduceResult {
  if (!sel)
    return { save, state: { ...state, status: "Pick a bag item first" } };
  if (equippedSlotOf(save.gear, sel.item.uid))
    return {
      save,
      state: { ...state, status: `${sel.name} is already worn` },
    };
  const item = findItem(save.gear, sel.item.uid)!;
  const unlocked = relicSlotUnlocked(save);
  const target = equipTargetSlot(
    ctx.catalog,
    save.gear,
    item,
    state.compareSlot,
    unlocked,
  );
  const gear = equipItem(
    ctx.catalog,
    save.gear,
    sel.item.uid,
    target,
    unlocked,
  );
  if (gear === save.gear) {
    return {
      save,
      state: {
        ...state,
        status: equipBlockedStatus(ctx, save.gear, target),
      },
    };
  }
  const next = { ...save, gear };
  return {
    save: next,
    state: clamp(next, { ...state, status: `Equipped ${sel.name}` }),
  };
}

function reduceBagUnequip({
  ctx,
  save,
  state,
  sel,
}: GearPanelReduceFrame): GearPanelReduceResult {
  if (!sel) return { save, state: { ...state, status: "Pick an item first" } };
  const slot = equippedSlotOf(save.gear, sel.item.uid);
  if (!slot)
    return {
      save,
      state: { ...state, status: "Only a worn item comes off" },
    };
  const lock = unequipLockTrait(ctx.catalog, sel.item);
  if (lock) {
    return {
      save,
      state: {
        ...state,
        status: itemUnequipBlockedMessage(sel.name, lock.label),
      },
    };
  }
  if (
    bagItems(save.gear).length >=
    bagCapacityWithPermanents(ctx.loot.inventoryCapacity, save)
  ) {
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

/** Equip, unequip and sell the selected item. */
function reduceGearPanelBag(
  frame: GearPanelReduceFrame,
  cmd: BagCommand,
): GearPanelReduceResult {
  const { ctx, save, state, sel, clamp } = frame;
  switch (cmd.type) {
    case "equip":
      return reduceBagEquip(frame);
    case "unequip":
      return reduceBagUnequip(frame);
    case "sell": {
      if (!sel)
        return { save, state: { ...state, status: "Pick a bag item first" } };
      // Only bag items sell. The bar greys Sell on a worn item; this keeps a
      // queued command from slipping past it.
      if (equippedSlotOf(save.gear, sel.item.uid)) {
        return {
          save,
          state: { ...state, status: `Unequip ${sel.name} to sell it` },
        };
      }
      // A locked piece stays put until it is unlocked.
      if (isItemLocked(save.gear, sel.item.uid)) {
        return {
          save,
          state: {
            ...state,
            status: `${sel.name} is locked — hold it to unlock`,
          },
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
    case "sellAll":
      return reduceSellAll(ctx, save, state, clamp);
  }
}

/** True when a just-bought item could not auto-equip because the slot is cursed. */
export function buyEquipBlockedByCurse(
  ctx: GearPanelContext,
  gear: SaveGame["gear"],
  target: EquipSlot | undefined,
): boolean {
  if (!target) return false;
  const uid = gear.equipped[target];
  if (uid === undefined) return false;
  const occupant = findItem(gear, uid);
  return occupant !== undefined && itemCannotUnequip(ctx.catalog, occupant);
}

/** Buy the selected offer, optionally equipping a bought item. */
function reduceGearPanelBuy(
  { ctx, save, state, clamp }: GearPanelReduceFrame,
  equipAfter: boolean,
): GearPanelReduceResult {
  if (!ctx.shop) return { save, state };
  if (state.selectedOffer === null) {
    return { save, state: { ...state, status: "Pick an item first" } };
  }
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
    const bought = findItem(next.gear, uid)!;
    const unlocked = relicSlotUnlocked(next);
    const target = equipTargetSlot(
      ctx.catalog,
      next.gear,
      bought,
      state.compareSlot,
      unlocked,
    );
    const gearAfter = equipItem(ctx.catalog, next.gear, uid, target, unlocked);
    if (gearAfter !== next.gear) {
      next = { ...next, gear: gearAfter };
      status = `${r.message} and equipped it`;
    } else if (buyEquipBlockedByCurse(ctx, next.gear, target)) {
      const worn = findItem(next.gear, next.gear.equipped[target!]!)!;
      const label = unequipLockTrait(ctx.catalog, worn)!.label;
      status = `${r.message} — ${buyEquipSlotBlockedSuffix(label)}`;
    }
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
function reduceShopReroll(frame: GearPanelReduceFrame): GearPanelReduceResult {
  const { ctx, save, state, clamp } = frame;
  if (ctx.shop?.id !== "trader" && ctx.shop?.id !== "blacksmith") {
    return { save, state: { ...state, status: "Only the trader rerolls" } };
  }
  const r =
    ctx.shop.id === "blacksmith"
      ? rerollBlacksmith(save, ctx.shop.ctx, ctx.shop.rng ?? gameplayRandom)
      : rerollTrader(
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
      if (!ctx.shop?.buildings) {
        return {
          save,
          state: { ...state, status: "This shop has no levels to buy" },
        };
      }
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
    case "reroll":
      return reduceShopReroll(frame);
    case "fillRequest": {
      if (ctx.shop?.id !== "trader") return { save, state };
      if (state.selectedOffer === null) {
        return { save, state: { ...state, status: "Pick a request first" } };
      }
      const r = fillTraderRequest(save, ctx.shop.ctx, state.selectedOffer);
      const saveAfterQuest = r.ok
        ? advanceTraderWantQuests(r.save, getQuestsConfig())
        : r.save;
      return {
        save: saveAfterQuest,
        state: clamp(saveAfterQuest, {
          ...state,
          selectedOffer: r.ok ? null : state.selectedOffer,
          status: r.message,
        }),
      };
    }
  }
}

/** Lock or unlock a piece the player holds (a held tile or card). */
function reduceGearPanelLock(
  { ctx, save, state }: GearPanelReduceFrame,
  uid: number,
): GearPanelReduceResult {
  const item = findItem(save.gear, uid);
  const r = item ? resolveItem(ctx.catalog, item) : null;
  if (!r) return { save, state: { ...state, status: "That item is gone" } };
  const gear = toggleItemLock(save.gear, uid);
  return {
    save: { ...save, gear },
    state: {
      ...state,
      status: isItemLocked(gear, uid)
        ? `Locked ${r.name} — hold to unlock`
        : `Unlocked ${r.name}`,
    },
  };
}

/** Apply a panel command; returns the next save (unchanged unless gear / gold changed). */
export function reduceGearPanel(
  ctx: GearPanelContext,
  save: SaveGame,
  state: GearPanelState,
  cmd: GearPanelCommand,
  perPage?: number,
): GearPanelReduceResult {
  // Anything but a "Sell all" press takes the confirm back, so a second press
  // only sells when the player pressed the same button twice. A compare-slot
  // choice survives only its own tap and the equip it directs.
  const keepCompare =
    cmd.type === "compareSlot" ||
    cmd.type === "equip" ||
    cmd.type === "buyEquip";
  const base = {
    ...state,
    sellAllArmed: cmd.type === "sellAll" ? state.sellAllArmed : false,
    ...(keepCompare ? {} : { compareSlot: null }),
  };
  const frame: GearPanelReduceFrame = {
    ctx,
    save,
    state: base,
    sel: selectedItem(ctx, save, base),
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
    case "lock":
      return reduceGearPanelLock(frame, cmd.uid);
    default:
      return reduceGearPanelNav(frame, cmd);
  }
}
