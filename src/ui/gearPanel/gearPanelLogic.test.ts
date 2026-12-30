import { beforeEach, describe, expect, it } from "vitest";
import { normalizeItems } from "../../core/data/normalizeItems";
import { normalizeLoot } from "../../core/data/normalizeLoot";
import { createRng } from "../../core/rng";
import { createUniqueItem } from "../../gear/itemGen";
import { sellValue } from "../../gear/itemStats";
import {
  blacksmithOffers,
  ensureShopStock,
  offerPrice,
  type ShopOffer,
} from "../../gear/shops";
import { gearFixture, gearFixtureRaw } from "../../test/gearFixture";
import {
  inventoryPanelCtx,
  owned,
  panelBuildings,
  panelCatalog,
  panelItemsRaw,
  panelSave,
  panelShopCtx,
  resetGearPanelMemory,
  shopPanelCtx,
} from "../../test/gearPanelFixture";
import {
  BAG_TILES_PER_PAGE,
  bagEntries,
  carriedConsumables,
  clampPage,
  createGearPanelState,
  entryMatches,
  gearPanelActions,
  listEntries,
  pageCount,
  pageSize,
  reduceGearPanel,
  SHOP_CARDS_PER_PAGE,
  shopEntries,
  sortEntries,
  visibleRows,
  type GearPanelContext,
} from "./gearPanelLogic";

const ctx: GearPanelContext = {
  catalog: gearFixture(),
  loot: normalizeLoot({ inventoryCapacity: 3, sellBackPct: 30, tables: {} }),
};
const smith = shopPanelCtx("blacksmith");
const trader = shopPanelCtx("trader");

describe("gearPanelLogic lists", () => {
  it("pages, sizes and filters", () => {
    expect(pageCount(0, 21)).toBe(1);
    expect(pageCount(22, 21)).toBe(2);
    expect(visibleRows([1, 2, 3, 4], 1, 3)).toEqual([4]);
    expect(pageSize(ctx)).toBe(BAG_TILES_PER_PAGE);
    expect(pageSize(smith)).toBe(SHOP_CARDS_PER_PAGE);
    expect(pageSize(smith)).not.toBe(BAG_TILES_PER_PAGE);
    expect(pageSize({ ...smith, shopBandTop: 500 })).toBe(4);
    expect(pageSize({ ...smith, shopInterior: true })).toBe(
      SHOP_CARDS_PER_PAGE,
    );

    const save = panelSave(1, 0, [
      owned(1, "cap"),
      owned(2, "band"),
      owned(3, "blade"),
      owned(4, "idol"),
      owned(5, "gone"),
    ]);
    const bag = bagEntries(ctx, save);
    // Unknown bases are dropped; prices are sell values.
    expect(bag.map((e) => e.key)).toEqual([1, 2, 3, 4]);
    expect(bag[0]!.price).toBe(sellValue(10, 30));
    const kinds = (f: Parameters<typeof entryMatches>[1]) =>
      bag.filter((e) => entryMatches(e, f)).map((e) => e.key);
    expect(kinds("all")).toEqual([1, 2, 3, 4]);
    expect(kinds("weapons")).toEqual([3]);
    expect(kinds("armour")).toEqual([1]);
    expect(kinds("jewellery")).toEqual([2, 4]);
    expect(kinds("consumables")).toEqual([]);
  });

  it("sorts gear by slot, rarity, value and level with consumables last", () => {
    const save = panelSave(1, 0, [
      owned(1, "band", { rarity: "rare", itemLevel: 2 }),
      owned(2, "cap", { itemLevel: 5 }),
      owned(3, "blade"),
    ]);
    const shop = shopEntries(smith, panelSave(5));
    const potion = shop.find((e) => e.kind === "consumable")!;
    const all = [...bagEntries(ctx, save), potion];
    const order = (m: Parameters<typeof sortEntries>[1]) =>
      sortEntries(all, m).map((e) => e.key);
    expect(order("slot")).toEqual([3, 2, 1, potion.key]);
    expect(order("rarity")[0]).toBe(1);
    expect(order("value")[0]).toBe(1);
    expect(order("level")).toEqual([2, 1, 3, potion.key]);
    // Two consumables keep price order.
    const both = shop.filter((e) => e.kind === "consumable");
    expect(sortEntries(both, "slot")).toHaveLength(both.length);
  });

  it("lists shop offers with prices and owned counts", () => {
    const save = panelSave(1);
    save.consumables = { minor_healing_potion: 2 };
    const entries = shopEntries(smith, save);
    expect(entries).toHaveLength(blacksmithOffers(panelShopCtx, 1).length);
    const pot = entries.find(
      (e) => e.kind === "consumable" && e.def.id === "minor_healing_potion",
    );
    expect(pot).toMatchObject({ count: 2, qty: null });
    const offer = blacksmithOffers(panelShopCtx, 1)[0]!;
    expect(entries[0]!.price).toBe(
      offerPrice(panelShopCtx, "blacksmith", offer),
    );
    expect(shopEntries(inventoryPanelCtx, save)).toEqual([]);
    // Rows whose data is gone are skipped.
    save.shops.trader = [
      { kind: "consumable", id: "nope", qty: 1 },
      {
        kind: "item",
        item: { baseId: "nope", rarity: "common", itemLevel: 1, affixes: [] },
        qty: 1,
      },
      { kind: "consumable", id: "fire_bomb", qty: 2 },
    ];
    expect(shopEntries(trader, save).map((e) => e.key)).toEqual([2]);
  });

  it("splits a unique between the two grids and hides the one you own", () => {
    const smithCtx = shopPanelCtx("blacksmith");
    const traderCtx = shopPanelCtx("trader");
    const ember = (): ShopOffer => ({
      kind: "item",
      qty: 1,
      item: createUniqueItem(panelCatalog, "emberbrand", 8),
    });
    const uniques = (c: GearPanelContext, save: ReturnType<typeof panelSave>) =>
      shopEntries(c, save).flatMap((e) =>
        e.kind === "item" && e.item.item.uniqueId ? [e.item.item.uniqueId] : [],
      );

    // Unhealed stock (a save written before the rule spanned both shops):
    // the forge grid still cannot show the trader's copy.
    const stale = panelSave(8);
    stale.shops = {
      trader: [ember()],
      blacksmith: [ember()],
      requests: [],
    };
    expect(uniques(traderCtx, stale)).toEqual(["emberbrand"]);
    expect(uniques(smithCtx, stale)).toEqual([]);

    const fresh = panelSave(8);
    fresh.shops = {
      trader: [ember(), ember()],
      blacksmith: [ember()],
      requests: [],
    };
    const stocked = ensureShopStock(fresh, panelShopCtx, createRng(2));
    // One copy on the trader grid; the forge keeps no second copy of it.
    expect(uniques(traderCtx, stocked)).toEqual(["emberbrand"]);
    expect(uniques(smithCtx, stocked)).toEqual([]);

    const worn = panelSave(8, 5000, [
      owned(1, "steel_sword", {
        rarity: "legendary",
        itemLevel: 8,
        uniqueId: "emberbrand",
      }),
    ]);
    worn.shops = {
      trader: [ember()],
      blacksmith: [ember()],
      requests: [],
    };
    const healed = ensureShopStock(worn, panelShopCtx, createRng(2));
    expect(uniques(traderCtx, healed)).toEqual([]);
    expect(uniques(smithCtx, healed)).toEqual([]);
  });

  it("lists carried consumables for the inventory tab", () => {
    const save = panelSave(1);
    save.consumables = { fire_bomb: 3, healing_potion: 1 };
    const list = carriedConsumables(inventoryPanelCtx, save);
    expect(list.map((e) => e.key)).toEqual([0, 1]);
    const state = { ...createGearPanelState(), view: "consumables" as const };
    expect(listEntries(inventoryPanelCtx, save, state)).toHaveLength(2);
    expect(carriedConsumables(smith, save)).toHaveLength(2);
  });
});

describe("gearPanelLogic reducer", () => {
  // The tab memory outlives a panel, so each case starts from the defaults.
  beforeEach(resetGearPanelMemory);

  it("selects, toggles, filters, sorts and pages", () => {
    const items = Array.from({ length: 25 }, (_, i) => owned(i + 1, "cap"));
    const save = panelSave(1, 0, items, { helm: 1 });
    let state = createGearPanelState();
    const run = (cmd: Parameters<typeof reduceGearPanel>[3]) => {
      state = reduceGearPanel(ctx, save, state, cmd, 21).state;
      return state;
    };
    expect(run({ type: "select", uid: 2 }).selectedUid).toBe(2);
    expect(run({ type: "select", uid: 2 }).selectedUid).toBeNull();
    expect(run({ type: "selectSlot", slot: "helm" }).selectedUid).toBe(1);
    expect(run({ type: "selectSlot", slot: "helm" }).selectedUid).toBeNull();
    expect(run({ type: "selectSlot", slot: "boots" }).selectedUid).toBeNull();
    expect(run({ type: "selectConsumable", id: "x" }).selectedConsumable).toBe(
      "x",
    );
    expect(
      run({ type: "selectConsumable", id: "x" }).selectedConsumable,
    ).toBeNull();
    expect(run({ type: "page", delta: 5 }).page).toBe(1);
    expect(run({ type: "page", delta: -5 }).page).toBe(0);
    run({ type: "page", delta: 1 });
    expect(run({ type: "sort" })).toMatchObject({ sort: "rarity", page: 0 });
    run({ type: "select", uid: 3 });
    expect(run({ type: "filter", filter: "armour" })).toMatchObject({
      filter: "armour",
      selectedUid: null,
    });
    expect(run({ type: "view", view: "consumables" }).view).toBe("consumables");
    // A chip belongs to the tab it was tapped on: each tab comes back as it
    // was left, filter and sort both.
    expect(run({ type: "tab", tab: "shop" })).toMatchObject({
      tab: "shop",
      filter: "all",
      sort: "slot",
    });
    expect(run({ type: "filter", filter: "armour" }).filter).toBe("armour");
    expect(run({ type: "tab", tab: "bag" })).toMatchObject({
      tab: "bag",
      filter: "armour",
      sort: "rarity",
    });
    expect(run({ type: "tab", tab: "shop" })).toMatchObject({
      tab: "shop",
      filter: "armour",
      sort: "slot",
    });
    expect(clampPage(ctx, save, { ...state, page: 9 }).page).toBe(0);
  });

  it("equips, unequips and sells at the data sell-back rate", () => {
    let save = panelSave(
      1,
      0,
      [owned(1, "cap"), owned(2, "cap"), owned(3, "band")],
      {
        helm: 1,
      },
    );
    let state = createGearPanelState();
    expect(gearPanelActions(ctx, save, state)).toEqual({
      canEquip: false,
      canUnequip: false,
      canSell: false,
      sellPrice: 0,
    });
    for (const type of ["equip", "unequip", "sell"] as const) {
      expect(reduceGearPanel(ctx, save, state, { type }).save).toBe(save);
    }
    state = reduceGearPanel(ctx, save, state, { type: "select", uid: 3 }).state;
    expect(gearPanelActions(ctx, save, state)).toMatchObject({
      canEquip: true,
      sellPrice: sellValue(30, 30),
    });
    expect(reduceGearPanel(ctx, save, state, { type: "unequip" }).save).toBe(
      save,
    );
    ({ save, state } = reduceGearPanel(ctx, save, state, { type: "equip" }));
    expect(save.gear.equipped.ring1).toBe(3);
    expect(state.status).toBe("Equipped Band");
    expect(reduceGearPanel(ctx, save, state, { type: "equip" }).save).toBe(
      save,
    );
    expect(gearPanelActions(ctx, save, state).canUnequip).toBe(true);
    ({ save, state } = reduceGearPanel(ctx, save, state, { type: "unequip" }));
    expect(save.gear.equipped.ring1).toBeUndefined();
    state = reduceGearPanel(ctx, save, state, { type: "select", uid: 2 }).state;
    state = reduceGearPanel(ctx, save, state, { type: "select", uid: 2 }).state;
    state = reduceGearPanel(ctx, save, state, { type: "select", uid: 2 }).state;
    ({ save, state } = reduceGearPanel(ctx, save, state, { type: "sell" }));
    expect(save.gold).toBe(sellValue(10, 30));
    expect(state).toMatchObject({
      selectedUid: null,
      status: "Sold Cap for 3g",
    });
  });

  it("will not sell a worn item until it comes off", () => {
    let save = panelSave(4, 0, [owned(1, "cap"), owned(2, "band")], {
      helm: 1,
    });
    let state = reduceGearPanel(ctx, save, createGearPanelState(), {
      type: "select",
      uid: 1,
    }).state;
    expect(gearPanelActions(ctx, save, state)).toMatchObject({
      canEquip: false,
      canUnequip: true,
      canSell: false,
      sellPrice: sellValue(10, 30),
    });
    const refused = reduceGearPanel(ctx, save, state, { type: "sell" });
    expect(refused.save).toBe(save);
    expect(refused.state.status).toBe("Unequip Cap to sell it");
    ({ save, state } = reduceGearPanel(ctx, save, state, { type: "unequip" }));
    expect(gearPanelActions(ctx, save, state).canSell).toBe(true);
    const sold = reduceGearPanel(ctx, save, state, { type: "sell" });
    expect(sold.save.gold).toBe(sellValue(10, 30));
    expect(sold.state.status).toBe("Sold Cap for 3g");
    expect(sold.save.gear.items.map((i) => i.uid)).toEqual([2]);
  });

  it("sells every bag item at once and keeps the worn gear", () => {
    const save = panelSave(
      1,
      0,
      [owned(1, "cap"), owned(2, "cap"), owned(3, "band")],
      { helm: 1 },
    );
    // The first press only arms it: the pieces are marked and the button asks.
    const armed = reduceGearPanel(ctx, save, createGearPanelState(), {
      type: "sellAll",
    });
    expect(armed.save).toBe(save);
    expect(armed.state).toMatchObject({
      sellAllArmed: true,
      status: "Sell 2 items for 12g? Press again",
    });
    const r = reduceGearPanel(ctx, save, armed.state, { type: "sellAll" });
    expect(r.save.gold).toBe(sellValue(10, 30) + sellValue(30, 30));
    expect(r.save.gear.items.map((i) => i.uid)).toEqual([1]);
    expect(r.save.gear.equipped.helm).toBe(1);
    expect(r.state).toMatchObject({
      selectedUid: null,
      sellAllArmed: false,
      status: "Sold 2 items for 12g",
    });
    // An empty bag sells nothing, leaves the save untouched and says so.
    const bare = panelSave(1, 0, [owned(1, "cap")], { helm: 1 });
    const none = reduceGearPanel(ctx, bare, createGearPanelState(), {
      type: "sellAll",
    });
    expect(none.save).toBe(bare);
    expect(none.state).toMatchObject({
      sellAllArmed: false,
      status: "Nothing here to sell",
    });
  });

  it("sells only the bag items the active filter shows", () => {
    const save = panelSave(
      1,
      0,
      [owned(1, "cap"), owned(2, "cap"), owned(3, "band")],
      { helm: 1 },
    );
    const armour = { ...createGearPanelState(), filter: "armour" as const };
    const armed = reduceGearPanel(ctx, save, armour, { type: "sellAll" });
    expect(armed.state.status).toBe("Sell 1 item for 3g? Press again");
    const r = reduceGearPanel(ctx, save, armed.state, { type: "sellAll" });
    // Uid 1 is worn, so only the spare cap (uid 2) is in the sell tab.
    expect(r.save.gold).toBe(sellValue(10, 30));
    expect(r.save.gear.items.map((i) => i.uid)).toEqual([1, 3]);
    expect(r.save.gear.equipped.helm).toBe(1);
    expect(r.state).toMatchObject({
      selectedUid: null,
      status: "Sold 1 item for 3g",
    });
    // No bag item matches the filter: nothing is sold, and the bar says so.
    const weapons = { ...createGearPanelState(), filter: "weapons" as const };
    const none = reduceGearPanel(ctx, save, weapons, { type: "sellAll" });
    expect(none.save).toBe(save);
    expect(none.state.status).toBe("Nothing here to sell");
  });

  it("locks a piece so it cannot be sold, and unlocks it again", () => {
    let save = panelSave(1, 0, [owned(2, "cap"), owned(3, "band")]);
    const state = createGearPanelState();
    let r = reduceGearPanel(ctx, save, state, { type: "lock", uid: 2 });
    expect(r.save.gear.lockedUids).toEqual([2]);
    expect(r.state.status).toBe("Locked Cap — hold to unlock");
    save = r.save;
    // The bar and the command both refuse the sale.
    expect(
      gearPanelActions(ctx, save, { ...state, selectedUid: 2 }).canSell,
    ).toBe(false);
    const refused = reduceGearPanel(
      ctx,
      save,
      { ...state, selectedUid: 2 },
      {
        type: "sell",
      },
    );
    expect(refused.save).toBe(save);
    expect(refused.state.status).toBe("Cap is locked — hold it to unlock");
    // "Sell all" leaves it out and pays for the other piece only.
    const armed = reduceGearPanel(ctx, save, state, { type: "sellAll" });
    expect(armed.state.status).toBe("Sell 1 item for 9g? Press again");
    const sold = reduceGearPanel(ctx, save, armed.state, { type: "sellAll" });
    expect(sold.save.gear.items.map((i) => i.uid)).toEqual([2]);
    expect(sold.save.gold).toBe(sellValue(30, 30));
    // Unlocking gives the piece back to the sale list.
    r = reduceGearPanel(ctx, sold.save, state, { type: "lock", uid: 2 });
    expect(r.save.gear.lockedUids).toEqual([]);
    expect(r.state.status).toBe("Unlocked Cap");
    expect(
      gearPanelActions(ctx, r.save, { ...state, selectedUid: 2 }).canSell,
    ).toBe(true);
  });

  it("refuses Sell all when every listed piece is locked", () => {
    const save = panelSave(1, 0, [owned(2, "cap")]);
    save.gear.lockedUids = [2];
    const r = reduceGearPanel(ctx, save, createGearPanelState(), {
      type: "sellAll",
    });
    expect(r.save).toBe(save);
    expect(r.state).toMatchObject({
      sellAllArmed: false,
      status: "Every item here is locked — hold one to unlock",
    });
  });

  it("takes the Sell all confirm back on any other command", () => {
    const save = panelSave(1, 0, [owned(2, "cap")]);
    const armed = reduceGearPanel(ctx, save, createGearPanelState(), {
      type: "sellAll",
    }).state;
    expect(armed.sellAllArmed).toBe(true);
    const after = reduceGearPanel(ctx, save, armed, {
      type: "page",
      delta: 0,
    }).state;
    expect(after.sellAllArmed).toBe(false);
    // The same command now sells, so a second press only sells when pressed twice.
    expect(reduceGearPanel(ctx, save, after, { type: "sellAll" }).save).toBe(
      save,
    );
  });

  it("reports when buy-equip hits a cursed occupant", () => {
    const catalog = normalizeItems({
      ...panelItemsRaw(),
      traits: {
        cursed: {
          label: "Cursed",
          weight: 1,
          minRarity: "common",
          stackable: true,
          learnable: false,
          effects: { cannotUnequip: true },
        },
      },
    });
    const cursedSmith: GearPanelContext = { ...smith, catalog };
    const save = panelSave(
      1,
      5000,
      [owned(1, "leather_cap", { traits: ["cursed"] })],
      { helm: 1 },
    );
    const state = reduceGearPanel(
      cursedSmith,
      save,
      createGearPanelState("shop"),
      {
        type: "selectOffer",
        index: 1,
      },
    ).state;
    const r = reduceGearPanel(cursedSmith, save, state, { type: "buyEquip" });
    expect(r.state.status).toMatch(/Cursed piece blocks that slot/);
    expect(r.save.gear.equipped).toEqual({ helm: 1 });
  });

  it("blocks unequip and swap for cursed gear", () => {
    const cursedCtx: GearPanelContext = {
      ...ctx,
      catalog: normalizeItems({
        ...gearFixtureRaw(),
        traits: {
          cursed: {
            label: "Cursed",
            weight: 1,
            minRarity: "common",
            stackable: true,
            learnable: false,
            effects: { cannotUnequip: true },
          },
        },
      }),
    };
    const save = panelSave(
      1,
      0,
      [owned(1, "cap", { traits: ["cursed"] }), owned(2, "cap")],
      { helm: 1 },
    );
    const state = { ...createGearPanelState(), selectedUid: 1 };
    expect(gearPanelActions(cursedCtx, save, state).canUnequip).toBe(false);
    expect(
      reduceGearPanel(cursedCtx, save, state, { type: "unequip" }).state.status,
    ).toMatch(/Cursed — cannot be unequipped/);
    const swap = reduceGearPanel(
      cursedCtx,
      save,
      { ...state, selectedUid: 2 },
      {
        type: "equip",
      },
    );
    expect(swap.save).toBe(save);
    expect(swap.state.status).toMatch(/slot locked/);
  });

  it("blocks unequip into a full bag", () => {
    const save = panelSave(
      1,
      0,
      [owned(1, "cap"), owned(2, "band"), owned(3, "band"), owned(4, "band")],
      { helm: 1 },
    );
    const state = { ...createGearPanelState(), selectedUid: 1 };
    const r = reduceGearPanel(ctx, save, state, { type: "unequip" });
    expect(r.save).toBe(save);
    expect(r.state.status).toMatch(/Bag is full/);
  });

  it("buys, buys & equips and keeps unlimited offers selected", () => {
    let save = panelSave(1, 5000);
    let state = createGearPanelState("shop");
    expect(reduceGearPanel(smith, save, state, { type: "buy" }).save).toBe(
      save,
    );
    expect(
      reduceGearPanel(inventoryPanelCtx, save, state, { type: "buy" }).save,
    ).toBe(save);
    state = reduceGearPanel(smith, save, state, {
      type: "selectOffer",
      index: 0,
    }).state;
    expect(state.selectedOffer).toBe(0);
    let r = reduceGearPanel(smith, save, state, { type: "buy" });
    expect(r.state.status).toMatch(/^Bought /);
    expect(r.state.selectedOffer).toBe(0);
    expect(r.save.gear.items).toHaveLength(1);
    save = r.save;
    r = reduceGearPanel(smith, save, r.state, { type: "buyEquip" });
    expect(r.state.status).toMatch(/and equipped it$/);
    expect(Object.values(r.save.gear.equipped)).toContain(save.gear.nextUid);
    // A failed buy keeps the selection.
    const poor = { ...r.save, gold: 0 };
    const f = reduceGearPanel(smith, poor, r.state, { type: "buyEquip" });
    expect(f.save).toBe(poor);
    expect(f.state.selectedOffer).toBe(0);
    expect(f.state.status).toMatch(/^Need /);
    expect(
      reduceGearPanel(
        smith,
        save,
        { ...state, selectedOffer: 0 },
        { type: "selectOffer", index: 0 },
      ).state.selectedOffer,
    ).toBeNull();
  });

  it("drops the selection when the last trader unit sells", () => {
    const s = panelSave(1);
    s.shops = {
      trader: [{ kind: "consumable", id: "fire_bomb", qty: 1 }],
      blacksmith: null,
    };
    let state = createGearPanelState("shop");
    state = reduceGearPanel(trader, s, state, {
      type: "selectOffer",
      index: 0,
    }).state;
    const r = reduceGearPanel(trader, s, state, { type: "buyEquip" });
    expect(r.save.shops.trader).toEqual([]);
    expect(r.save.consumables.fire_bomb).toBe(1);
    expect(r.state.selectedOffer).toBeNull();
  });

  it("upgrades and rerolls through the reducer at data prices", () => {
    const costs = panelBuildings.trader.costByLevel;
    const s = panelSave(2, 1000);
    const state = createGearPanelState("shop");
    expect(
      reduceGearPanel(trader, s, state, { type: "upgradeShop" }).save,
    ).toBe(s);
    expect(reduceGearPanel(smith, s, state, { type: "reroll" }).save).toBe(s);
    expect(
      reduceGearPanel(inventoryPanelCtx, s, state, { type: "reroll" }).state
        .status,
    ).toBe("Only the trader rerolls");
    const rushSave = {
      ...s,
      flags: ["blacksmith_masterwork_reroll"],
      buildings: { ...s.buildings, blacksmith: 1 },
    };
    const rushed = reduceGearPanel(smith, rushSave, state, { type: "reroll" });
    expect(rushed.save.flags).not.toContain("blacksmith_masterwork_reroll");
    expect(rushed.state.status).toMatch(/Rush order/);
    const up = shopPanelCtx("trader", true);
    const r = reduceGearPanel(up, s, state, { type: "upgradeShop" });
    expect(r.save.buildings.trader).toBe(1);
    expect(r.save.gold).toBe(1000 - costs[0]!);
    expect(r.save.shops.trader).not.toBeNull();
    const rr = reduceGearPanel(up, r.save, r.state, { type: "reroll" });
    const reroll = r.save.gold - rr.save.gold;
    expect(reroll).toBeGreaterThan(0);
    expect(rr.state.status).toBe(`New stock for ${reroll}g`);
    const poor = { ...rr.save, gold: 0 };
    expect(
      reduceGearPanel(up, poor, rr.state, { type: "upgradeShop" }).state.status,
    ).toBe(`Need ${costs[1]}g (have 0g)`);
    // Default rng when none is given.
    const noRng: GearPanelContext = {
      ...trader,
      shop: { id: "trader", ctx: panelShopCtx, buildings: panelBuildings },
    };
    const d = reduceGearPanel(noRng, s, state, { type: "upgradeShop" });
    expect(
      reduceGearPanel(noRng, d.save, d.state, { type: "reroll" }).save.gold,
    ).toBeLessThan(d.save.gold);
  });
});
